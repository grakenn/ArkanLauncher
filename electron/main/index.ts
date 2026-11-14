import { app, BrowserWindow } from 'electron'
import { createMainWindow } from './window'
import { registerIpcHandlers } from './ipc/register'
import { createAccountManager } from './services/auth/create'

app.whenReady().then(() => {
  const accounts = createAccountManager()
  registerIpcHandlers(accounts)
  setInterval(() => { void accounts.monitorSession() }, 60_000)
  createMainWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
