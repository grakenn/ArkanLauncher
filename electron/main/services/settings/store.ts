import { app } from 'electron'
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultSettings, validateSettings, type LauncherSettings } from './model'

export type { LauncherSettings } from './model'

const settingsPath = () => join(app.getPath('userData'), 'settings.json')

export async function readSettings(): Promise<LauncherSettings> {
  try {
    const stored = JSON.parse(await readFile(settingsPath(), 'utf8')) as unknown
    const defaults = defaultSettings(join(app.getPath('userData'), 'minecraft'))
    const value = stored && typeof stored === 'object' ? stored as Record<string, unknown> : {}
    const appearance = value.appearance && typeof value.appearance === 'object'
      ? value.appearance as Record<string, unknown>
      : {}
    const layout = value.layout && typeof value.layout === 'object'
      ? value.layout as Record<string, unknown>
      : {}
    const discord = value.discord && typeof value.discord === 'object'
      ? value.discord as Record<string, unknown>
      : {}
    let settings = validateSettings({
      ...defaults,
      ...value,
      appearance: { ...defaults.appearance, ...appearance },
      layout: { ...defaults.layout, ...layout },
      discord: { ...defaults.discord, ...discord },
    })
    if (settings.appearance.wallpaper === 'custom' && !await isAvailableWallpaper(settings.appearance.wallpaperPath)) {
      console.warn('[Arkan appearance] custom wallpaper unavailable; using solid background')
      settings = {
        ...settings,
        appearance: { ...settings.appearance, wallpaper: 'none', wallpaperPath: '' },
      }
    }
    return settings
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaultSettings(join(app.getPath('userData'), 'minecraft'))
    throw new Error(`Could not read launcher settings: ${(error as Error).message}`)
  }
}

export async function writeSettings(input: unknown): Promise<LauncherSettings> {
  const settings = validateSettings(input)
  if (settings.appearance.wallpaper === 'custom' && !await isAvailableWallpaper(settings.appearance.wallpaperPath)) {
    throw new Error('A imagem selecionada não está mais disponível. Escolha outra imagem.')
  }
  const file = settingsPath()
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  await writeFile(temporary, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
  await rename(temporary, file)
  return settings
}

async function isAvailableWallpaper(url: string): Promise<boolean> {
  try {
    const file = fileURLToPath(url)
    if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extname(file).toLowerCase())) return false
    const info = await stat(file)
    return info.isFile() && info.size <= 20 * 1024 * 1024
  } catch {
    return false
  }
}
