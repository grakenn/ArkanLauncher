import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AccountManager } from '../electron/main/services/auth/accountManager'
import type { AccountStore } from '../electron/main/services/auth/accountStore'
import { validateAccountId } from '../electron/main/services/auth/accountStore'
import { hasJavaEntitlement, MinecraftAuthService, parseMinecraftProfile } from '../electron/main/services/auth/minecraftAuth'
import { mapMicrosoftError, type MicrosoftAuthProvider, type MicrosoftIdentity } from '../electron/main/services/auth/microsoft'
import { EncryptedTokenStorage, type SecureTextStorage } from '../electron/main/services/auth/tokenStorage'
import { AUTH_MESSAGES, AuthFailure, type AccountSnapshot, type DeviceCodePrompt, type MinecraftAccount } from '../electron/main/services/auth/types'
import { XboxAuthService } from '../electron/main/services/auth/xboxAuth'
import { validateArgumentCount, validateOptionalAccountId, validateVerificationCode } from '../electron/main/ipc/authValidators'

const EMPTY: AccountSnapshot = { accounts: [], activeAccountId: null, defaultAccountId: null }

describe('account manager', () => {
  it('manages several accounts, active/default selection, logout and removal independently', async () => {
    const store = new MemoryAccountStore()
    const microsoft = new FakeMicrosoftAuth([
      { accountId: 'home-a.tenant', accessToken: 'access-a' },
      { accountId: 'home-b.tenant', accessToken: 'access-b' },
    ])
    const manager = new AccountManager(store, microsoft, {
      async verifyMicrosoftAccount(token) {
        return { kind: 'ready', profile: profile(token === 'access-a' ? 'Alex' : 'Bee') }
      },
    })

    await manager.signIn(() => undefined)
    let snapshot = await manager.signIn(() => undefined)
    const restored = await manager.restoreSession()
    expect(restored).toMatchObject({ authenticated: true, account: { username: 'Bee' }, error: null })
    expect(snapshot.accounts.map(account => account.username)).toEqual(['Alex', 'Bee'])
    expect(snapshot.activeAccountId).toBe('home-b.tenant')
    expect(snapshot.defaultAccountId).toBe('home-a.tenant')

    snapshot = await manager.switchAccount('home-a.tenant')
    expect(snapshot.activeAccountId).toBe('home-a.tenant')
    snapshot = await manager.setDefaultAccount('home-b.tenant')
    expect(snapshot.defaultAccountId).toBe('home-b.tenant')
    snapshot = await manager.removeAccount('home-b.tenant')
    expect(snapshot.accounts).toHaveLength(1)
    expect(snapshot.activeAccountId).toBe('home-a.tenant')
    expect(snapshot.defaultAccountId).toBe('home-a.tenant')

    snapshot = await manager.logoutActiveAccount()
    expect(snapshot.activeAccountId).toBeNull()
    expect(snapshot.accounts[0].status).toBe('signed-out')
    expect(microsoft.removed).toContain('home-a.tenant')
  })

  it('records non-owning Microsoft accounts without granting Java access', async () => {
    const store = new MemoryAccountStore()
    const manager = new AccountManager(
      store,
      new FakeMicrosoftAuth([{ accountId: 'consumer-user', accessToken: 'no-license' }]),
      { async verifyMicrosoftAccount() { return { kind: 'java-unowned' } } },
    )

    await expect(manager.signIn(() => undefined)).rejects.toMatchObject({ code: 'JAVA_OWNERSHIP_REQUIRED' })
    const snapshot = await manager.getSnapshot()
    expect(snapshot.accounts[0]).toMatchObject({ javaOwned: false, status: 'java-unowned' })
    expect(snapshot.activeAccountId).toBeNull()
    expect(AUTH_MESSAGES.JAVA_OWNERSHIP_REQUIRED)
      .toBe('Esta conta Microsoft não possui uma licença válida do Minecraft Java Edition.')
  })

  it('retains a signed-in identity when Minecraft verification is temporarily unavailable', async () => {
    const store = new MemoryAccountStore()
    const manager = new AccountManager(
      store,
      new FakeMicrosoftAuth([{ accountId: 'account-id', accessToken: 'token' }]),
      { async verifyMicrosoftAccount() { throw new AuthFailure('NETWORK_ERROR', AUTH_MESSAGES.NETWORK_ERROR) } },
    )

    await expect(manager.signIn(() => undefined)).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
    expect((await manager.getSnapshot()).accounts[0])
      .toMatchObject({ status: 'verification-failed', javaOwned: false })
  })

  it('clears account selection when refreshed Minecraft credentials are rejected', async () => {
    const store = new MemoryAccountStore()
    let rejectCredentials = false
    const manager = new AccountManager(
      store,
      new FakeMicrosoftAuth([{ accountId: 'account-id', accessToken: 'token' }]),
      {
        async verifyMicrosoftAccount() {
          if (rejectCredentials) throw new AuthFailure('REAUTH_REQUIRED', AUTH_MESSAGES.REAUTH_REQUIRED)
          return { kind: 'ready', profile: profile('ArkanPlayer') }
        },
      },
    )

    await manager.signIn(() => undefined)
    rejectCredentials = true
    await expect(manager.refreshAccount()).rejects.toMatchObject({ code: 'REAUTH_REQUIRED' })
    expect(await manager.getSnapshot()).toMatchObject({
      activeAccountId: null,
      defaultAccountId: null,
      accounts: [{ id: 'account-id', status: 'signed-out' }],
    })
  })

  it('requires Microsoft sign-in on first access with no stored account', async () => {
    const manager = new AccountManager(
      new MemoryAccountStore(),
      new FakeMicrosoftAuth([]),
      { async verifyMicrosoftAccount() { return { kind: 'ready', profile: profile('ArkanPlayer') } } },
    )

    await expect(manager.ensureAuthenticated()).rejects.toMatchObject({ code: 'NO_ACTIVE_ACCOUNT' })
    await expect(manager.restoreSession()).resolves.toEqual({
      authenticated: false,
      account: null,
      error: null,
    })
  })

  it('returns to an unauthenticated state when a stored session has expired', async () => {
    const store = new MemoryAccountStore()
    const accountId = 'persisted-account'
    await store.write(readySnapshot(accountId, 'ArkanPlayer'))
    const microsoft = new FakeMicrosoftAuth([{ accountId, accessToken: 'expired-token' }])
    microsoft.expire(accountId)
    const manager = new AccountManager(
      store,
      microsoft,
      { async verifyMicrosoftAccount() { return { kind: 'ready', profile: profile('ArkanPlayer') } } },
    )

    await expect(manager.restoreSession()).resolves.toMatchObject({
      authenticated: false,
      account: null,
      error: AUTH_MESSAGES.REAUTH_REQUIRED,
    })
    expect(await store.read()).toMatchObject({ activeAccountId: null, accounts: [{ status: 'signed-out' }] })
  })

  it('fails closed on a network failure while restoring a stored session', async () => {
    const store = new MemoryAccountStore()
    const accountId = 'persisted-account'
    await store.write(readySnapshot(accountId, 'ArkanPlayer'))
    const manager = new AccountManager(
      store,
      new FakeMicrosoftAuth([{ accountId, accessToken: 'token' }]),
      { async verifyMicrosoftAccount() { throw new AuthFailure('NETWORK_ERROR', AUTH_MESSAGES.NETWORK_ERROR) } },
    )

    await expect(manager.restoreSession()).resolves.toMatchObject({
      authenticated: false,
      error: AUTH_MESSAGES.NETWORK_ERROR,
    })
    expect(await store.read()).toMatchObject({ activeAccountId: accountId, accounts: [{ status: 'ready' }] })
  })

  it('does not create an account when device-code sign-in is cancelled', async () => {
    const store = new MemoryAccountStore()
    const manager = new AccountManager(
      store,
      new FakeMicrosoftAuth([], new AuthFailure('AUTH_CANCELLED', AUTH_MESSAGES.AUTH_CANCELLED)),
      { async verifyMicrosoftAccount() { return { kind: 'ready', profile: profile('ArkanPlayer') } } },
    )

    await expect(manager.signIn(() => undefined)).rejects.toMatchObject({ code: 'AUTH_CANCELLED' })
    expect(await store.read()).toEqual(EMPTY)
  })
})

