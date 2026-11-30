import { AuthFailure, authFailure } from './types'
import type { XboxAuthService } from './xboxAuth'

const MINECRAFT_AUTH_URL = 'https://api.minecraftservices.com/authentication/login_with_xbox'
const ENTITLEMENTS_URL = 'https://api.minecraftservices.com/entitlements/mcstore'
const PROFILE_URL = 'https://api.minecraftservices.com/minecraft/profile'
const TEXTURE_HOST = 'textures.minecraft.net'

interface MinecraftLoginResponse {
  access_token?: unknown
}

interface EntitlementResponse {
  items?: Array<{ name?: unknown }>
}

export interface MinecraftProfile {
  username: string
  uuid: string
  skinUrl: string | null
  capeUrls: string[]
}

export type MinecraftVerification =
  | { kind: 'java-unowned' }
  | { kind: 'profile-unavailable' }
  | { kind: 'ready'; profile: MinecraftProfile }

export interface MinecraftJavaSession {
  verification: MinecraftVerification
  accessToken: string
  xuid: string
}

export class MinecraftAuthService {
  constructor(
    private readonly xboxAuth: XboxAuthService,
    private readonly request: typeof fetch = fetch,
  ) {}

  async verifyMicrosoftAccount(microsoftAccessToken: string): Promise<MinecraftVerification> {
    return (await this.authenticateForJava(microsoftAccessToken)).verification
  }

  async authenticateForJava(microsoftAccessToken: string): Promise<MinecraftJavaSession> {
    const xbox = await this.xboxAuth.authenticate(microsoftAccessToken)
    const login = await this.post<MinecraftLoginResponse>(MINECRAFT_AUTH_URL, {
      identityToken: `XBL3.0 x=${xbox.userHash};${xbox.xstsToken}`,
    })
    const minecraftAccessToken = typeof login.access_token === 'string' ? login.access_token : ''
    if (!minecraftAccessToken) throw authFailure('MICROSOFT_AUTH_FAILED')

    const entitlements = await this.get<EntitlementResponse>(ENTITLEMENTS_URL, minecraftAccessToken)
    if (!hasJavaEntitlement(entitlements)) {
      return { verification: { kind: 'java-unowned' }, accessToken: minecraftAccessToken, xuid: xbox.xuid }
    }

    try {
      const profile = await this.get<unknown>(PROFILE_URL, minecraftAccessToken)
      return {
        verification: { kind: 'ready', profile: parseMinecraftProfile(profile) },
        accessToken: minecraftAccessToken,
        xuid: xbox.xuid,
      }
    } catch (error) {
      if (error instanceof AuthFailure && error.code === 'JAVA_PROFILE_UNAVAILABLE') {
        return { verification: { kind: 'profile-unavailable' }, accessToken: minecraftAccessToken, xuid: xbox.xuid }
      }
      throw error
    }
  }

  private async post<T>(url: string, body: unknown): Promise<T> {
    return this.fetchJson<T>(url, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, 'minecraft-login')
  }

  private async get<T>(url: string, token: string): Promise<T> {
    return this.fetchJson<T>(url, {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    }, url === PROFILE_URL ? 'profile' : 'minecraft-api')
  }

  private async fetchJson<T>(
    url: string,
    init: RequestInit,
    stage: 'minecraft-login' | 'minecraft-api' | 'profile',
  ): Promise<T> {
    let response: Response
    try {
      response = await this.request(url, { ...init, signal: AbortSignal.timeout(15000) })
    } catch {
      throw authFailure('NETWORK_ERROR')
    }

    const payload = await response.json().catch(() => null) as T | null
    if (response.status === 429) throw authFailure('RATE_LIMITED')
    if (response.status === 403 && stage !== 'profile') throw authFailure('MINECRAFT_API_FORBIDDEN')
    if (stage === 'profile' && response.status === 404) throw authFailure('JAVA_PROFILE_UNAVAILABLE')
    if (response.status === 401) throw authFailure('REAUTH_REQUIRED')
    if (!response.ok || payload === null) {
      if (stage === 'profile') throw authFailure('JAVA_PROFILE_UNAVAILABLE')
      throw authFailure('MICROSOFT_AUTH_FAILED')
    }
    return payload
  }
}

export function hasJavaEntitlement(response: unknown): boolean {
  if (!response || typeof response !== 'object') return false
  const items = (response as EntitlementResponse).items
  return Array.isArray(items) && items.some(item =>
    item && (item.name === 'game_minecraft' || item.name === 'product_minecraft'))
}

export function parseMinecraftProfile(input: unknown): MinecraftProfile {
  if (!input || typeof input !== 'object') throw authFailure('JAVA_PROFILE_UNAVAILABLE')
  const value = input as Record<string, unknown>
  const username = value.name
  const id = value.id
  if (typeof username !== 'string' || !/^[A-Za-z0-9_]{1,16}$/.test(username)
    || typeof id !== 'string') {
    throw authFailure('JAVA_PROFILE_UNAVAILABLE')
  }

  const uuidHex = id.replace(/-/g, '').toLowerCase()
  if (!/^[0-9a-f]{32}$/.test(uuidHex)) throw authFailure('JAVA_PROFILE_UNAVAILABLE')
  const uuid = `${uuidHex.slice(0, 8)}-${uuidHex.slice(8, 12)}-${uuidHex.slice(12, 16)}-${uuidHex.slice(16, 20)}-${uuidHex.slice(20)}`
  const skins = Array.isArray(value.skins) ? value.skins : []
  const capes = Array.isArray(value.capes) ? value.capes : []
  const skinUrl = skins
    .filter(isRecord)
    .find(skin => skin.state === 'ACTIVE' && isTrustedTextureUrl(skin.url))
  const capeUrls = capes
    .filter(isRecord)
    .filter(cape => cape.state === 'ACTIVE' && isTrustedTextureUrl(cape.url))
    .map(cape => cape.url as string)

  return {
    username,
    uuid,
    skinUrl: skinUrl?.url as string | undefined ?? null,
    capeUrls,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function isTrustedTextureUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === TEXTURE_HOST
  } catch {
    return false
  }
}
