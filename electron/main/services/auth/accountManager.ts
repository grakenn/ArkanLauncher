import type { AccountStore } from './accountStore'
import {
  AuthFailure, authFailure, type AccountSnapshot, type AuthSessionState,
  type DeviceCodePrompt, type MinecraftAccount,
} from './types'
import type { MicrosoftAuthProvider } from './microsoft'
import type { MinecraftVerification } from './minecraftAuth'

const SESSION_VALIDATION_TTL_MS = 5 * 60 * 1000

export interface MinecraftAccountVerifier {
  verifyMicrosoftAccount(accessToken: string): Promise<MinecraftVerification>
  authenticateForJava?(accessToken: string): Promise<{
    verification: MinecraftVerification
    accessToken: string
    xuid: string
  }>
}

export interface ActiveMinecraftJavaSession {
  username: string
  uuid: string
  accessToken: string
  xuid: string
  clientId: string
}

export class AccountManager {
  private signingIn = false
  private stateListener: ((snapshot: AccountSnapshot) => void) | null = null
  private sessionListener: ((state: AuthSessionState) => void) | null = null
  private validatedSessionAccountId: string | null = null
  private sessionValidatedUntil = 0
  private sessionValidation: Promise<void> | null = null

  constructor(
    private readonly store: AccountStore,
    private readonly microsoft: MicrosoftAuthProvider,
    private readonly minecraft: MinecraftAccountVerifier,
  ) {}

  onStateChanged(listener: (snapshot: AccountSnapshot) => void): void {
    this.stateListener = listener
  }

  onSessionChanged(listener: (state: AuthSessionState) => void): void {
    this.sessionListener = listener
  }

  async getSnapshot(): Promise<AccountSnapshot> {
    return this.store.read()
  }

  async restoreSession(): Promise<AuthSessionState> {
    this.validatedSessionAccountId = null
    this.sessionValidatedUntil = 0
    try {
      await this.ensureAuthenticated()
      return await this.getSessionState()
    } catch (error) {
      if (!(error instanceof AuthFailure)) console.error('[Arkan auth] session_restore_failed')
      const message = error instanceof AuthFailure
        ? error.code === 'NO_ACTIVE_ACCOUNT' ? null : error.message
        : authFailure('UNKNOWN').message
      return this.invalidateSession(message)
    }
  }

  async ensureAuthenticated(): Promise<void> {
    const snapshot = await this.store.read()
    const accountId = snapshot.activeAccountId
    if (!accountId) {
      this.invalidateSession()
      throw authFailure('NO_ACTIVE_ACCOUNT')
    }
    if (this.validatedSessionAccountId === accountId && Date.now() < this.sessionValidatedUntil) return

    if (this.sessionValidation) return this.sessionValidation
    this.sessionValidation = (async () => {
      try {
        const account = await this.requireActiveJavaAccount()
        this.markSessionAuthenticated(account)
      } catch (error) {
        if (!(error instanceof AuthFailure)) console.error('[Arkan auth] session_validation_failed')
        this.invalidateSession(error instanceof AuthFailure ? error.message : authFailure('UNKNOWN').message)
        throw error
      } finally {
        this.sessionValidation = null
      }
    })()
    return this.sessionValidation
  }

  async monitorSession(): Promise<void> {
    if (!this.validatedSessionAccountId) return
    try {
      await this.ensureAuthenticated()
    } catch (error) {
      const code = error instanceof AuthFailure ? error.code : 'unclassified'
      console.warn(`[Arkan auth] session_validation_failed (${code})`)
    }
  }