describe('encrypted MSAL token storage', () => {
  it('writes only ciphertext and restores the serialized cache', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'arkan-auth-'))
    try {
      const storage = new EncryptedTokenStorage(new TestSecureStorage(), directory)
      const cache = '{"refresh_token":"never-store-this-in-plaintext"}'
      await storage.write(cache)
      const persisted = await readFile(join(directory, 'auth', 'msal-cache.enc'), 'utf8')
      expect(persisted).not.toContain('never-store-this-in-plaintext')
      expect(await storage.read()).toBe(cache)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('fails closed when asynchronous OS encryption is unavailable', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'arkan-auth-'))
    try {
      const unavailable = new EncryptedTokenStorage(new TestSecureStorage(false), directory)
      await expect(unavailable.write('secret')).rejects.toMatchObject({ code: 'SECURE_STORAGE_UNAVAILABLE' })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('rewrites cache ciphertext when the OS key provider requests rotation', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'arkan-auth-'))
    try {
      const secureStorage = new TestSecureStorage()
      const storage = new EncryptedTokenStorage(secureStorage, directory)
      await storage.write('cached tokens')
      const cachePath = join(directory, 'auth', 'msal-cache.enc')
      const before = await readFile(cachePath, 'utf8')
      secureStorage.requestReEncryption = true

      await expect(storage.read()).resolves.toBe('cached tokens')
      expect(await readFile(cachePath, 'utf8')).not.toBe(before)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('does not silently replace a corrupted encrypted cache', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'arkan-auth-'))
    try {
      const storage = new EncryptedTokenStorage(new TestSecureStorage(), directory)
      await storage.write('cached tokens')
      await writeFile(join(directory, 'auth', 'msal-cache.enc'), 'not ciphertext')
      await expect(storage.read()).rejects.toMatchObject({ code: 'SECURE_STORAGE_CORRUPTED' })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})

