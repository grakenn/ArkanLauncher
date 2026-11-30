import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { release as osRelease } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { MinecraftInstallPhase, MinecraftInstallProgress } from '../../../../../src/types/launcher'
import { downloadVerifiedFile, isVerified } from './download'
import {
  assertOfficialUrl, discoverMinecraftVersions, getVersionMetadata, validateDownload, type MinecraftVersion,
  type VersionMetadata,
} from './versions'
import { isMinecraftVersionId } from './versionId'

const DOWNLOAD_HOSTS = new Set([
  'piston-meta.mojang.com',
  'launchermeta.mojang.com',
  'piston-data.mojang.com',
  'launcher.mojang.com',
  'libraries.minecraft.net',
  'resources.download.minecraft.net',
  'repo.maven.apache.org',
  'repo1.maven.org',
])
const DOWNLOAD_CONCURRENCY = 8
const MAX_ASSET_COUNT = 500_000

export interface InstallOptions {
  signal: AbortSignal
  onProgress: (progress: MinecraftInstallProgress) => void
  request?: typeof fetch
}

interface OfficialDownload {
  url: string
  sha1?: string
  size?: number
  path?: string
}

interface Library {
  name: string
  url?: string
  rules?: unknown[]
  natives?: Record<string, string>
  downloads?: {
    artifact?: OfficialDownload
    classifiers?: Record<string, OfficialDownload>
  }
}

interface AssetIndexMetadata extends OfficialDownload {
  id: string
  totalSize?: number
  map_to_resources?: boolean
}

interface AssetsIndex {
  objects: Record<string, { hash: string; size: number }>
}

interface PlannedDownload {
  url: string
  destination: string
  sha1?: string
  size?: number
  label: string
}

export interface PreparedMinecraftVersion {
  id: string
  type: MinecraftVersion['type']
  directory: string
  metadata: VersionMetadata
  libraries: string[]
  nativeArchives: Array<{ archive: string }>
  nativesDirectory: string
  assetsDirectory: string
  assetIndex: string
}

