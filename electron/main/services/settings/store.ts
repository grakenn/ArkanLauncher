import { app } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { defaultSettings, validateSettings, type LauncherSettings } from './model'

export type { LauncherSettings } from './model'

const settingsPath = () => join(app.getPath('userData'), 'settings.json')

export async function readSettings(): Promise<LauncherSettings> {
  try {
    const stored = JSON.parse(await readFile(settingsPath(), 'utf8')) as unknown
    return validateSettings({ ...defaultSettings(join(app.getPath('userData'), 'minecraft')), ...(stored as object) })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaultSettings(join(app.getPath('userData'), 'minecraft'))
    throw new Error(`Could not read launcher settings: ${(error as Error).message}`)
  }
}

export async function writeSettings(input: unknown): Promise<LauncherSettings> {
  const settings = validateSettings(input)
  const file = settingsPath()
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  await writeFile(temporary, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
  await rename(temporary, file)
  return settings
}