describe('Minecraft entitlement and profile verification', () => {
  it('requires a Java entitlement and rejects unknown products', () => {
    expect(hasJavaEntitlement({ items: [{ name: 'game_minecraft' }] })).toBe(true)
    expect(hasJavaEntitlement({ items: [{ name: 'product_minecraft' }] })).toBe(true)
    expect(hasJavaEntitlement({ items: [{ name: 'product_dungeons' }] })).toBe(false)
    expect(hasJavaEntitlement({ items: [] })).toBe(false)
  })

  it('normalizes profile UUID and only accepts active official texture URLs', () => {
    const result = parseMinecraftProfile({
      id: '0123456789abcdef0123456789abcdef',
      name: 'ArkanPlayer',
      skins: [
        { state: 'ACTIVE', url: 'https://textures.minecraft.net/texture/skin-id' },
        { state: 'ACTIVE', url: 'https://textures.minecraft.net.attacker.invalid/texture/other' },
      ],
      capes: [{ state: 'ACTIVE', url: 'https://textures.minecraft.net/texture/cape-id' }],
    })
    expect(result.uuid).toBe('01234567-89ab-cdef-0123-456789abcdef')
    expect(result.skinUrl).toBe('https://textures.minecraft.net/texture/skin-id')
    expect(result.capeUrls).toEqual(['https://textures.minecraft.net/texture/cape-id'])
    expect(() => parseMinecraftProfile({ id: 'bad', name: 'premium-user' }))
      .toThrow(AUTH_MESSAGES.JAVA_PROFILE_UNAVAILABLE)
  })

  it('does not request a Minecraft profile when the entitlement response is empty', async () => {
    const requests: string[] = []
    const xbox = new XboxAuthService(async input => {
      requests.push(String(input))
      return jsonResponse(requests.length === 1
        ? { Token: 'xbl', DisplayClaims: { xui: [{ uhs: 'hash' }] } }
        : { Token: 'xsts', DisplayClaims: { xui: [{ uhs: 'hash' }] } })
    })
    const minecraft = new MinecraftAuthService(xbox, async input => {
      requests.push(String(input))
      if (String(input).endsWith('/authentication/login_with_xbox')) return jsonResponse({ access_token: 'minecraft-token' })
      if (String(input).endsWith('/entitlements/mcstore')) return jsonResponse({ items: [] })
      throw new Error('Profile lookup must not happen for unowned accounts.')
    })

    await expect(minecraft.verifyMicrosoftAccount('microsoft-token')).resolves.toEqual({ kind: 'java-unowned' })
    expect(requests).toHaveLength(4)
    expect(requests[0]).toBe('https://user.auth.xboxlive.com/user/authenticate')
    expect(requests[1]).toBe('https://xsts.auth.xboxlive.com/xsts/authorize')
  })

  it('classifies a successful Microsoft login without a Minecraft profile', async () => {
    const xbox = new XboxAuthService(async input => jsonResponse(String(input).includes('user.auth')
      ? { Token: 'xbl', DisplayClaims: { xui: [{ uhs: 'hash' }] } }
      : { Token: 'xsts', DisplayClaims: { xui: [{ uhs: 'hash' }] } }))
    const minecraft = new MinecraftAuthService(xbox, async input => {
      if (String(input).endsWith('/authentication/login_with_xbox')) return jsonResponse({ access_token: 'mc-token' })
      if (String(input).endsWith('/entitlements/mcstore')) return jsonResponse({ items: [{ name: 'game_minecraft' }] })
      return new Response('{}', { status: 404 })
    })
    await expect(minecraft.verifyMicrosoftAccount('microsoft-token'))
      .resolves.toEqual({ kind: 'profile-unavailable' })
  })
})