export async function installMinecraftVersion(
  versionId: string,
  gameDirectory: string,
  options: InstallOptions,
): Promise<PreparedMinecraftVersion> {
  if (!isMinecraftVersionId(versionId)) throw new Error('Invalid Minecraft version identifier.')
  const gameRoot = resolve(gameDirectory)
  await mkdir(gameRoot, { recursive: true })
  const version = (await discoverMinecraftVersions(options.request, options.signal)).find(item => item.id === versionId)
  if (!version) throw new Error(`Minecraft version ${versionId} is not listed in the official manifest.`)
  options.onProgress(progress(versionId, 'metadata', 'Obtendo metadados oficiais', 0, 0, 0, 0))
  const metadata = await getVersionMetadata(version, options.request, options.signal)
  if (options.signal.aborted) throw abortError()

  const versionDirectory = safePath(gameRoot, join('versions', versionId))
  const clientJar = safePath(gameRoot, join('versions', versionId, `${versionId}.jar`))
  const versionJson = safePath(gameRoot, join('versions', versionId, `${versionId}.json`))
  await mkdir(versionDirectory, { recursive: true })
  await writeJsonAtomically(versionJson, metadata)

  const client = metadata.downloads.client
  validateDownload(client)
  await runDownloads([{
    url: client.url, destination: clientJar, sha1: client.sha1, size: client.size, label: `${versionId}.jar`,
  }], versionId, 'client', options)

  const libraries = Array.isArray(metadata.libraries) ? metadata.libraries as Library[] : []
  const osName = getOsName()
  const archBits = process.arch === 'ia32' ? '32' : '64'
  const libraryPaths: string[] = []
  const nativeArchives: Array<{ archive: string }> = []
  const libraryDownloads: PlannedDownload[] = []

  for (const library of libraries) {
    if (!library || typeof library.name !== 'string'
      || !isAllowedByRules(library.rules, osName, { is_demo_user: false, has_custom_resolution: true })) continue
    const artifact = getArtifact(library)
    if (artifact) {
      const artifactRelativePath = artifact.path ?? coordinatePath(library.name)
      const artifactPath = safePath(gameRoot, artifactRelativePath)
      libraryPaths.push(artifactPath)
      libraryDownloads.push(createDownload(library, artifact, artifactPath, `Biblioteca ${basename(artifactRelativePath)}`))
    }

    const nativeKey = library.natives?.[osName]
    if (!nativeKey) continue
    const classifier = nativeKey.replace('${arch}', archBits)
    const native = library.downloads?.classifiers?.[classifier]
    if (!native) continue
    const nativeRelativePath = native.path ?? coordinatePath(library.name, classifier)
    const nativePath = safePath(gameRoot, nativeRelativePath)
    nativeArchives.push({ archive: nativePath })
    libraryDownloads.push(createDownload(library, native, nativePath, `Nativo ${basename(nativeRelativePath)}`))
  }

  await runDownloads(libraryDownloads, versionId, 'libraries', options)

  const assetIndex = getAssetIndex(metadata, versionId)
  const assetIndexPath = safePath(gameRoot, join('assets', 'indexes', `${assetIndex.id}.json`))
  const indexDownload = createDownload({ name: 'asset-index', url: 'https://piston-meta.mojang.com/' }, assetIndex, assetIndexPath, `Índice de assets ${assetIndex.id}`)
  await runDownloads([indexDownload], versionId, 'assets', options)
  const index = await readAssetsIndex(assetIndexPath)
  const objectEntries = Object.entries(index.objects)
  if (objectEntries.length > MAX_ASSET_COUNT) throw new Error('Official asset index contains too many files.')
  const assetDownloads = objectEntries.map(([name, object]) => {
    if (!object || !/^[a-f0-9]{40}$/i.test(object.hash) || !Number.isSafeInteger(object.size)
      || object.size < 0 || object.size > 2 * 1024 * 1024 * 1024) {
      throw new Error(`Official asset index contains an invalid entry (${name}).`)
    }
    const hash = object.hash.toLowerCase()
    const path = join('assets', 'objects', hash.slice(0, 2), hash)
    return {
      url: `https://resources.download.minecraft.net/${hash.slice(0, 2)}/${hash}`,
      destination: safePath(gameRoot, path),
      sha1: hash,
      size: object.size,
      label: name,
    }
  })
  await runDownloads(assetDownloads, versionId, 'assets', options)

  if (assetIndex.map_to_resources) {
    await materializeLegacyAssets(gameRoot, assetIndex.id, objectEntries)
  }

  const nativesDirectory = safePath(gameRoot, join('versions', versionId, 'natives'))
  await mkdir(nativesDirectory, { recursive: true })
  for (const { archive } of nativeArchives) {
    if (options.signal.aborted) throw abortError()
    await extractNativeArchive(archive, nativesDirectory)
  }

  const logging = await installLoggingConfiguration(gameRoot, metadata, versionId, options)
  if (options.signal.aborted) throw abortError()
  options.onProgress(progress(versionId, 'finalizing', 'Concluindo instalação', 0, 0, 0, 0))
  await writeJsonAtomically(safePath(gameRoot, join('versions', versionId, '.arkan-install.json')), {
    versionId,
    metadataUrl: version.url,
    installedAt: new Date().toISOString(),
    assetIndex: assetIndex.id,
    logging,
  })

  return {
    id: versionId,
    type: version.type,
    directory: versionDirectory,
    metadata,
    libraries: libraryPaths,
    nativeArchives,
    nativesDirectory,
    assetsDirectory: safePath(gameRoot, 'assets'),
    assetIndex: assetIndex.id,
  }
}

export async function isMinecraftVersionInstalled(gameDirectory: string, versionId: string): Promise<boolean> {
  if (!isMinecraftVersionId(versionId)) return false
  const root = resolve(gameDirectory)
  const directory = safePath(root, join('versions', versionId))
  try {
    const marker = JSON.parse(await readFile(join(directory, '.arkan-install.json'), 'utf8')) as Record<string, unknown>
    const metadata = JSON.parse(await readFile(join(directory, `${versionId}.json`), 'utf8')) as VersionMetadata
    const client = metadata.downloads?.client
    if (marker.versionId !== versionId || metadata.id !== versionId || !client) return false
    return isVerified(join(directory, `${versionId}.jar`), client.sha1, client.size)
  } catch {
    return false
  }
}