  async signIn(onDeviceCode: (prompt: DeviceCodePrompt) => void): Promise<AccountSnapshot> {
    if (this.signingIn) throw authFailure('AUTH_IN_PROGRESS')
    this.signingIn = true
    try {
      const identity = await this.microsoft.signIn(onDeviceCode)
      let verification: MinecraftVerification
      try {
        verification = await this.minecraft.verifyMicrosoftAccount(identity.accessToken)
      } catch (error) {
        const snapshot = await this.store.read()
        const existing = snapshot.accounts.find(account => account.id === identity.accountId)
        const account = this.createVerificationFailedAccount(identity.accountId, existing?.addedAt)
        snapshot.accounts = upsertAccount(snapshot.accounts, account)
        this.clearSelectionForUnreadyAccount(snapshot, account)
        await this.persist(snapshot)
        throw error
      }
      const snapshot = await this.store.read()
      const existing = snapshot.accounts.find(account => account.id === identity.accountId)
      const account = this.createAccount(identity.accountId, verification, existing?.addedAt)
      snapshot.accounts = upsertAccount(snapshot.accounts, account)

      if (account.status === 'ready') {
        snapshot.activeAccountId = account.id
        snapshot.defaultAccountId ??= account.id
      } else {
        this.clearSelectionForUnreadyAccount(snapshot, account)
      }
      await this.persist(snapshot)
      if (account.status === 'ready') this.markSessionAuthenticated(account)

      if (verification.kind === 'java-unowned') throw authFailure('JAVA_OWNERSHIP_REQUIRED')
      if (verification.kind === 'profile-unavailable') throw authFailure('JAVA_PROFILE_UNAVAILABLE')
      return snapshot
    } finally {
      this.signingIn = false
    }
  }

  cancelSignIn(): boolean {
    return this.microsoft.cancelSignIn()
  }

  async switchAccount(accountId: string): Promise<AccountSnapshot> {
    this.ensureNotSigningIn()
    const snapshot = await this.store.read()
    const account = findAccount(snapshot, accountId)
    if (account.status === 'java-unowned') throw authFailure('JAVA_OWNERSHIP_REQUIRED')
    if (account.status === 'profile-unavailable') throw authFailure('JAVA_PROFILE_UNAVAILABLE')
    if (account.status === 'signed-out') throw authFailure('REAUTH_REQUIRED')

    const accessToken = await this.acquireAccessToken(snapshot, account)
    const verification = await this.verifyAccount(snapshot, account, accessToken)
    const updated = this.createAccount(account.id, verification, account.addedAt)
    snapshot.accounts = upsertAccount(snapshot.accounts, updated)
    if (updated.status !== 'ready') {
      if (snapshot.activeAccountId === account.id) snapshot.activeAccountId = null
      if (snapshot.defaultAccountId === account.id) snapshot.defaultAccountId = null
      await this.persist(snapshot)
      throw verification.kind === 'java-unowned'
        ? authFailure('JAVA_OWNERSHIP_REQUIRED')
        : authFailure('JAVA_PROFILE_UNAVAILABLE')
    }
    snapshot.activeAccountId = account.id
    await this.persist(snapshot)
    this.markSessionAuthenticated(updated)
    return snapshot
  }

  async setDefaultAccount(accountId: string): Promise<AccountSnapshot> {
    this.ensureNotSigningIn()
    const snapshot = await this.store.read()
    const account = findAccount(snapshot, accountId)
    if (account.status !== 'ready') throw authFailure('REAUTH_REQUIRED')
    snapshot.defaultAccountId = account.id
    await this.persist(snapshot)
    return snapshot
  }

  async refreshAccount(accountId?: string): Promise<AccountSnapshot> {
    this.ensureNotSigningIn()
    const snapshot = await this.store.read()
    const id = accountId ?? snapshot.activeAccountId
    if (!id) throw authFailure('NO_ACTIVE_ACCOUNT')
    const account = findAccount(snapshot, id)
    const accessToken = await this.acquireAccessToken(snapshot, account)
    const verification = await this.verifyAccount(snapshot, account, accessToken)
    const updated = this.createAccount(account.id, verification, account.addedAt)
    snapshot.accounts = upsertAccount(snapshot.accounts, updated)
    if (updated.status !== 'ready') {
      if (snapshot.activeAccountId === account.id) snapshot.activeAccountId = null
      if (snapshot.defaultAccountId === account.id) snapshot.defaultAccountId = null
      await this.persist(snapshot)
      throw verification.kind === 'java-unowned'
        ? authFailure('JAVA_OWNERSHIP_REQUIRED')
        : authFailure('JAVA_PROFILE_UNAVAILABLE')
    }
    await this.persist(snapshot)
    if (snapshot.activeAccountId === account.id) this.markSessionAuthenticated(updated)
    return snapshot
  }