describe('Xbox XSTS error mapping', () => {
  it.each([
    [2148916233, 'XBOX_ACCOUNT_UNAVAILABLE'],
    [2148916235, 'XBOX_REGION_UNAVAILABLE'],
    [2148916236, 'XBOX_AGE_VERIFICATION_REQUIRED'],
    [2148916237, 'XBOX_AGE_VERIFICATION_REQUIRED'],
    [2148916238, 'XBOX_CHILD_ACCOUNT'],
    [12345, 'XSTS_REJECTED'],
  ] as const)('maps XErr %i to a localized account status', async (xErr, code) => {
    const xbox = new XboxAuthService(async input => {
      if (String(input).includes('user.auth')) {
        return jsonResponse({ Token: 'xbl', DisplayClaims: { xui: [{ uhs: 'hash' }] } })
      }
      return new Response(JSON.stringify({ XErr: xErr }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    await expect(xbox.authenticate('microsoft-token')).rejects.toMatchObject({ code })
  })
})

describe('auth IPC validation and error mapping', () => {
  it('rejects malformed or oversized account ids and device codes', () => {
    expect(validateAccountId('home-id.tenant-id')).toBe('home-id.tenant-id')
    expect(validateOptionalAccountId(undefined)).toBeUndefined()
    expect(() => validateAccountId(' id-with-padding ')).toThrow()
    expect(() => validateAccountId('x'.repeat(513))).toThrow()
    expect(validateVerificationCode('ABCD-EFGH')).toBe('ABCD-EFGH')
    expect(() => validateVerificationCode('DROP TABLE')).toThrow()
  })

  it('rejects unexpected arguments on zero-argument IPC methods', () => {
    expect(() => validateArgumentCount([], 0)).not.toThrow()
    expect(() => validateArgumentCount(['unexpected'], 0)).toThrow()
    expect(() => validateArgumentCount([], 1)).toThrow()
  })

  it('maps MSAL device cancellation and expiration to safe localized errors', () => {
    expect(mapMicrosoftError({ errorCode: 'device_code_polling_cancelled' }).code).toBe('AUTH_CANCELLED')
    expect(mapMicrosoftError({ errorCode: 'device_code_expired' }).code).toBe('AUTH_EXPIRED')
    expect(mapMicrosoftError({ errorCode: 'no_tokens_found' }).code).toBe('REAUTH_REQUIRED')
    expect(mapMicrosoftError({ errorCode: 'network_error' }).code).toBe('NETWORK_ERROR')
  })
})

class MemoryAccountStore implements AccountStore {
  private snapshot = structuredClone(EMPTY)
  async read(): Promise<AccountSnapshot> { return structuredClone(this.snapshot) }
  async write(snapshot: AccountSnapshot): Promise<void> { this.snapshot = structuredClone(snapshot) }
}

class FakeMicrosoftAuth implements MicrosoftAuthProvider {
  readonly removed: string[] = []
  private readonly tokens = new Map<string, string>()

  constructor(
    private readonly identities: MicrosoftIdentity[],
    private readonly signInError?: AuthFailure,
  ) {
    for (const identity of identities) this.tokens.set(identity.accountId, identity.accessToken)
  }

  async signIn(_callback: (prompt: DeviceCodePrompt) => void): Promise<MicrosoftIdentity> {
    if (this.signInError) throw this.signInError
    const identity = this.identities.shift()
    if (!identity) throw new Error('No fake identity left.')
    return identity
  }

  cancelSignIn(): boolean { return true }
  async acquireAccessToken(accountId: string): Promise<string> {
    const token = this.tokens.get(accountId)
    if (!token) throw new AuthFailure('REAUTH_REQUIRED', AUTH_MESSAGES.REAUTH_REQUIRED)
    return token
  }
  async removeAccount(accountId: string): Promise<void> {
    this.removed.push(accountId)
    this.tokens.delete(accountId)
  }
  expire(accountId: string): void { this.tokens.delete(accountId) }
}

class TestSecureStorage implements SecureTextStorage {
  requestReEncryption = false
  private reEncryptionRequested = false

  constructor(private readonly available = true) {}
  async isAsyncEncryptionAvailable(): Promise<boolean> { return this.available }
  async encryptStringAsync(value: string): Promise<Buffer> {
    const prefix = this.reEncryptionRequested ? 're-encrypted:' : 'encrypted:'
    return Buffer.from(`${prefix}${Buffer.from(value).toString('base64')}`)
  }
  async decryptStringAsync(value: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }> {
    const ciphertext = value.toString()
    const prefix = ciphertext.startsWith('re-encrypted:') ? 're-encrypted:' : 'encrypted:'
    if (!ciphertext.startsWith(prefix)) throw new Error('Invalid ciphertext')
    const result = Buffer.from(ciphertext.slice(prefix.length), 'base64').toString()
    if (this.requestReEncryption && !this.reEncryptionRequested) {
      this.reEncryptionRequested = true
      return { result, shouldReEncrypt: true }
    }
    return { result, shouldReEncrypt: false }
  }
}

function profile(username: string) {
  return {
    username,
    uuid: '01234567-89ab-cdef-0123-456789abcdef',
    skinUrl: null,
    capeUrls: [],
  }
}

function readySnapshot(accountId: string, username: string): AccountSnapshot {
  const timestamp = '2026-01-01T00:00:00.000Z'
  return {
    accounts: [{
      id: accountId,
      ...profile(username),
      javaOwned: true,
      status: 'ready',
      addedAt: timestamp,
      refreshedAt: timestamp,
    }],
    activeAccountId: accountId,
    defaultAccountId: accountId,
  }
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}
