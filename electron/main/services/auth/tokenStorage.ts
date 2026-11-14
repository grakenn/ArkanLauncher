import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AuthFailure, authFailure } from './types'

export interface SecureTextStorage {
  isAsyncEncryptionAvailable(): Promise<boolean>
  encryptStringAsync(value: string): Promise<Buffer>
  decryptStringAsync(value: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
}

export class EncryptedTokenStorage {
  private readonly filePath: string

  constructor(private readonly secureStorage: SecureTextStorage, userDataDirectory: string) {
    this.filePath = join(userDataDirectory, 'auth', 'msal-cache.enc')
  }

  async read(): Promise<string> {
    await this.requireEncryption()
    try {
      const encrypted = await readFile(this.filePath, 'utf8')
      const ciphertext = Buffer.from(encrypted, 'base64')
      const decrypted = await this.secureStorage.decryptStringAsync(ciphertext)
      if (!decrypted.shouldReEncrypt) return decrypted.result

      const refreshed = await this.secureStorage.decryptStringAsync(ciphertext)
      try {
        await this.persistEncryptedCache(refreshed.result)
      } catch {
        throw authFailure('SECURE_STORAGE_UNAVAILABLE')
      }
      return refreshed.result
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
      if (error instanceof AuthFailure) throw error
      throw authFailure('SECURE_STORAGE_CORRUPTED')
    }
  }

  async write(serializedCache: string): Promise<void> {
    await this.requireEncryption()
    try {
      await this.persistEncryptedCache(serializedCache)
    } catch (error) {
      if (error instanceof AuthFailure) throw error
      throw authFailure('SECURE_STORAGE_UNAVAILABLE')
    }
  }

  async clear(): Promise<void> {
    await this.write('')
  }

  private async requireEncryption(): Promise<void> {
    try {
      if (!await this.secureStorage.isAsyncEncryptionAvailable()) {
        throw authFailure('SECURE_STORAGE_UNAVAILABLE')
      }
    } catch (error) {
      if (error instanceof AuthFailure) throw error
      throw authFailure('SECURE_STORAGE_UNAVAILABLE')
    }
  }

  private async persistEncryptedCache(serializedCache: string): Promise<void> {
    const encrypted = (await this.secureStorage.encryptStringAsync(serializedCache)).toString('base64')
    await mkdir(dirname(this.filePath), { recursive: true, mode: 0o700 })
    const temporaryPath = `${this.filePath}.tmp`
    await writeFile(temporaryPath, encrypted, { encoding: 'utf8', mode: 0o600 })
    await rename(temporaryPath, this.filePath)
  }
}