  async requireActiveJavaAccount(): Promise<MinecraftAccount> {
    const snapshot = await this.store.read()
    if (!snapshot.activeAccountId) throw authFailure('NO_ACTIVE_ACCOUNT')
    await this.refreshAccount(snapshot.activeAccountId)
    const refreshed = await this.store.read()
    const active = refreshed.accounts.find(account => account.id === refreshed.activeAccountId && account.status === 'ready')
    if (!active) throw authFailure('NO_ACTIVE_ACCOUNT')
    return active
  }

  async requireActiveJavaSession(): Promise<ActiveMinecraftJavaSession> {
    const account = await this.requireActiveJavaAccount()
    if (!this.minecraft.authenticateForJava) throw authFailure('UNKNOWN')

    const snapshot = await this.store.read()
    const accessToken = await this.acquireAccessToken(snapshot, account)
    const session = await this.minecraft.authenticateForJava(accessToken)
    if (session.verification.kind === 'java-unowned') throw authFailure('JAVA_OWNERSHIP_REQUIRED')
    if (session.verification.kind !== 'ready' || session.verification.profile.uuid !== account.uuid
      || account.javaOwned !== true || account.status !== 'ready') {
      throw authFailure('JAVA_PROFILE_UNAVAILABLE')
    }
    if (typeof session.xuid !== 'string' || !/^\d{1,20}$/.test(session.xuid)) {
      throw authFailure('XSTS_XUID_UNAVAILABLE')
    }

    return {
      username: session.verification.profile.username,
      uuid: session.verification.profile.uuid,
      accessToken: session.accessToken,
      xuid: session.xuid,
      clientId: this.microsoft.getClientId?.() ?? '',
    }
  }

  async logoutActiveAccount(): Promise<AccountSnapshot> {
    this.ensureNotSigningIn()
    const snapshot = await this.store.read()
    if (!snapshot.activeAccountId) return snapshot
    const id = snapshot.activeAccountId
    await this.microsoft.removeAccount(id)
    const account = findAccount(snapshot, id)
    account.status = 'signed-out'
    snapshot.activeAccountId = null
    if (snapshot.defaultAccountId === id) snapshot.defaultAccountId = null
    await this.persist(snapshot)
    return snapshot
  }

  async removeAccount(accountId: string): Promise<AccountSnapshot> {
    this.ensureNotSigningIn()
    const snapshot = await this.store.read()
    const account = findAccount(snapshot, accountId)
    await this.microsoft.removeAccount(account.id)
    snapshot.accounts = snapshot.accounts.filter(item => item.id !== account.id)
    if (snapshot.defaultAccountId === account.id) {
      snapshot.defaultAccountId = snapshot.accounts.find(item => item.status === 'ready')?.id ?? null
    }
    if (snapshot.activeAccountId === account.id) {
      snapshot.activeAccountId = snapshot.accounts.find(item =>
        item.id === snapshot.defaultAccountId && item.status === 'ready')?.id ?? null
    }
    await this.persist(snapshot)
    return snapshot
  }

  private createAccount(
    id: string,
    verification: MinecraftVerification,
    addedAt?: string,
  ): MinecraftAccount {
    const base = {
      id,
      addedAt: addedAt ?? new Date().toISOString(),
      refreshedAt: new Date().toISOString(),
    }
    if (verification.kind === 'java-unowned') {
      return {
        ...base, username: null, uuid: null, skinUrl: null, capeUrls: [],
        javaOwned: false, status: 'java-unowned',
      }
    }
    if (verification.kind === 'profile-unavailable') {
      return {
        ...base, username: null, uuid: null, skinUrl: null, capeUrls: [],
        javaOwned: true, status: 'profile-unavailable',
      }
    }
    return {
      ...base,
      ...verification.profile,
      javaOwned: true,
      status: 'ready',
    }
  }

