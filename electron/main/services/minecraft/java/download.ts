import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export interface DownloadRequest {
  signal: AbortSignal
  sha1?: string
  sha256?: string
  size?: number
  allowedHosts: ReadonlySet<string>
  onBytes?: (bytes: number) => void
  request?: typeof fetch
}

export async function downloadVerifiedFile(url: string, destination: string, options: DownloadRequest): Promise<number> {
  if (options.sha1 && !/^[a-f0-9]{40}$/i.test(options.sha1)) throw new Error('Invalid expected SHA-1 checksum.')
  if (options.sha256 && !/^[a-f0-9]{64}$/i.test(options.sha256)) throw new Error('Invalid expected SHA-256 checksum.')
  if (options.sha1 && options.sha256) throw new Error('Specify only one expected checksum algorithm.')
  if (options.size !== undefined && (!Number.isSafeInteger(options.size) || options.size < 0)) {
    throw new Error('Invalid expected download size.')
  }
  assertDownloadUrl(url, options.allowedHosts)
  if (await isVerified(destination, options.sha1, options.size, options.sha256)) {
    options.onBytes?.(options.size ?? 0)
    return 0
  }
  if (options.signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError')

  const partialPath = join(dirname(destination), `.${process.pid}-${randomUUID()}.part`)
  await mkdir(dirname(destination), { recursive: true })
  const request = options.request ?? fetch
  let response: Response
  try {
    response = await request(url, { signal: options.signal, redirect: 'follow' })
  } catch (error) {
    if (options.signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    throw new Error(`Download failed: ${errorMessage(error)}`)
  }
  if (!response.ok) throw new Error(`Download failed with HTTP ${response.status}.`)
  assertDownloadUrl(response.url || url, options.allowedHosts)
  const responseSize = Number(response.headers.get('content-length') ?? 0)
  const maximumSize = options.size ?? 2 * 1024 * 1024 * 1024
  if (responseSize > maximumSize) throw new Error('Download exceeds the expected file size.')
  if (!response.body) throw new Error('Download returned an empty response body.')

  const file = await open(partialPath, 'wx')
  const hash = createHash(options.sha256 ? 'sha256' : 'sha1')
  let total = 0
  try {
    const reader = response.body.getReader()
    while (true) {
      if (options.signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
      const { done, value } = await reader.read()
      if (done) break
      const chunk = Buffer.from(value)
      total += chunk.byteLength
      if (total > maximumSize) throw new Error('Download exceeds the expected file size.')
      if (options.size !== undefined && total > options.size) throw new Error('Download is larger than official metadata declares.')
      hash.update(chunk)
      let written = 0
      while (written < chunk.byteLength) {
        const result = await file.write(chunk, written, chunk.byteLength - written, total - chunk.byteLength + written)
        if (result.bytesWritten <= 0) throw new Error('Could not write the downloaded file completely.')
        written += result.bytesWritten
      }
      options.onBytes?.(chunk.byteLength)
    }
    if (options.size !== undefined && total !== options.size) {
      throw new Error(`Incomplete download: expected ${options.size} bytes, received ${total}.`)
    }
    const digest = hash.digest('hex')
    if (options.sha1 && digest.toLowerCase() !== options.sha1.toLowerCase()) {
      throw new Error('Downloaded file failed its official SHA-1 integrity check.')
    }
    if (options.sha256 && digest.toLowerCase() !== options.sha256.toLowerCase()) {
      throw new Error('Downloaded file failed its official SHA-256 integrity check.')
    }
    await file.sync()
    await file.close()
    await rename(partialPath, destination)
    return total
  } catch (error) {
    await file.close().catch(() => undefined)
    await rm(partialPath, { force: true })
    throw error
  }
}

export async function isVerified(path: string, sha1?: string, size?: number, sha256?: string): Promise<boolean> {
  try {
    const info = await stat(path)
    if (!info.isFile() || (size !== undefined && info.size !== size)) return false
    const expectedHash = sha256 ?? sha1
    if (!expectedHash) return size !== undefined && size > 0
    const file = await open(path, 'r')
    const hash = createHash(sha256 ? 'sha256' : 'sha1')
    try {
      const buffer = Buffer.allocUnsafe(128 * 1024)
      let position = 0
      while (position < info.size) {
        const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, info.size - position), position)
        if (bytesRead === 0) return false
        hash.update(buffer.subarray(0, bytesRead))
        position += bytesRead
      }
    } finally {
      await file.close()
    }
    return hash.digest('hex').toLowerCase() === expectedHash.toLowerCase()
  } catch {
    return false
  }
}

export function assertDownloadUrl(value: string, allowedHosts: ReadonlySet<string>): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('Official metadata contains an invalid download URL.')
  }
  if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname.toLowerCase())
    || url.username || url.password) {
    throw new Error(`Refusing download from an untrusted source (${url.hostname}).`)
  }
  return url
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'network error'
}
