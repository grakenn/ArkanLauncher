export interface LauncherSettings {
  theme: 'dark' | 'light' | 'system'
  language: string
  appearance: AppearanceSettings
  layout: LauncherLayoutSettings
  discord: DiscordSettings
  gameEdition: 'java' | 'bedrock'
  selectedVersion: string
  ramMb: number
  gameDirectory: string
  javaExecutable: string
  jvmArguments: string
  resolution: { width: number; height: number }
  fullscreen: boolean
  closeToTray: boolean
  launchOnStartup: boolean
  clientActive: boolean
  clientLoader: 'Fabric' | 'Forge' | 'NeoForge' | 'Quilt'
}

export interface AppearanceSettings {
  accentColor: 'red' | 'purple' | 'blue' | 'green' | 'orange' | 'custom'
  customAccent: string
  preset: 'minimal' | 'gaming' | 'premium'
  wallpaper: 'arkan' | 'none' | 'ember' | 'dusk' | 'forest' | 'custom'
  wallpaperPath: string
  uiScale: 100 | 110 | 125 | 150
  effectsEnabled: boolean
  animationsEnabled: boolean
  reduceMotion: boolean
}

export interface LauncherLayoutSettings {
  sidebarWidth: number
  profileRailWidth: number
  sidebarVisible: boolean
  profileRailVisible: boolean
  sidebarCompact: boolean
  profileRailCompact: boolean
}

export interface DiscordSettings {
  richPresenceEnabled: boolean
  applicationId: string
}

export type DiscordActivity =
  | { kind: 'launcher' }
  | { kind: 'selecting-version'; version: string }
  | { kind: 'arkan-client' }
  | { kind: 'playing-java'; version: string }

export type DiscordRendererActivity = Exclude<DiscordActivity, { kind: 'playing-java'; version: string }>

export type DiscordPresenceStatus = 'disabled' | 'missing-id' | 'connecting' | 'waiting' | 'connected'

export interface MinecraftVersion {
  id: string
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha'
  url: string
  releaseTime: string
}

export type MinecraftInstallPhase = 'metadata' | 'client' | 'libraries' | 'assets' | 'runtime' | 'finalizing'

export interface MinecraftInstallProgress {
  versionId: string
  phase: MinecraftInstallPhase
  currentFile: string
  completedFiles: number
  totalFiles: number
  transferredBytes: number
  totalBytes: number
}

export interface JavaRuntimeInfo {
  executable: string
  version: string
  majorVersion: number
  source: 'configured' | 'launcher' | 'system'
}

export interface MinecraftGameEvent {
  status: 'idle' | 'installing' | 'starting' | 'running' | 'stopped' | 'error'
  versionId?: string
  javaExecutable?: string
  exitCode?: number | null
  message?: string
  log?: string
}

export interface BedrockAvailability {
  supported: boolean
  installed: boolean
  message: string
}

export interface MinecraftAccount {
  id: string
  username: string | null
  uuid: string | null
  skinUrl: string | null
  capeUrls: string[]
  javaOwned: boolean
  status: 'ready' | 'java-unowned' | 'profile-unavailable' | 'verification-failed' | 'signed-out'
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

export interface DeviceCodePrompt {
  verificationUri: string
  userCode: string
  expiresAt: number
}

export type AuthFailureCode =
  | 'CONFIGURATION_REQUIRED' | 'SECURE_STORAGE_UNAVAILABLE' | 'SECURE_STORAGE_CORRUPTED'
  | 'ACCOUNT_DATA_CORRUPTED' | 'AUTH_CANCELLED' | 'AUTH_EXPIRED' | 'AUTH_IN_PROGRESS'
  | 'MICROSOFT_AUTH_FAILED' | 'REAUTH_REQUIRED' | 'XBOX_ACCOUNT_UNAVAILABLE' | 'XSTS_REJECTED'
  | 'XSTS_XUID_UNAVAILABLE'
  | 'XBOX_REGION_UNAVAILABLE' | 'XBOX_AGE_VERIFICATION_REQUIRED' | 'XBOX_CHILD_ACCOUNT'
  | 'MINECRAFT_API_FORBIDDEN' | 'JAVA_OWNERSHIP_REQUIRED' | 'JAVA_PROFILE_UNAVAILABLE'
  | 'NETWORK_ERROR' | 'RATE_LIMITED' | 'NO_ACTIVE_ACCOUNT' | 'ACCOUNT_NOT_FOUND'
  | 'INVALID_REQUEST' | 'UNKNOWN'

export type AuthIpcResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: AuthFailureCode; message: string } }

declare global {
  interface Window {
    arkan: {
      settings: {
        read(): Promise<LauncherSettings>
        write(settings: LauncherSettings): Promise<LauncherSettings>
        chooseWallpaper(): Promise<string | null>
      }
      window: {
        minimize(): void
        toggleMaximize(): void
        close(): void
        isMaximized(): Promise<boolean>
        onMaximizedChange(callback: (isMaximized: boolean) => void): () => void
      }
      minecraft: {
        versions(): Promise<MinecraftVersion[]>
        installed(): Promise<string[]>
        install(versionId: string): Promise<void>
        cancelInstall(): Promise<boolean>
        detectJava(versionId: string): Promise<JavaRuntimeInfo>
        launch(versionId?: string): Promise<void>
        onInstallProgress(callback: (progress: MinecraftInstallProgress) => void): () => void
        onGameEvent(callback: (event: MinecraftGameEvent) => void): () => void
      }
      bedrock: {
        detect(refresh?: boolean): Promise<BedrockAvailability>
      }
      discord: {
        setActivity(activity: DiscordRendererActivity): void
        getStatus(): Promise<DiscordPresenceStatus>
        onStatusChanged(callback: (status: DiscordPresenceStatus) => void): () => void
      }
      accounts: {
        restoreSession(): Promise<AuthSessionState>
        list(): Promise<AccountSnapshot>
        signIn(): Promise<AccountSnapshot>
        cancelSignIn(): Promise<boolean>
        switchAccount(accountId: string): Promise<AccountSnapshot>
        setDefaultAccount(accountId: string): Promise<AccountSnapshot>
        refresh(accountId?: string): Promise<AccountSnapshot>
        logout(): Promise<AccountSnapshot>
        remove(accountId: string): Promise<AccountSnapshot>
        copyCode(code: string): Promise<void>
        onDeviceCode(callback: (prompt: DeviceCodePrompt) => void): () => void
        onStateChanged(callback: (snapshot: AccountSnapshot) => void): () => void
        onSessionChanged(callback: (state: AuthSessionState) => void): () => void
      }
    }
  }
}
