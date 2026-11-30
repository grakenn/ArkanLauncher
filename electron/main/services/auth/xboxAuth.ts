import { AuthFailure, authFailure } from './types'

const XBOX_USER_AUTH_URL = 'https://user.auth.xboxlive.com/user/authenticate'
const XBOX_XSTS_URL = 'https://xsts.auth.xboxlive.com/xsts/authorize'
const MINECRAFT_RELYING_PARTY = 'rp://api.minecraftservices.com/'

interface XboxTokenResponse {
  Token?: unknown
  DisplayClaims?: { xui?: Array<{ uhs?: unknown; xid?: unknown }> }
  XErr?: number
}

export interface XboxIdentity {
  userHash: string
  xstsToken: string
  xuid: string
}

export class XboxAuthService {
  constructor(private readonly request: typeof fetch = fetch) {}

  async authenticate(microsoftAccessToken: string): Promise<XboxIdentity> {
    if (!microsoftAccessToken) throw authFailure('MICROSOFT_AUTH_FAILED')
    const user = await this.post<XboxTokenResponse>(XBOX_USER_AUTH_URL, {
      Properties: {
        AuthMethod: 'RPS',
        SiteName: 'user.auth.xboxlive.com',
        RpsTicket: `d=${microsoftAccessToken}`,
      },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT',
    }, 'xbox')

    const userToken = typeof user.Token === 'string' ? user.Token : ''
    if (!userToken) throw authFailure('XBOX_ACCOUNT_UNAVAILABLE')

    const xsts = await this.post<XboxTokenResponse>(XBOX_XSTS_URL, {
      Properties: { SandboxId: 'RETAIL', UserTokens: [userToken] },
      RelyingParty: MINECRAFT_RELYING_PARTY,
      TokenType: 'JWT',
    }, 'xsts')

    const xstsToken = typeof xsts.Token === 'string' ? xsts.Token : ''
    const claims = xsts.DisplayClaims?.xui?.[0]
    const userHash = claims?.uhs
    if (!xstsToken || typeof userHash !== 'string' || !userHash) throw authFailure('XSTS_REJECTED')
    const xuid = claims?.xid
    if (typeof xuid !== 'string' || !/^\d{1,20}$/.test(xuid)) {
      throw authFailure('XSTS_XUID_UNAVAILABLE')
    }
    return { userHash, xstsToken, xuid }
  }

  private async post<T>(url: string, body: unknown, stage: 'xbox' | 'xsts'): Promise<T> {
    let response: Response
    try {
      response = await this.request(url, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      })
    } catch (error) {
      if (error instanceof AuthFailure) throw error
      throw authFailure('NETWORK_ERROR')
    }

    const payload = await response.json().catch(() => ({})) as XboxTokenResponse
    if (!response.ok) {
      if (response.status === 429) throw authFailure('RATE_LIMITED')
      if (stage === 'xbox' && (response.status === 401 || response.status === 403)) {
        throw authFailure('XBOX_ACCOUNT_UNAVAILABLE')
      }
      if (stage === 'xsts') {
        throw mapXstsError(payload.XErr)
      }
      throw authFailure('MICROSOFT_AUTH_FAILED')
    }
    return payload as T
  }
}

function mapXstsError(xErr: number | undefined): AuthFailure {
  switch (xErr) {
    case 2148916233: return authFailure('XBOX_ACCOUNT_UNAVAILABLE')
    case 2148916235: return authFailure('XBOX_REGION_UNAVAILABLE')
    case 2148916236:
    case 2148916237: return authFailure('XBOX_AGE_VERIFICATION_REQUIRED')
    case 2148916238: return authFailure('XBOX_CHILD_ACCOUNT')
    default: return authFailure('XSTS_REJECTED')
  }
}
