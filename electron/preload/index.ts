import { contextBridge, ipcRenderer } from 'electron'
import type { LauncherSettings } from '../main/services/settings/model'
import type { MinecraftVersion } from '../main/services/minecraft/java/versions'
import type { BedrockAvailability } from '../main/services/minecraft/bedrock/detect'
import type { AccountSnapshot, AuthSessionState, DeviceCodePrompt } from '../main/services/auth/types'
import type {
  AuthIpcResult, DiscordPresenceStatus, DiscordRendererActivity, JavaRuntimeInfo, MinecraftGameEvent,
  MinecraftInstallProgress,
} from '../../src/types/launcher'

async function invokeAuth<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = await ipcRenderer.invoke(channel, ...args) as AuthIpcResult<T>
  if (result.ok) return result.value
  const error = new Error(result.error.message)
  error.name = 'AuthFailure'
  throw error
}

const launcherApi = {
  settings: {
    read: (): Promise<LauncherSettings> => ipcRenderer.invoke('settings:read'),
    write: (settings: LauncherSettings): Promise<LauncherSettings> => ipcRenderer.invoke('settings:write', settings),
    chooseWallpaper: (): Promise<string | null> => ipcRenderer.invoke('settings:choose-wallpaper'),
  },
  window: {
    minimize: (): void => { void ipcRenderer.invoke('window:minimize') },
    toggleMaximize: (): void => { void ipcRenderer.invoke('window:toggle-maximize') },
    close: (): void => { void ipcRenderer.invoke('window:close') },
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:is-maximized'),
    onMaximizedChange: (callback: (isMaximized: boolean) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, isMaximized: boolean) => callback(isMaximized)
      ipcRenderer.on('window:maximize-state', listener)
      return () => ipcRenderer.removeListener('window:maximize-state', listener)
    },
  },
  minecraft: {
    versions: (): Promise<MinecraftVersion[]> => ipcRenderer.invoke('minecraft:versions'),
    installed: (): Promise<string[]> => ipcRenderer.invoke('minecraft:installed'),
    install: (versionId: string): Promise<void> => ipcRenderer.invoke('minecraft:install', versionId),
    cancelInstall: (): Promise<boolean> => ipcRenderer.invoke('minecraft:cancel-install'),
    detectJava: (versionId: string): Promise<JavaRuntimeInfo> => ipcRenderer.invoke('minecraft:detect-java', versionId),
    launch: (versionId?: string): Promise<void> => ipcRenderer.invoke('minecraft:launch', versionId),
    onInstallProgress: (callback: (progress: MinecraftInstallProgress) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: MinecraftInstallProgress) => callback(progress)
      ipcRenderer.on('minecraft:install-progress', listener)
      return () => ipcRenderer.removeListener('minecraft:install-progress', listener)
    },
    onGameEvent: (callback: (event: MinecraftGameEvent) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, gameEvent: MinecraftGameEvent) => callback(gameEvent)
      ipcRenderer.on('minecraft:game-event', listener)
      return () => ipcRenderer.removeListener('minecraft:game-event', listener)
    },
  },
  bedrock: {
    detect: (refresh = false): Promise<BedrockAvailability> => ipcRenderer.invoke('bedrock:detect', refresh),
  },
  discord: {
    setActivity: (activity: DiscordRendererActivity): void => { void ipcRenderer.invoke('discord:set-activity', activity) },
    getStatus: (): Promise<DiscordPresenceStatus> => ipcRenderer.invoke('discord:get-status'),
    onStatusChanged: (callback: (status: DiscordPresenceStatus) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, status: DiscordPresenceStatus) => callback(status)
      ipcRenderer.on('discord:status-changed', listener)
      return () => ipcRenderer.removeListener('discord:status-changed', listener)
    },
  },
  accounts: {
    restoreSession: (): Promise<AuthSessionState> => invokeAuth('accounts:restore-session'),
    list: (): Promise<AccountSnapshot> => invokeAuth('accounts:list'),
    signIn: (): Promise<AccountSnapshot> => invokeAuth('accounts:sign-in'),
    cancelSignIn: (): Promise<boolean> => invokeAuth('accounts:cancel-sign-in'),
    switchAccount: (accountId: string): Promise<AccountSnapshot> => invokeAuth('accounts:switch', accountId),
    setDefaultAccount: (accountId: string): Promise<AccountSnapshot> => invokeAuth('accounts:set-default', accountId),
    refresh: (accountId?: string): Promise<AccountSnapshot> => invokeAuth('accounts:refresh', accountId),
    logout: (): Promise<AccountSnapshot> => invokeAuth('accounts:logout'),
    remove: (accountId: string): Promise<AccountSnapshot> => invokeAuth('accounts:remove', accountId),
    copyCode: (code: string): Promise<void> => invokeAuth('accounts:copy-code', code),
    onDeviceCode: (callback: (prompt: DeviceCodePrompt) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, prompt: DeviceCodePrompt) => callback(prompt)
      ipcRenderer.on('accounts:device-code', listener)
      return () => ipcRenderer.removeListener('accounts:device-code', listener)
    },
    onStateChanged: (callback: (snapshot: AccountSnapshot) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, snapshot: AccountSnapshot) => callback(snapshot)
      ipcRenderer.on('accounts:state-changed', listener)
      return () => ipcRenderer.removeListener('accounts:state-changed', listener)
    },
    onSessionChanged: (callback: (state: AuthSessionState) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: AuthSessionState) => callback(state)
      ipcRenderer.on('accounts:session-changed', listener)
      return () => ipcRenderer.removeListener('accounts:session-changed', listener)
    },
  },
}

contextBridge.exposeInMainWorld('arkan', launcherApi)
