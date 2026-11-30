import { PublicClientApplication, type DeviceCodeRequest, type ICachePlugin } from '@azure/msal-node'
import { EncryptedTokenStorage } from './tokenStorage'
import { AuthFailure, authFailure, type DeviceCodePrompt } from './types'

const XBOX_SCOPES = ['XboxLive.signin', 'offline_access']
const MICROSOFT_DEVICE_LINK = 'https://www.microsoft.com/link'

export interface MicrosoftIdentity {
  accountId: string
  accessToken: string
}

export interface MicrosoftAuthProvider {
  signIn(onDeviceCode: (prompt: DeviceCodePrompt) => void): Promise<MicrosoftIdentity>
  cancelSignIn(): boolean
  acquireAccessToken(accountId: string): Promise<string>
  removeAccount(accountId: string): Promise<void>
  getClientId?(): string
}

export class MicrosoftAuthService implements MicrosoftAuthProvider {
  private client: PublicClientApplication | null = null
  private activeRequest: DeviceCodeRequest | null = null
  private operation: Promise<void> = Promise.resolve()

  constructor(
    private readonly clientId: string,
    private readonly tokenStorage: EncryptedTokenStorage,
  ) {}

  async signIn(onDeviceCode: (prompt: DeviceCodePrompt) => void): Promise<MicrosoftIdentity> {
    return this.exclusive(async () => {
      this.requireClientId()
      await this.tokenStorage.read()
      const request: DeviceCodeRequest = {
        scopes: XBOX_SCOPES,
        cancel: false,
        deviceCodeCallback: response => {
          validateVerificationUri(response.verificationUri)
          if (!/^[A-Z0-9-]{4,16}$/.test(response.userCode)
            || !Number.isFinite(response.expiresIn) || response.expiresIn <= 0) {
            throw authFailure('MICROSOFT_AUTH_FAILED')
          }
          onDeviceCode({
            verificationUri: MICROSOFT_DEVICE_LINK,
            userCode: response.userCode,
            expiresAt: Date.now() + response.expiresIn * 1000,
          })
        },
      }

      this.activeRequest = request
      try {
        const result = await this.getClient().acquireTokenByDeviceCode(request)
        const accountId = result?.account?.homeAccountId
        if (!result?.accessToken || !accountId) throw authFailure('MICROSOFT_AUTH_FAILED')
        return { accountId, accessToken: result.accessToken }
      } catch (error) {
        throw mapMicrosoftError(error)
      } finally {
        this.activeRequest = null
      }
    })
  }

  cancelSignIn(): boolean {
    if (!this.activeRequest) return false
    this.activeRequest.cancel = true
    return true
  }

  async acquireAccessToken(accountId: string): Promise<string> {
    return this.exclusive(async () => {
      this.requireClientId()
      await this.tokenStorage.read()
      const client = this.getClient()
      const account = await client.getTokenCache().getAccountByHomeId(accountId)
      if (!account) throw authFailure('REAUTH_REQUIRED')
      try {
        const result = await client.acquireTokenSilent({ account, scopes: XBOX_SCOPES })
        if (!result?.accessToken) throw authFailure('REAUTH_REQUIRED')
        return result.accessToken
      } catch (error) {
        throw mapMicrosoftError(error)
      }
    })
  }

  async removeAccount(accountId: string): Promise<void> {
    await this.exclusive(async () => {
      this.requireClientId()
      await this.tokenStorage.read()
      const cache = this.getClient().getTokenCache()
      const account = await cache.getAccountByHomeId(accountId)
      if (account) await cache.removeAccount(account)
    })
  }

  getClientId(): string {
    return this.clientId
  }

  private getClient(): PublicClientApplication {
    if (this.client) return this.client
    const cachePlugin: ICachePlugin = {
      beforeCacheAccess: async context => {
        const serialized = await this.tokenStorage.read()
        if (serialized) context.tokenCache.deserialize(serialized)
      },
      afterCacheAccess: async context => {
        if (context.cacheHasChanged) await this.tokenStorage.write(context.tokenCache.serialize())
      },
    }
    this.client = new PublicClientApplication({
      auth: {
        clientId: this.clientId,
        authority: 'https://login.microsoftonline.com/consumers',
      },
      cache: { cachePlugin },
    })
    return this.client
  }

  private requireClientId(): void {
    if (!this.clientId || !/^[0-9a-f-]{36}$/i.test(this.clientId)) {
      throw authFailure('CONFIGURATION_REQUIRED')
    }
  }

  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.operation
    let release!: () => void
    this.operation = new Promise<void>(resolve => { release = resolve })
    await previous
    try {
      return await operation()
    } finally {
      release()
    }
  }
}

function validateVerificationUri(value: string): string {
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    const isMicrosoft = host === 'aka.ms' || host === 'microsoft.com'
      || host.endsWith('.microsoft.com') || host === 'microsoftonline.com'
      || host.endsWith('.microsoftonline.com')
    if (url.protocol === 'https:' && isMicrosoft) return url.toString()
  } catch {
    // Validate the identity provider's URL before sending it to the renderer.
  }
  throw authFailure('MICROSOFT_AUTH_FAILED')
}

export function mapMicrosoftError(error: unknown): AuthFailure {
  if (error instanceof AuthFailure) return error
  const value = error && typeof error === 'object'
    ? error as { errorCode?: unknown }
    : {}
  const errorCode = typeof value.errorCode === 'string' ? value.errorCode.toLowerCase() : ''
  if (errorCode.includes('device_code_polling_cancelled') || errorCode.includes('authorization_declined')) {
    return authFailure('AUTH_CANCELLED')
  }
  if (errorCode.includes('device_code_expired') || errorCode.includes('user_timeout_reached')) {
    return authFailure('AUTH_EXPIRED')
  }
  if (errorCode === 'no_tokens_found' || errorCode === 'interaction_required' || errorCode === 'invalid_grant') {
    return authFailure('REAUTH_REQUIRED')
  }
  if (errorCode.includes('network') || errorCode.includes('timeout')) return authFailure('NETWORK_ERROR')
  return authFailure('MICROSOFT_AUTH_FAILED')
}
