import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AuthFailure, authFailure, type AccountSnapshot, type MinecraftAccount } from './types'

export interface AccountStore {
  read(): Promise<AccountSnapshot>
  write(snapshot: AccountSnapshot): Promise<void>
}

const EMPTY_SNAPSHOT: AccountSnapshot = {
  accounts: [],
  activeAccountId: null,
  defaultAccountId: null,
}

export class FileAccountStore implements AccountStore {
  private readonly filePath: string

  constructor(userDataDirectory: string) {
    this.filePath = join(userDataDirectory, 'accounts.json')
  }

  async read(): Promise<AccountSnapshot> {
    try {
      return validateSnapshot(JSON.parse(await readFile(this.filePath, 'utf8')))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(EMPTY_SNAPSHOT)
      if (error instanceof AuthFailure) throw error
      throw authFailure('ACCOUNT_DATA_CORRUPTED')
    }
  }

  async write(snapshot: AccountSnapshot): Promise<void> {
    const validated = validateSnapshot(snapshot)
    await mkdir(dirname(this.filePath), { recursive: true })
    const temporaryPath = `${this.filePath}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(validated, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    await rename(temporaryPath, this.filePath)
  }
}

export function validateAccountId(input: unknown): string {
  if (typeof input !== 'string' || input.length < 1 || input.length > 512 || input.trim() !== input
    || /[\u0000-\u001f\u007f]/.test(input)) {
    throw authFailure('INVALID_REQUEST')
  }
  return input
}

function validateSnapshot(input: unknown): AccountSnapshot {
  if (!input || typeof input !== 'object') throw authFailure('ACCOUNT_DATA_CORRUPTED')
  const value = input as Record<string, unknown>
  if (!Array.isArray(value.accounts)) throw authFailure('ACCOUNT_DATA_CORRUPTED')
  const accounts = value.accounts.map(validateAccount)
  const ids = new Set(accounts.map(account => account.id))
  if (ids.size !== accounts.length) throw authFailure('ACCOUNT_DATA_CORRUPTED')

  const activeAccountId = nullableId(value.activeAccountId)
  const defaultAccountId = nullableId(value.defaultAccountId)
  if ((activeAccountId && !accounts.some(account => account.id === activeAccountId && account.status === 'ready'))
    || (defaultAccountId && !accounts.some(account => account.id === defaultAccountId && account.status === 'ready'))) {
    throw authFailure('ACCOUNT_DATA_CORRUPTED')
  }
  return { accounts, activeAccountId, defaultAccountId }
}

function validateAccount(input: unknown): MinecraftAccount {
  if (!input || typeof input !== 'object') throw authFailure('ACCOUNT_DATA_CORRUPTED')
  const value = input as Record<string, unknown>
  const id = validateStoredId(value.id)
  const status = value.status
  const username = value.username
  const uuid = value.uuid
  const skinUrl = value.skinUrl
  const capeUrls = value.capeUrls
  const validStatuses = ['ready', 'java-unowned', 'profile-unavailable', 'verification-failed', 'signed-out']
  if (!validStatuses.includes(String(status))
    || (username !== null && (typeof username !== 'string' || !/^[A-Za-z0-9_]{1,16}$/.test(username)))
    || (uuid !== null && (typeof uuid !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(uuid)))
    || (skinUrl !== null && !isTrustedTextureUrl(skinUrl))
    || !Array.isArray(capeUrls) || !capeUrls.every(isTrustedTextureUrl)
    || typeof value.javaOwned !== 'boolean'
    || typeof value.addedAt !== 'string' || !Number.isFinite(Date.parse(value.addedAt))
    || typeof value.refreshedAt !== 'string' || !Number.isFinite(Date.parse(value.refreshedAt))) {
    throw authFailure('ACCOUNT_DATA_CORRUPTED')
  }
  if (status === 'ready' && (value.javaOwned !== true || !username || !uuid)) {
    throw authFailure('ACCOUNT_DATA_CORRUPTED')
  }
  if (status === 'java-unowned' && value.javaOwned !== false) throw authFailure('ACCOUNT_DATA_CORRUPTED')
  if (status === 'verification-failed' && value.javaOwned !== false) throw authFailure('ACCOUNT_DATA_CORRUPTED')
  return {
    id,
    username: username as string | null,
    uuid: uuid as string | null,
    skinUrl: skinUrl as string | null,
    capeUrls: capeUrls as string[],
    javaOwned: value.javaOwned,
    status: status as MinecraftAccount['status'],
    addedAt: value.addedAt as string,
    refreshedAt: value.refreshedAt as string,
  }
}

function validateStoredId(input: unknown): string {
  try {
    return validateAccountId(input)
  } catch {
    throw authFailure('ACCOUNT_DATA_CORRUPTED')
  }
}

function nullableId(value: unknown): string | null {
  return value === null ? null : validateStoredId(value)
}

function isTrustedTextureUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'textures.minecraft.net'
  } catch {
    return false
  }
}
