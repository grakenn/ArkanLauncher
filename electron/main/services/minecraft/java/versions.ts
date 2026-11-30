import { createHash } from 'node:crypto'
import { isMinecraftVersionId } from './versionId'

export interface MinecraftVersion {
  id: string
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha'
  url: string
  releaseTime: string
  sha1?: string
}

export interface VersionManifest {
  latest: { release: string; snapshot: string }
  versions: MinecraftVersion[]
}

export interface VersionMetadata extends Record<string, unknown> {
  id: string
  type: MinecraftVersion['type']
  mainClass: string
  downloads: {
    client: { url: string; sha1: string; size: number }
  }
}

export const VERSION_MANIFEST_URL = 'https://launchermeta.mojang.com/mc/game/version_manifest_v2.json'
const ALLOWED_METADATA_HOSTS = new Set(['launchermeta.mojang.com', 'piston-meta.mojang.com'])
const ALLOWED_CLIENT_HOSTS = new Set(['piston-data.mojang.com', 'launcher.mojang.com'])

export async function discoverMinecraftVersions(
  request: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<MinecraftVersion[]> {
  const manifest = await fetchJson<unknown>(VERSION_MANIFEST_URL, request, ALLOWED_METADATA_HOSTS, undefined, signal)
  if (!isRecord(manifest)) throw new Error('Official Minecraft version manifest is incomplete: expected an object.')
  const latest = manifest.latest
  if (!isRecord(latest)
    || !isMinecraftVersionId(latest.release)
    || !isMinecraftVersionId(latest.snapshot)) {
    throw new Error('Official Minecraft version manifest is incomplete: latest release or snapshot is invalid.')
  }
  if (!Array.isArray(manifest.versions) || manifest.versions.length === 0) {
    throw new Error('Official Minecraft version manifest is incomplete: versions list is missing or empty.')
  }
  return manifest.versions.map((version, index) => validateVersion(version, `versions[${index}]`))
}

export async function getVersionMetadata(
  version: MinecraftVersion,
  request: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<VersionMetadata> {
  assertOfficialUrl(version.url, ALLOWED_METADATA_HOSTS)
  const metadata = await fetchJson<VersionMetadata>(version.url, request, ALLOWED_METADATA_HOSTS, version.sha1, signal)
  if (metadata.id !== version.id || !metadata.downloads?.client || !metadata.mainClass) {
    throw new Error(`Official metadata for Minecraft ${version.id} is incomplete or inconsistent.`)
  }
  validateDownload(metadata.downloads.client)
  assertOfficialUrl(metadata.downloads.client.url, ALLOWED_CLIENT_HOSTS)
  return metadata
}

export function validateVersion(input: unknown, location = 'version'): MinecraftVersion {
  if (!isRecord(input)) throw new Error(`Official Minecraft ${location} is invalid: expected an object.`)
  const value = input as Record<string, unknown>
  if (!isMinecraftVersionId(value.id)) {
    throw new Error(`Official Minecraft ${location}.id is invalid.`)
  }
  if (!['release', 'snapshot', 'old_beta', 'old_alpha'].includes(String(value.type))) {
    throw new Error(`Official Minecraft ${location}.type is invalid.`)
  }
  if (typeof value.url !== 'string') throw new Error(`Official Minecraft ${location}.url is missing or invalid.`)
  try {
    assertOfficialUrl(value.url, ALLOWED_METADATA_HOSTS)
  } catch (error) {
    throw new Error(`Official Minecraft ${location}.url is invalid: ${errorMessage(error)}`)
  }
  if (typeof value.releaseTime !== 'string' || !Number.isFinite(Date.parse(value.releaseTime))) {
    throw new Error(`Official Minecraft ${location}.releaseTime is missing or invalid.`)
  }
  if (value.sha1 !== undefined && (typeof value.sha1 !== 'string' || !/^[a-f0-9]{40}$/i.test(value.sha1))) {
    throw new Error(`Official Minecraft ${location}.sha1 is invalid.`)
  }
  return {
    id: value.id,
    type: value.type as MinecraftVersion['type'],
    url: value.url,
    releaseTime: value.releaseTime,
    ...(typeof value.sha1 === 'string' ? { sha1: value.sha1.toLowerCase() } : {}),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function validateDownload(input: unknown): asserts input is { url: string; sha1: string; size: number } {
  if (!input || typeof input !== 'object') throw new Error('Official Minecraft download metadata is invalid.')
  const download = input as Record<string, unknown>
  if (typeof download.url !== 'string' || typeof download.sha1 !== 'string'
    || !/^[a-f0-9]{40}$/i.test(download.sha1) || !Number.isSafeInteger(download.size)
    || Number(download.size) < 0 || Number(download.size) > 2 * 1024 * 1024 * 1024) {
    throw new Error('Official Minecraft download metadata is invalid.')
  }
}

export function assertOfficialUrl(value: string, allowedHosts: ReadonlySet<string>): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('Minecraft metadata contains an invalid download URL.')
  }
  if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname.toLowerCase())
    || url.username || url.password) {
    throw new Error(`Minecraft metadata references an untrusted source (${url.hostname}).`)
  }
  return url
}

async function fetchJson<T>(
  url: string,
  request: typeof fetch,
  allowedHosts: ReadonlySet<string>,
  expectedSha1?: string,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    const requestSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
      : AbortSignal.timeout(20_000)
    response = await request(url, { signal: requestSignal })
  } catch (error) {
    if (signal?.aborted) throw new DOMException('A instalação foi cancelada.', 'AbortError')
    throw new Error(`Could not reach official Minecraft metadata: ${errorMessage(error)}`)
  }
  if (!response.ok) throw new Error(`Official Minecraft metadata request failed (${response.status}).`)
  assertOfficialUrl(response.url || url, allowedHosts)
  const length = Number(response.headers.get('content-length') ?? 0)
  if (length > 20 * 1024 * 1024) throw new Error('Official Minecraft metadata exceeds the allowed size.')
  try {
    const body = Buffer.from(await response.arrayBuffer())
    if (expectedSha1 && createHash('sha1').update(body).digest('hex') !== expectedSha1) {
      throw new Error('Official Minecraft metadata failed its SHA-1 integrity check.')
    }
    return JSON.parse(body.toString('utf8')) as T
  } catch {
    if (expectedSha1) throw new Error('Official Minecraft metadata failed its integrity or JSON check.')
    throw new Error('Official Minecraft metadata returned invalid JSON.')
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'network error'
}