  private createVerificationFailedAccount(id: string, addedAt?: string): MinecraftAccount {
    return {
      id,
      username: null,
      uuid: null,
      skinUrl: null,
      capeUrls: [],
      javaOwned: false,
      status: 'verification-failed',
      addedAt: addedAt ?? new Date().toISOString(),
      refreshedAt: new Date().toISOString(),
    }
  }

  private clearSelectionForUnreadyAccount(snapshot: AccountSnapshot, account: MinecraftAccount): void {
    if (snapshot.activeAccountId === account.id) snapshot.activeAccountId = null
    if (snapshot.defaultAccountId === account.id) snapshot.defaultAccountId = null
  }

  private async persist(snapshot: AccountSnapshot): Promise<void> {
    await this.store.write(snapshot)
    this.stateListener?.(snapshot)
    const currentAccount = snapshot.accounts.find(account =>
      account.id === this.validatedSessionAccountId && account.status === 'ready')
    if (this.validatedSessionAccountId && (snapshot.activeAccountId !== this.validatedSessionAccountId || !currentAccount)) {
      this.invalidateSession()
    }
  }

  private markSessionAuthenticated(account: MinecraftAccount): void {
    this.validatedSessionAccountId = account.id
    this.sessionValidatedUntil = Date.now() + SESSION_VALIDATION_TTL_MS
    this.sessionListener?.({ authenticated: true, account, error: null })
  }

  private invalidateSession(error: string | null = null): AuthSessionState {
    this.validatedSessionAccountId = null
    this.sessionValidatedUntil = 0
    const state: AuthSessionState = { authenticated: false, account: null, error }
    this.sessionListener?.(state)
    return state
  }

  private async getSessionState(): Promise<AuthSessionState> {
    const snapshot = await this.store.read()
    const account = snapshot.accounts.find(item =>
      item.id === snapshot.activeAccountId && item.status === 'ready') ?? null
    return { authenticated: Boolean(account), account, error: null }
  }

  private ensureNotSigningIn(): void {
    if (this.signingIn) throw authFailure('AUTH_IN_PROGRESS')
  }

  private async acquireAccessToken(snapshot: AccountSnapshot, account: MinecraftAccount): Promise<string> {
    try {
      return await this.microsoft.acquireAccessToken(account.id)
    } catch (error) {
      if (error instanceof AuthFailure && error.code === 'REAUTH_REQUIRED') {
        account.status = 'signed-out'
        if (snapshot.activeAccountId === account.id) snapshot.activeAccountId = null
        if (snapshot.defaultAccountId === account.id) snapshot.defaultAccountId = null
        await this.persist(snapshot)
      }
      throw error
    }
  }

  private async verifyAccount(
    snapshot: AccountSnapshot,
    account: MinecraftAccount,
    accessToken: string,
  ): Promise<MinecraftVerification> {
    try {
      return await this.minecraft.verifyMicrosoftAccount(accessToken)
    } catch (error) {
      if (error instanceof AuthFailure && error.code === 'REAUTH_REQUIRED') {
        account.status = 'signed-out'
        if (snapshot.activeAccountId === account.id) snapshot.activeAccountId = null
        if (snapshot.defaultAccountId === account.id) snapshot.defaultAccountId = null
        await this.persist(snapshot)
      }
      throw error
    }
  }
}

function findAccount(snapshot: AccountSnapshot, accountId: string): MinecraftAccount {
  const account = snapshot.accounts.find(item => item.id === accountId)
  if (!account) throw authFailure('ACCOUNT_NOT_FOUND')
  return account
}

function upsertAccount(accounts: MinecraftAccount[], account: MinecraftAccount): MinecraftAccount[] {
  return [...accounts.filter(item => item.id !== account.id), account]
}
