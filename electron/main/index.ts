import { app, BrowserWindow } from 'electron'
import { createMainWindow } from './window'
import { registerIpcHandlers } from './ipc/register'
import { createAccountManager } from './services/auth/create'
import { DiscordPresenceService } from './services/discord/presence'
import { MinecraftJavaEngine } from './services/minecraft/java/engine'

let discordPresence: DiscordPresenceService | null = null

app.whenReady().then(() => {
  const accounts = createAccountManager()
  discordPresence = new DiscordPresenceService()
  registerIpcHandlers(accounts, discordPresence, new MinecraftJavaEngine())
  setInterval(() => { void accounts.monitorSession() }, 60_000)
  createMainWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('before-quit', () => discordPresence?.stop())

app.on('window-all-closed', () => {
  discordPresence?.clearActivity()
  if (process.platform !== 'darwin') app.quit()
})
