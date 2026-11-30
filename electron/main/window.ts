import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'

export function createMainWindow(): BrowserWindow {
  const iconBase = app.isPackaged
    ? join(process.resourcesPath, 'icons')
    : join(app.getAppPath(), 'assets', 'icons', 'arkan')
  const icon = join(iconBase, process.platform === 'win32' ? 'arkan64.ico' : 'arkan512.png')
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 700,
    minHeight: 500,
    backgroundColor: '#09090b',
    title: 'ArkanLauncher',
    icon,
    frame: false,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  const publishMaximizeState = () => {
    if (!window.isDestroyed()) window.webContents.send('window:maximize-state', window.isMaximized())
  }
  window.on('maximize', publishMaximizeState)
  window.on('unmaximize', publishMaximizeState)
  window.once('ready-to-show', () => window.show())
  window.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  window.webContents.on('will-navigate', (event, url) => {
    const rendererUrl = process.env.ELECTRON_RENDERER_URL
    const isLocalRenderer = rendererUrl
      ? new URL(url).origin === new URL(rendererUrl).origin
      : url.startsWith('file://')
    if (!isLocalRenderer) event.preventDefault()
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}