async function runDownloads(
  downloads: PlannedDownload[],
  versionId: string,
  phase: MinecraftInstallPhase,
  options: InstallOptions,
): Promise<void> {
  const totalFiles = downloads.length
  const totalBytes = downloads.reduce((sum, item) => sum + (item.size ?? 0), 0)
  const controller = new AbortController()
  const abortFromCaller = () => controller.abort()
  options.signal.addEventListener('abort', abortFromCaller, { once: true })
  if (options.signal.aborted) controller.abort()
  let completedFiles = 0
  let transferredBytes = 0
  let nextIndex = 0
  const report = (currentFile: string) => options.onProgress(progress(
    versionId, phase, currentFile, completedFiles, totalFiles, transferredBytes, totalBytes,
  ))
  report('')

  const worker = async () => {
    while (true) {
      if (controller.signal.aborted) throw abortError()
      const index = nextIndex++
      if (index >= downloads.length) return
      const item = downloads[index]
      report(item.label)
      const requestOptions = {
        signal: controller.signal,
        sha1: item.sha1,
        size: item.size,
        allowedHosts: DOWNLOAD_HOSTS,
        request: options.request,
        onBytes: (bytes: number) => {
          transferredBytes += bytes
          report(item.label)
        },
      }
      try {
        await downloadVerifiedFile(item.url, item.destination, requestOptions)
        completedFiles += 1
        report(item.label)
      } catch (error) {
        controller.abort()
        throw error
      }
    }
  }
  try {
    const results = await Promise.allSettled(Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, totalFiles) }, worker))
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
    if (failed) throw failed.reason
  } finally {
    options.signal.removeEventListener('abort', abortFromCaller)
  }
}

function getArtifact(library: Library): OfficialDownload | null {
  if (library.downloads?.artifact) return library.downloads.artifact
  if (!library.url) return null
  const path = coordinatePath(library.name)
  return { path, url: new URL(path, library.url).toString() }
}

function coordinatePath(name: string, classifier?: string): string {
  const [coordinate, extension = 'jar'] = name.split('@')
  const parts = coordinate.split(':')
  if (parts.length < 3 || parts.length > 4 || parts.some(part => !part)) {
    throw new Error('Official Minecraft metadata contains an invalid library coordinate.')
  }
  const [group, artifact, version, embeddedClassifier] = parts
  const safePart = /^[A-Za-z0-9_.+-]+$/
  if (![group, artifact, version, extension].every(part => safePart.test(part))
    || (embeddedClassifier && !safePart.test(embeddedClassifier))) {
    throw new Error('Official Minecraft metadata contains an unsafe library coordinate.')
  }
  const file = `${artifact}-${version}${embeddedClassifier ? `-${embeddedClassifier}` : ''}${classifier ? `-${classifier}` : ''}.${extension}`
  return `${group.replace(/\./g, '/')}/${artifact}/${version}/${file}`
}

function createDownload(library: Library, file: OfficialDownload, destination: string, label: string): PlannedDownload {
  const fileUrl = file.url
    ? new URL(file.url)
    : new URL(file.path ?? coordinatePath(library.name), library.url ?? 'https://libraries.minecraft.net/')
  assertOfficialUrl(fileUrl.toString(), DOWNLOAD_HOSTS)
  if (file.sha1 !== undefined && !/^[a-f0-9]{40}$/i.test(file.sha1)) {
    throw new Error('Official library metadata contains an invalid SHA-1 checksum.')
  }
  if (file.size !== undefined && (!Number.isSafeInteger(file.size) || file.size < 0)) {
    throw new Error('Official library metadata contains an invalid file size.')
  }
  return {
    url: fileUrl.toString(),
    destination,
    sha1: file.sha1,
    size: file.size,
    label,
  }
}

