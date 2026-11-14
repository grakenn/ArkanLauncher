import { contextBridge, ipcRenderer } from 'electron'
import type { LauncherSettings } from '../main/services/settings/model'
import type { MinecraftVersion } from '../main/services/minecraft/java/versions'
import type { BedrockAvailability } from '../main/services/minecraft/bedrock/detect'
import type { AccountSnapshot, AuthSessionState, DeviceCodePrompt } from '../main/services/auth/types'
import type { AuthIpcResult } from '../../src/types/launcher'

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
  },
  minecraft: {
    versions: (): Promise<MinecraftVersion[]> => ipcRenderer.invoke('minecraft:versions'),
    launch: (): Promise<void> => ipcRenderer.invoke('minecraft:launch'),
  },
  bedrock: {
    detect: (): Promise<BedrockAvailability> => ipcRenderer.invoke('bedrock:detect'),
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
