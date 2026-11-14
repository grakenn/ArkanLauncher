import { app, safeStorage } from 'electron'
import { FileAccountStore } from './accountStore'
import { AccountManager } from './accountManager'
import { MinecraftAuthService } from './minecraftAuth'
import { MicrosoftAuthService } from './microsoft'
import { EncryptedTokenStorage } from './tokenStorage'
import { XboxAuthService } from './xboxAuth'

export function createAccountManager(): AccountManager {
  const clientId = __ARKAN_MS_CLIENT_ID__ || process.env.ARKAN_MICROSOFT_CLIENT_ID || ''
  const tokenStorage = new EncryptedTokenStorage(safeStorage, app.getPath('userData'))
  const microsoft = new MicrosoftAuthService(clientId, tokenStorage)
  const minecraft = new MinecraftAuthService(new XboxAuthService())
  const store = new FileAccountStore(app.getPath('userData'))
  return new AccountManager(store, microsoft, minecraft)
}
