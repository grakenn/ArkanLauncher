import { BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readSettings, writeSettings } from '../services/settings/store'
import { detectBedrock } from '../services/minecraft/bedrock/detect'
import { MinecraftJavaEngine } from '../services/minecraft/java/engine'
import { isMinecraftVersionId } from '../services/minecraft/java/versionId'
import { AccountManager } from '../services/auth/accountManager'
import { DiscordPresenceService } from '../services/discord/presence'
import type { MinecraftGameEvent } from '../../../src/types/launcher'
import type { DiscordPresenceStatus, DiscordRendererActivity } from '../../../src/types/launcher'
import { validateArgumentCount, validateOptionalAccountId, validateVerificationCode } from './authValidators'
import {
  AuthFailure, authFailure, type AccountSnapshot, type AuthIpcResult, type AuthSessionState,
} from '../services/auth/types'

export function registerIpcHandlers(
  accounts: AccountManager,
  discord: DiscordPresenceService,
  minecraft: MinecraftJavaEngine,
): void {
  let installOwnerId: number | null = null
  accounts.onStateChanged(snapshot => publishAccountState(snapshot))
  accounts.onSessionChanged(state => publishSessionState(state))
  discord.onStatusChanged(status => publishDiscordStatus(status))
  minecraft.onGameEvent(event => {
    publishMinecraftGameEvent(event)
    if (event.status === 'running' && event.versionId) {
      discord.setActivity({ kind: 'playing-java', version: event.versionId })
    } else if (event.status === 'stopped' || event.status === 'error') {
      discord.setActivity({ kind: 'launcher' })
    }
  })

  ipcMain.handle('settings:read', async (_event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    const settings = await readSettings()
    discord.configure(settings.discord)
    return settings
  })
  ipcMain.handle('settings:write', async (_event, ...args: unknown[]) => {
    validateArgumentCount(args, 1)
    const settings = await writeSettings(args[0])
    discord.configure(settings.discord)
    return settings
  })
  ipcMain.handle('settings:choose-wallpaper', async (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    const owner = BrowserWindow.fromWebContents(event.sender)
    if (!owner) throw new Error('The wallpaper picker is only available to the launcher window.')
    const result = await dialog.showOpenDialog(owner, {
      title: 'Escolher papel de parede',
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
    })
    if (result.canceled || !result.filePaths[0]) return null
    const filePath = result.filePaths[0]
    if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extname(filePath).toLowerCase())) {
      throw new Error('Selecione uma imagem PNG, JPG, JPEG, WEBP ou GIF.')
    }
    const fileInfo = await stat(filePath)
    if (!fileInfo.isFile()) throw new Error('Selecione um arquivo de imagem.')
    if (fileInfo.size > 20 * 1024 * 1024) throw new Error('Escolha uma imagem de até 20 MB.')
    return pathToFileURL(filePath).toString()
  })
  ipcMain.handle('discord:get-status', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    getSenderWindow(event.sender)
    return discord.getStatus()
  })
  ipcMain.handle('discord:set-activity', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 1)
    getSenderWindow(event.sender)
    discord.setActivity(validateDiscordActivity(args[0]))
  })
  ipcMain.handle('minecraft:versions', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    getSenderWindow(event.sender)
    return minecraft.versions()
  })
  ipcMain.handle('minecraft:installed', async (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    getSenderWindow(event.sender)
    return minecraft.installedVersions((await readSettings()).gameDirectory)
  })
  ipcMain.handle('minecraft:install', async (event, ...args: unknown[]) => {
    validateArgumentCount(args, 1)
    getSenderWindow(event.sender)
    const versionId = validateMinecraftVersionId(args[0])
    const settings = await readSettings()
    if (installOwnerId !== null) throw new Error('Uma instalação já está em andamento.')
    installOwnerId = event.sender.id
    try {
      await minecraft.install(versionId, settings.gameDirectory, progress => {
        if (!event.sender.isDestroyed()) event.sender.send('minecraft:install-progress', progress)
      })
    } finally {
      installOwnerId = null
    }
  })
  ipcMain.handle('minecraft:cancel-install', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    getSenderWindow(event.sender)
    if (installOwnerId !== event.sender.id) return false
    return minecraft.cancelInstallation()
  })
  ipcMain.handle('minecraft:detect-java', async (event, ...args: unknown[]) => {
    validateArgumentCount(args, 1)
    getSenderWindow(event.sender)
    const versionId = validateMinecraftVersionId(args[0])
    return minecraft.detectJava(versionId, await readSettings())
  })
  ipcMain.handle('minecraft:launch', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0, 1)
    getSenderWindow(event.sender)
    const requestedVersion = args.length === 0 ? undefined : validateMinecraftVersionId(args[0])
    return requireAuthenticated(accounts, async () => {
      const settings = await readSettings()
      return minecraft.launch(accounts, settings, progress => {
        if (!event.sender.isDestroyed()) event.sender.send('minecraft:install-progress', progress)
      }, requestedVersion)
    })
  })
  ipcMain.handle('bedrock:detect', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0, 1)
    getSenderWindow(event.sender)
    if (args.length === 1 && typeof args[0] !== 'boolean') throw authFailure('INVALID_REQUEST')
    return detectBedrock(args[0] === true)
  })

  ipcMain.handle('window:minimize', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    getSenderWindow(event.sender).minimize()
  })
  ipcMain.handle('window:toggle-maximize', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    const window = getSenderWindow(event.sender)
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  ipcMain.handle('window:close', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    getSenderWindow(event.sender).close()
  })
  ipcMain.handle('window:is-maximized', (event, ...args: unknown[]) => {
    validateArgumentCount(args, 0)
    return getSenderWindow(event.sender).isMaximized()
  })

  ipcMain.handle('accounts:restore-session', (_event, ...args: unknown[]) =>
    runAuthOperation(() => {
      validateArgumentCount(args, 0)
      return accounts.restoreSession()
    }))
  ipcMain.handle('accounts:list', (_event, ...args: unknown[]) => runAuthOperation(() => {
    validateArgumentCount(args, 0)
    return accounts.getSnapshot()
  }))
  ipcMain.handle('accounts:sign-in', (event, ...args: unknown[]) => runAuthOperation(() => {
    validateArgumentCount(args, 0)
    return accounts.signIn(prompt => {
      if (!event.sender.isDestroyed()) event.sender.send('accounts:device-code', prompt)
      void shell.openExternal(prompt.verificationUri).catch(() => {
        console.warn('[Arkan auth] verification_link_open_failed')
      })
    })
  }))
  ipcMain.handle('accounts:cancel-sign-in', (_event, ...args: unknown[]) => runAuthOperation(async () => {
    validateArgumentCount(args, 0)
    return accounts.cancelSignIn()
  }))
  ipcMain.handle('accounts:switch', (_event, ...args: unknown[]) => runAuthOperation(() => requireAuthenticated(accounts, () => {
    validateArgumentCount(args, 1)
    return accounts.switchAccount(validateAccountId(args[0]))
  })))
  ipcMain.handle('accounts:set-default', (_event, ...args: unknown[]) => runAuthOperation(() => requireAuthenticated(accounts, () => {
    validateArgumentCount(args, 1)
    return accounts.setDefaultAccount(validateAccountId(args[0]))
  })))
  ipcMain.handle('accounts:refresh', (_event, ...args: unknown[]) => runAuthOperation(() => requireAuthenticated(accounts, () => {
    validateArgumentCount(args, 0, 1)
    return accounts.refreshAccount(validateOptionalAccountId(args[0]))
  })))
  ipcMain.handle('accounts:logout', (_event, ...args: unknown[]) => runAuthOperation(() => {
    validateArgumentCount(args, 0)
    return accounts.logoutActiveAccount()
  }))
  ipcMain.handle('accounts:remove', (_event, ...args: unknown[]) => runAuthOperation(() => requireAuthenticated(accounts, () => {
    validateArgumentCount(args, 1)
    return accounts.removeAccount(validateAccountId(args[0]))
  })))
  ipcMain.handle('accounts:copy-code', (_event, ...args: unknown[]) => runAuthOperation(async () => {
    validateArgumentCount(args, 1)
    clipboard.writeText(validateVerificationCode(args[0]))
  }))
}