function getAssetIndex(metadata: VersionMetadata, versionId: string): AssetIndexMetadata {
  const value = metadata.assetIndex
  if (!value || typeof value !== 'object') throw new Error(`Minecraft ${versionId} has no asset index metadata.`)
  const index = value as Record<string, unknown>
  if (typeof index.id !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(index.id)) {
    throw new Error('Official Minecraft metadata contains an invalid asset index identifier.')
  }
  validateDownload(index)
  assertOfficialUrl(String(index.url), DOWNLOAD_HOSTS)
  return index as unknown as AssetIndexMetadata
}

async function readAssetsIndex(path: string): Promise<AssetsIndex> {
  const raw = JSON.parse(await readFile(path, 'utf8')) as AssetsIndex
  if (!raw || typeof raw.objects !== 'object' || Array.isArray(raw.objects)) {
    throw new Error('Official Minecraft asset index had an unexpected format.')
  }
  return raw
}

function isAllowedByRules(
  rules: unknown[] | undefined,
  osName: string,
  features: Record<string, boolean>,
): boolean {
  if (!rules?.length) return true
  let allowed = false
  for (const item of rules) {
    if (!item || typeof item !== 'object') continue
    const rule = item as { action?: unknown; os?: { name?: unknown; arch?: unknown; version?: unknown }; features?: unknown }
    if (rule.action !== 'allow' && rule.action !== 'disallow') continue
    if (rule.os?.name && rule.os.name !== osName) continue
    if (rule.os?.arch && !matchesArchitecture(String(rule.os.arch))) continue
    if (rule.os?.version) {
      try {
        if (!(new RegExp(String(rule.os.version)).test(osRelease()))) continue
      } catch {
        continue
      }
    }
    if (rule.features && typeof rule.features === 'object') {
      const matchesFeatures = Object.entries(rule.features as Record<string, unknown>)
        .every(([key, value]) => features[key] === value)
      if (!matchesFeatures) continue
    }
    allowed = rule.action === 'allow'
  }
  return allowed
}

function matchesArchitecture(ruleArch: string): boolean {
  const arch = process.arch === 'x64' ? 'x86_64' : process.arch === 'ia32' ? 'x86' : process.arch
  return arch === ruleArch
}

function getOsName(): 'windows' | 'osx' | 'linux' {
  if (process.platform === 'win32') return 'windows'
  if (process.platform === 'darwin') return 'osx'
  if (process.platform === 'linux') return 'linux'
  throw new Error(`Minecraft Java is not supported on ${process.platform}.`)
}

async function installLoggingConfiguration(
  root: string,
  metadata: VersionMetadata,
  versionId: string,
  options: InstallOptions,
): Promise<{ id: string; path: string } | null> {
  const logging = metadata.logging
  if (!logging || typeof logging !== 'object') return null
  const client = (logging as { client?: { argument?: unknown; file?: OfficialDownload & { id?: string } } }).client
  if (!client?.file || typeof client.file.id !== 'string') return null
  const filePath = safePath(root, join('assets', 'log_configs', client.file.id))
  const file = { ...client.file, path: client.file.id }
  validateDownload(file)
  const download = createDownload({ name: 'client-logging', url: 'https://piston-data.mojang.com/' }, file, filePath, `Log config ${client.file.id}`)
  await runDownloads([download], versionId, 'finalizing', options)
  return { id: client.file.id, path: filePath }
}

async function materializeLegacyAssets(
  root: string,
  indexId: string,
  objects: Array<[string, { hash: string; size: number }]>,
): Promise<void> {
  for (const [name, object] of objects) {
    const destination = safePath(root, join('assets', 'virtual', indexId, name))
    const hash = object.hash.toLowerCase()
    const source = safePath(root, join('assets', 'objects', hash.slice(0, 2), hash))
    await mkdir(dirname(destination), { recursive: true })
    await copyFile(source, destination)
  }
}

