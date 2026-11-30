export type AccountStatus = 'ready' | 'java-unowned' | 'profile-unavailable' | 'verification-failed' | 'signed-out'

export interface MinecraftAccount {
  id: string
  username: string | null
  uuid: string | null
  skinUrl: string | null
  capeUrls: string[]
  javaOwned: boolean
  status: AccountStatus
  addedAt: string
  refreshedAt: string
}

export interface AccountSnapshot {
  accounts: MinecraftAccount[]
  activeAccountId: string | null
  defaultAccountId: string | null
}

export interface AuthSessionState {
  authenticated: boolean
  account: MinecraftAccount | null
  error: string | null
}

export type AuthIpcResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: AuthFailureCode; message: string } }

export interface DeviceCodePrompt {
  verificationUri: string
  userCode: string
  expiresAt: number
}

export type AuthFailureCode =
  | 'CONFIGURATION_REQUIRED'
  | 'SECURE_STORAGE_UNAVAILABLE'
  | 'SECURE_STORAGE_CORRUPTED'
  | 'ACCOUNT_DATA_CORRUPTED'
  | 'AUTH_CANCELLED'
  | 'AUTH_EXPIRED'
  | 'AUTH_IN_PROGRESS'
  | 'MICROSOFT_AUTH_FAILED'
  | 'REAUTH_REQUIRED'
  | 'XBOX_ACCOUNT_UNAVAILABLE'
  | 'XBOX_REGION_UNAVAILABLE'
  | 'XBOX_AGE_VERIFICATION_REQUIRED'
  | 'XBOX_CHILD_ACCOUNT'
  | 'XSTS_REJECTED'
  | 'XSTS_XUID_UNAVAILABLE'
  | 'MINECRAFT_API_FORBIDDEN'
  | 'JAVA_OWNERSHIP_REQUIRED'
  | 'JAVA_PROFILE_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'RATE_LIMITED'
  | 'NO_ACTIVE_ACCOUNT'
  | 'ACCOUNT_NOT_FOUND'
  | 'INVALID_REQUEST'
  | 'UNKNOWN'

export class AuthFailure extends Error {
  constructor(readonly code: AuthFailureCode, message: string) {
    super(message)
    this.name = 'AuthFailure'
  }
}

export const AUTH_MESSAGES: Record<AuthFailureCode, string> = {
  CONFIGURATION_REQUIRED: 'O login Microsoft ainda não foi configurado. Defina o Client ID no arquivo .env e reinicie o aplicativo.',
  SECURE_STORAGE_UNAVAILABLE: 'O armazenamento seguro do sistema não está disponível. Verifique a configuração de segurança do sistema e tente novamente.',
  SECURE_STORAGE_CORRUPTED: 'Não foi possível ler o cache de autenticação protegido. Remova os dados de autenticação e entre novamente.',
  ACCOUNT_DATA_CORRUPTED: 'Os dados locais das contas estão inválidos. Remova os dados de conta corrompidos antes de continuar.',
  AUTH_CANCELLED: 'Autenticação Microsoft cancelada.',
  AUTH_EXPIRED: 'O código de autenticação expirou. Inicie o login novamente.',
  AUTH_IN_PROGRESS: 'Já existe uma autenticação em andamento.',
  MICROSOFT_AUTH_FAILED: 'A Microsoft não concluiu a autenticação. Verifique os dados no navegador oficial e tente novamente.',
  REAUTH_REQUIRED: 'A sessão Microsoft expirou. Entre novamente para continuar.',
  XBOX_ACCOUNT_UNAVAILABLE: 'Esta conta Microsoft não possui uma conta Xbox disponível. Conclua a configuração da conta Xbox e tente novamente.',
  XBOX_REGION_UNAVAILABLE: 'O Xbox Live não está disponível na região desta conta Microsoft.',
  XBOX_AGE_VERIFICATION_REQUIRED: 'O Xbox exige uma verificação de idade para liberar o acesso a esta conta.',
  XBOX_CHILD_ACCOUNT: 'Esta conta infantil precisa de autorização de um responsável nas configurações da família Microsoft.',
  XSTS_REJECTED: 'O Xbox não autorizou esta conta. Verifique as restrições de idade, região ou estado da conta Xbox.',
  XSTS_XUID_UNAVAILABLE: 'O Xbox XSTS não forneceu um XUID válido. A autenticação do Xbox não foi concluída; tente entrar novamente e, se persistir, verifique a resposta do serviço Xbox.',
  MINECRAFT_API_FORBIDDEN: 'O aplicativo Microsoft não tem autorização para acessar os serviços do Minecraft. Verifique o registro e a aprovação do Client ID.',
  JAVA_OWNERSHIP_REQUIRED: 'Esta conta Microsoft não possui uma licença válida do Minecraft Java Edition.',
  JAVA_PROFILE_UNAVAILABLE: 'A conta autenticou, mas não possui um perfil do Minecraft Java disponível.',
  NETWORK_ERROR: 'Não foi possível conectar aos serviços de autenticação. Verifique a conexão e tente novamente.',
  RATE_LIMITED: 'O serviço recebeu muitas solicitações. Aguarde um momento antes de tentar novamente.',
  NO_ACTIVE_ACCOUNT: 'Selecione uma conta Microsoft com licença do Minecraft Java antes de continuar.',
  ACCOUNT_NOT_FOUND: 'Esta conta não está mais disponível. Atualize a lista de contas e tente novamente.',
  INVALID_REQUEST: 'A solicitação de conta é inválida.',
  UNKNOWN: 'Ocorreu um erro inesperado na autenticação. Tente novamente.',
}

export function authFailure(code: AuthFailureCode): AuthFailure {
  return new AuthFailure(code, AUTH_MESSAGES[code])
}