function getSenderWindow(sender: Electron.WebContents): BrowserWindow {
  const window = BrowserWindow.fromWebContents(sender)
  if (!window) throw new Error('Window controls are only available to the launcher window.')
  return window
}

function validateDiscordActivity(input: unknown): DiscordRendererActivity {
  if (!input || typeof input !== 'object') throw new Error('Invalid Discord activity.')
  const activity = input as Record<string, unknown>
  if (activity.kind === 'launcher' || activity.kind === 'arkan-client') return { kind: activity.kind }
  if (activity.kind === 'selecting-version'
    && typeof activity.version === 'string'
    && isMinecraftVersionId(activity.version)) {
    return { kind: activity.kind, version: activity.version }
  }
  throw new Error('Invalid Discord activity.')
}

async function requireAuthenticated<T>(accounts: AccountManager, operation: () => Promise<T>): Promise<T> {
  try {
    await accounts.ensureAuthenticated()
  } catch (error) {
    if (error instanceof AuthFailure) throw error
    console.error('[Arkan auth] ipc_session_check_failed')
    throw authFailure('UNKNOWN')
  }
  return operation()
}

function validateAccountId(input: unknown): string {
  const accountId = validateOptionalAccountId(input)
  if (!accountId) throw authFailure('INVALID_REQUEST')
  return accountId
}

function validateMinecraftVersionId(input: unknown): string {
  if (!isMinecraftVersionId(input)) {
    throw new Error('Invalid Minecraft version identifier.')
  }
  return input
}

async function runAuthOperation<T>(operation: () => Promise<T>): Promise<AuthIpcResult<T>> {
  try {
    return { ok: true, value: await operation() }
  } catch (error) {
    if (error instanceof AuthFailure) {
      console.warn(`[Arkan auth] ${error.code}`)
      return { ok: false, error: { code: error.code, message: error.message } }
    }
    const diagnostic = error && typeof error === 'object'
      ? error as { name?: unknown; errorCode?: unknown }
      : {}
    const name = typeof diagnostic.name === 'string' ? diagnostic.name.slice(0, 60) : 'Error'
    const code = typeof diagnostic.errorCode === 'string' ? diagnostic.errorCode.slice(0, 60) : 'unclassified'
    console.error(`[Arkan auth] ${name} (${code})`)
    const failure = authFailure('UNKNOWN')
    return { ok: false, error: { code: failure.code, message: failure.message } }
  }
}

function publishAccountState(snapshot: AccountSnapshot): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('accounts:state-changed', snapshot)
  }
}

function publishSessionState(state: AuthSessionState): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('accounts:session-changed', state)
  }
}

function publishDiscordStatus(status: DiscordPresenceStatus): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('discord:status-changed', status)
  }
}

function publishMinecraftGameEvent(event: MinecraftGameEvent): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('minecraft:game-event', event)
  }
}
