export interface LauncherSettings {
  theme: 'dark' | 'light' | 'system'
  language: string
  ramMb: number
  gameDirectory: string
  javaExecutable: string
  jvmArguments: string
  resolution: { width: number; height: number }
  fullscreen: boolean
  closeToTray: boolean
  launchOnStartup: boolean
  clientActive: boolean
  clientLoader: 'Fabric' | 'Forge' | 'NeoForge' | 'Quilt'
}

export const defaultSettings = (gameDirectory: string): LauncherSettings => ({
  theme: 'dark',
  language: 'en',
  ramMb: 4096,
  gameDirectory,
  javaExecutable: '',
  jvmArguments: '',
  resolution: { width: 1280, height: 720 },
  fullscreen: false,
  closeToTray: false,
  launchOnStartup: false,
  clientActive: false,
  clientLoader: 'Fabric',
})

export function validateSettings(input: unknown): LauncherSettings {
  if (!input || typeof input !== 'object') throw new Error('Settings must be an object.')
  const value = input as Record<string, unknown>
  const resolution = value.resolution as Record<string, unknown> | undefined
  if (!['dark', 'light', 'system'].includes(String(value.theme))) throw new Error('Invalid theme.')
  if (typeof value.language !== 'string' || value.language.length < 2 || value.language.length > 10) {
    throw new Error('Invalid language.')
  }
  if (typeof value.ramMb !== 'number' || !Number.isInteger(value.ramMb) || value.ramMb < 1024 || value.ramMb > 65536) {
    throw new Error('RAM allocation must be between 1024 and 65536 MB.')
  }
  for (const key of ['gameDirectory', 'javaExecutable', 'jvmArguments'] as const) {
    if (typeof value[key] !== 'string' || value[key].length > 4096) throw new Error(`Invalid ${key}.`)
  }
  if (!resolution || !Number.isInteger(resolution.width) || !Number.isInteger(resolution.height)
    || Number(resolution.width) < 640 || Number(resolution.width) > 7680
    || Number(resolution.height) < 480 || Number(resolution.height) > 4320) {
    throw new Error('Resolution must be between 640x480 and 7680x4320.')
  }
  for (const key of ['fullscreen', 'closeToTray', 'launchOnStartup', 'clientActive'] as const) {
    if (typeof value[key] !== 'boolean') throw new Error(`Invalid ${key}.`)
  }
  if (!['Fabric', 'Forge', 'NeoForge', 'Quilt'].includes(String(value.clientLoader))) {
    throw new Error('Invalid Arkan Client loader.')
  }

  return {
    theme: value.theme as LauncherSettings['theme'],
    language: value.language as string,
    ramMb: value.ramMb as number,
    gameDirectory: value.gameDirectory as string,
    javaExecutable: value.javaExecutable as string,
    jvmArguments: value.jvmArguments as string,
    resolution: { width: resolution.width as number, height: resolution.height as number },
    fullscreen: value.fullscreen as boolean,
    closeToTray: value.closeToTray as boolean,
    launchOnStartup: value.launchOnStartup as boolean,
    clientActive: value.clientActive as boolean,
    clientLoader: value.clientLoader as LauncherSettings['clientLoader'],
  }
}
