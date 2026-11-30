import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { access, mkdir, readdir, rename, rm } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import * as tar from 'tar'
import * as yauzl from 'yauzl'
import type { MinecraftInstallProgress } from '../../../../../src/types/launcher'
import { assertDownloadUrl, downloadVerifiedFile } from './download'
import { parseJavaVersion, readJavaVersion } from './runtime'

const ADOPTIUM_API = 'https://api.adoptium.net'
const ALLOWED_HOSTS = new Set([
  'api.adoptium.net',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
])

interface AdoptiumPackage {
  link?: unknown
  checksum?: unknown
  size?: unknown
  name?: unknown
}

interface AdoptiumAsset {
  binary?: { package?: AdoptiumPackage }
}

interface ValidatedAdoptiumPackage {
  link: string
  checksum: string
  size: number
  name: string
}

interface RuntimeInstallOptions {
  signal: AbortSignal
  onProgress: (progress: MinecraftInstallProgress) => void
  request?: typeof fetch
  readVersion?: typeof readJavaVersion
}

export async function installManagedJavaRuntime(
  requiredMajor: number,
  runtimeRoot: string,
  versionId: string,
  options: RuntimeInstallOptions,
): Promise<string> {
  if (!Number.isInteger(requiredMajor) || requiredMajor < 8 || requiredMajor > 100) {
    throw new Error('Minecraft metadata specified an invalid Java version.')
  }
  if (options.signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
  const { os, architecture } = getAdoptiumPlatform()
  const request = options.request ?? fetch
  const apiUrl = new URL(`/v3/assets/latest/${requiredMajor}/hotspot`, ADOPTIUM_API)
  apiUrl.searchParams.set('architecture', architecture)
  apiUrl.searchParams.set('image_type', 'jre')
  apiUrl.searchParams.set('os', os)
  apiUrl.searchParams.set('vendor', 'eclipse')
  const response = await request(apiUrl, { signal: options.signal })
  if (!response.ok) throw new Error(`Java runtime service returned HTTP ${response.status}.`)
  assertDownloadUrl(response.url || apiUrl.href, ALLOWED_HOSTS)
  const responseSize = Number(response.headers.get('content-length') ?? 0)
  if (responseSize > 1024 * 1024) throw new Error('Java runtime metadata exceeds the allowed size.')
  const metadataText = await response.text()
  if (options.signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
  if (metadataText.length > 1024 * 1024) throw new Error('Java runtime metadata exceeds the allowed size.')

  let assets: unknown
  try {
    assets = JSON.parse(metadataText)
  } catch {
    throw new Error('Java runtime service returned invalid metadata.')
  }
  const packageInfo = Array.isArray(assets)
    ? (assets[0] as AdoptiumAsset | undefined)?.binary?.package
    : undefined
  const archive = validatePackage(packageInfo)
  const extension = archive.name.toLowerCase().endsWith('.tar.gz') ? '.tar.gz' : '.zip'
  const operationId = randomUUID()
  const downloadDirectory = join(runtimeRoot, '.downloads')
  const stagingDirectory = join(runtimeRoot, `.staging-${operationId}`)
  const archivePath = join(downloadDirectory, `${operationId}${extension}`)
  await mkdir(downloadDirectory, { recursive: true })
  await mkdir(stagingDirectory, { recursive: true })
  try {
    const downloadUrl = new URL(archive.link)
    if (downloadUrl.protocol !== 'https:' || !ALLOWED_HOSTS.has(downloadUrl.hostname.toLowerCase())) {
      throw new Error('Java runtime metadata contains an untrusted download source.')
    }
    await downloadVerifiedFile(archive.link, archivePath, {
      signal: options.signal,
      sha256: archive.checksum,
      size: archive.size,
      allowedHosts: ALLOWED_HOSTS,
      request,
      onBytes: bytes => options.onProgress({
        versionId,
        phase: 'runtime',
        currentFile: archive.name,
        completedFiles: 0,
        totalFiles: 1,
        transferredBytes: bytes,
        totalBytes: archive.size,
      }),
    })
    if (options.signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    options.onProgress({
      versionId,
      phase: 'runtime',
      currentFile: 'Extraindo runtime Java',
      completedFiles: 0,
      totalFiles: 1,
      transferredBytes: archive.size,
      totalBytes: archive.size,
    })
    if (extension === '.zip') {
      await extractRuntimeZip(archivePath, stagingDirectory, options.signal)
    } else {
      await extractRuntimeTar(archivePath, stagingDirectory, options.signal)
    }
    const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
    let extractedRoot = stagingDirectory
    let executable = join(extractedRoot, 'bin', javaName)
    try {
      await access(executable)
    } catch {
      const entries = await readdir(stagingDirectory, { withFileTypes: true })
      const roots = entries.filter(entry => entry.isDirectory())
      if (roots.length !== 1) throw new Error('Java runtime archive has an unexpected directory structure.')
      extractedRoot = join(stagingDirectory, roots[0].name)
      executable = join(extractedRoot, 'bin', javaName)
      await access(executable)
    }
    const details = parseJavaVersion(await (options.readVersion ?? readJavaVersion)(executable))
    if (!details || details.majorVersion !== requiredMajor) {
      throw new Error(`O runtime baixado não corresponde ao Java ${requiredMajor} exigido pelo Minecraft.`)
    }
    const safePackageName = archive.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100)
    const destination = join(runtimeRoot, `temurin-${requiredMajor}-${safePackageName}-${os}-${architecture}`)
    await mkdir(runtimeRoot, { recursive: true })
    await rename(extractedRoot, destination)
    options.onProgress({
      versionId,
      phase: 'runtime',
      currentFile: archive.name,
      completedFiles: 1,
      totalFiles: 1,
      transferredBytes: archive.size,
      totalBytes: archive.size,
    })
    return join(destination, 'bin', javaName)
  } finally {
    await rm(archivePath, { force: true })
    await rm(stagingDirectory, { recursive: true, force: true })
  }
}

async function extractRuntimeZip(archivePath: string, destination: string, signal: AbortSignal): Promise<void> {
  const zip = await yauzl.openPromise(archivePath, {
    autoClose: false,
    lazyEntries: true,
    strictFileNames: true,
    validateEntrySizes: true,
  })
  let entries = 0
  let totalUncompressedBytes = 0
  try {
    for await (const entry of zip.eachEntry()) {
      if (signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
      entries += 1
      if (entries > 200_000) throw new Error('Java runtime archive contains too many entries.')
      const pathError = yauzl.validateFileName(entry.fileName)
      if (pathError) throw new Error(`Java runtime archive contains an unsafe path: ${pathError}`)
      const name = entry.fileName.replace(/\/$/, '')
      if (!name) continue
      const output = resolveArchivePath(destination, name)
      const fileType = (entry.externalFileAttributes >>> 16) & 0xf000
      if (fileType === 0xa000) throw new Error('Java runtime archive contains an unsupported symbolic link.')
      if ((entry.generalPurposeBitFlag & 1) !== 0 || !entry.canDecodeFileData()) {
        throw new Error('Java runtime archive contains an unsupported encrypted or compressed entry.')
      }
      if (entry.fileName.endsWith('/') || fileType === 0x4000) {
        await mkdir(output, { recursive: true })
        continue
      }
      if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0
        || entry.uncompressedSize > 1024 * 1024 * 1024
        || totalUncompressedBytes + entry.uncompressedSize > 2 * 1024 * 1024 * 1024) {
        throw new Error('Java runtime archive exceeds the allowed uncompressed size.')
      }
      totalUncompressedBytes += entry.uncompressedSize
      await mkdir(dirname(output), { recursive: true })
      const unixMode = (entry.externalFileAttributes >>> 16) & 0o777
      const executable = (unixMode & 0o111) !== 0
      const input = await zip.openReadStreamPromise(entry)
      await pipeline(input, createWriteStream(output, { flags: 'wx', mode: executable ? 0o755 : 0o644 }), { signal })
    }
  } finally {
    zip.close()
  }
}

async function extractRuntimeTar(archivePath: string, destination: string, signal: AbortSignal): Promise<void> {
  let entries = 0
  let totalUncompressedBytes = 0
  await tar.x({
    file: archivePath,
    cwd: destination,
    strict: true,
    preservePaths: false,
    filter: (path, entry) => {
      if (signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
      if (!('type' in entry) || !('path' in entry)) {
        throw new Error('Java runtime archive entry metadata is invalid.')
      }
      entries += 1
      if (entries > 200_000) throw new Error('Java runtime archive contains too many entries.')
      validateTarPath(path)
      validateTarPath(entry.path)
      if (entry.type === 'SymbolicLink' || entry.type === 'Link') {
        if (!entry.linkpath) throw new Error('Java runtime archive contains an invalid link.')
        const linkTarget = entry.type === 'SymbolicLink'
          ? resolve(destination, dirname(entry.path), entry.linkpath)
          : resolve(destination, entry.linkpath)
        assertPathInside(destination, linkTarget)
      } else if (entry.type !== 'Directory' && entry.type !== 'File' && entry.type !== 'OldFile'
        && entry.type !== 'ContiguousFile' && entry.type !== 'ExtendedHeader'
        && entry.type !== 'GlobalExtendedHeader' && entry.type !== 'NextFileHasLongPath'
        && entry.type !== 'NextFileHasLongLinkpath' && entry.type !== 'OldGnuLongPath') {
        throw new Error('Java runtime archive contains an unsupported file type.')
      }
      if (entry.type !== 'Directory' && entry.type !== 'ExtendedHeader'
        && entry.type !== 'GlobalExtendedHeader' && entry.type !== 'NextFileHasLongPath'
        && entry.type !== 'NextFileHasLongLinkpath' && entry.type !== 'OldGnuLongPath') {
        if (!Number.isSafeInteger(entry.size) || entry.size < 0
          || entry.size > 1024 * 1024 * 1024
          || totalUncompressedBytes + entry.size > 2 * 1024 * 1024 * 1024) {
          throw new Error('Java runtime archive exceeds the allowed uncompressed size.')
        }
        totalUncompressedBytes += entry.size
      }
      return true
    },
  })
}

function validateTarPath(path: string): void {
  if (!path || path.includes('\\') || isAbsolute(path)
    || path.split('/').some(part => part === '..')) {
    throw new Error('Java runtime archive contains an unsafe path.')
  }
}

function resolveArchivePath(root: string, path: string): string {
  if (!path || path.includes('\\') || isAbsolute(path)) {
    throw new Error('Java runtime archive contains an unsafe path.')
  }
  const destination = resolve(root, path)
  assertPathInside(root, destination)
  return destination
}

function assertPathInside(root: string, destination: string): void {
  const relativePath = relative(resolve(root), resolve(destination))
  if (!relativePath || relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
    throw new Error('Java runtime archive contains a path outside its extraction directory.')
  }
}

function validatePackage(value: AdoptiumPackage | undefined): ValidatedAdoptiumPackage {
  if (!value || typeof value.link !== 'string' || typeof value.name !== 'string'
    || typeof value.checksum !== 'string' || !/^[a-f0-9]{64}$/i.test(value.checksum)
    || typeof value.size !== 'number' || !Number.isSafeInteger(value.size) || value.size <= 0
    || value.size > 1024 * 1024 * 1024
    || !/\.(?:zip|tar\.gz)$/i.test(value.name)) {
    throw new Error('Java runtime service returned incomplete package metadata.')
  }
  return {
    link: value.link,
    name: value.name,
    checksum: value.checksum,
    size: value.size,
  }
}

function getAdoptiumPlatform(): { os: string; architecture: string } {
  const os = process.platform === 'win32' ? 'windows'
    : process.platform === 'darwin' ? 'mac'
      : process.platform === 'linux' ? 'linux' : null
  const architecture = process.arch === 'x64' ? 'x64'
    : process.arch === 'arm64' ? 'aarch64'
      : process.arch === 'ia32' ? 'x86' : null
  if (!os || !architecture) throw new Error(`Java runtime download is not supported on ${process.platform}/${process.arch}.`)
  return { os, architecture }
}