async function extractNativeArchive(archive: string, destination: string): Promise<void> {
  const bytes = await readFile(archive)
  const directoryEnd = findZipDirectoryEnd(bytes)
  const entries = bytes.readUInt16LE(directoryEnd + 10)
  let cursor = bytes.readUInt32LE(directoryEnd + 16)
  let extractedBytes = 0

  for (let index = 0; index < entries; index += 1) {
    if (bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Minecraft native library ZIP is malformed.')
    const flags = bytes.readUInt16LE(cursor + 8)
    const method = bytes.readUInt16LE(cursor + 10)
    const compressedSize = bytes.readUInt32LE(cursor + 20)
    const uncompressedSize = bytes.readUInt32LE(cursor + 24)
    const nameLength = bytes.readUInt16LE(cursor + 28)
    const extraLength = bytes.readUInt16LE(cursor + 30)
    const commentLength = bytes.readUInt16LE(cursor + 32)
    const externalAttributes = bytes.readUInt32LE(cursor + 38)
    const localHeaderOffset = bytes.readUInt32LE(cursor + 42)
    const name = bytes.toString('utf8', cursor + 46, cursor + 46 + nameLength)
    cursor += 46 + nameLength + extraLength + commentLength

    if ((flags & 1) !== 0) throw new Error('Encrypted Minecraft native libraries are not supported.')
    if (!isNativeEntry(name) || ((externalAttributes >>> 16) & 0xf000) === 0xa000) continue
    if (uncompressedSize > 100 * 1024 * 1024 || extractedBytes + uncompressedSize > 500 * 1024 * 1024) {
      throw new Error('Minecraft native library archive exceeds the allowed size.')
    }
    if (bytes.readUInt32LE(localHeaderOffset) !== 0x04034b50) throw new Error('Minecraft native library ZIP is malformed.')
    const localNameLength = bytes.readUInt16LE(localHeaderOffset + 26)
    const localExtraLength = bytes.readUInt16LE(localHeaderOffset + 28)
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize)
    const content = method === 0
      ? Buffer.from(compressed)
      : method === 8
        ? (await import('node:zlib')).inflateRawSync(compressed)
        : null
    if (!content || content.byteLength !== uncompressedSize) throw new Error('Minecraft native library ZIP uses an invalid compression format.')

    const output = safePath(destination, name)
    await mkdir(dirname(output), { recursive: true })
    await writeFile(output, content)
    extractedBytes += content.byteLength
  }
}

function findZipDirectoryEnd(bytes: Buffer): number {
  const minimum = Math.max(0, bytes.length - 65_557)
  for (let offset = bytes.length - 22; offset >= minimum; offset -= 1) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) {
      const count = bytes.readUInt16LE(offset + 10)
      if (count === 0xffff) throw new Error('Minecraft ZIP64 native archives are not supported.')
      return offset
    }
  }
  throw new Error('Minecraft native library ZIP directory is missing.')
}

function isNativeEntry(name: string): boolean {
  if (!name || name.endsWith('/') || name.startsWith('/') || name.includes('\\')
    || name.split('/').some(part => part === '..' || part === '.')
    || /^[A-Za-z]:/.test(name) || name.startsWith('META-INF/')) return false
  return /\.(dll|so|dylib|jnilib)$/i.test(name)
}

function safePath(root: string, relativePath: string): string {
  if (typeof relativePath !== 'string' || !relativePath || isAbsolute(relativePath)) {
    throw new Error('Official Minecraft metadata contains an unsafe file path.')
  }
  const normalizedRoot = resolve(root)
  const destination = resolve(normalizedRoot, relativePath)
  const pathFromRoot = relative(normalizedRoot, destination)
  if (!pathFromRoot || pathFromRoot === '..' || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) {
    throw new Error('Official Minecraft metadata contains an unsafe file path.')
  }
  return destination
}

async function writeJsonAtomically(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(value)}\n`, 'utf8')
  await rename(temporary, path)
}

function progress(
  versionId: string,
  phase: MinecraftInstallPhase,
  currentFile: string,
  completedFiles: number,
  totalFiles: number,
  transferredBytes: number,
  totalBytes: number,
): MinecraftInstallProgress {
  return { versionId, phase, currentFile, completedFiles, totalFiles, transferredBytes, totalBytes }
}

function abortError(): DOMException {
  return new DOMException('A instalação foi cancelada.', 'AbortError')
}
