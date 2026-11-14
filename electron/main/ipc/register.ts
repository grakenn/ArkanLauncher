import { BrowserWindow, clipboard, ipcMain, shell } from 'electron'
import { readSettings, writeSettings } from '../services/settings/store'
import { detectBedrock } from '../services/minecraft/bedrock/detect'
import { discoverMinecraftVersions } from '../services/minecraft/java/versions'
import { launchMinecraft } from '../services/minecraft/java/launcher'
import { AccountManager } from '../services/auth/accountManager'
import { validateArgumentCount, validateOptionalAccountId, validateVerificationCode } from './authValidators'
import {
  AuthFailure, authFailure, type AccountSnapshot, type AuthIpcResult, type AuthSessionState,
} from '../services/auth/types'

export function registerIpcHandlers(accounts: AccountManager): void {
  accounts.onStateChanged(snapshot => publishAccountState(snapshot))
  accounts.onSessionChanged(state => publishSessionState(state))

  ipcMain.handle('settings:read', () => requireAuthenticated(accounts, () => readSettings()))
  ipcMain.handle('settings:write', (_event, input: unknown) =>
    requireAuthenticated(accounts, () => writeSettings(input)))
  ipcMain.handle('minecraft:versions', () =>
    requireAuthenticated(accounts, () => discoverMinecraftVersions()))
  ipcMain.handle('minecraft:launch', () =>
    requireAuthenticated(accounts, () => launchMinecraft(accounts)))
  ipcMain.handle('bedrock:detect', () =>
    requireAuthenticated(accounts, () => detectBedrock()))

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
