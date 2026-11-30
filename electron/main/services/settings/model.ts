import { isMinecraftVersionId } from '../minecraft/java/versionId'

export interface LauncherSettings {
  theme: 'dark' | 'light' | 'system'
  language: string
  appearance: AppearanceSettings
  layout: LauncherLayoutSettings
  discord: DiscordSettings
  gameEdition: 'java' | 'bedrock'
  selectedVersion: string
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

export type AccentColor = 'red' | 'purple' | 'blue' | 'green' | 'orange' | 'custom'
export type AppearancePreset = 'minimal' | 'gaming' | 'premium'
export type WallpaperPreset = 'arkan' | 'none' | 'ember' | 'dusk' | 'forest' | 'custom'

export interface LauncherLayoutSettings {
  sidebarWidth: number
  profileRailWidth: number
  sidebarVisible: boolean
  profileRailVisible: boolean
  sidebarCompact: boolean
  profileRailCompact: boolean
}

export interface DiscordSettings {
  richPresenceEnabled: boolean
  applicationId: string
}

export interface AppearanceSettings {
  accentColor: AccentColor
  customAccent: string
  preset: AppearancePreset
  wallpaper: WallpaperPreset
  wallpaperPath: string
  uiScale: 100 | 110 | 125 | 150
  effectsEnabled: boolean
  animationsEnabled: boolean
  reduceMotion: boolean
}

export const defaultSettings = (gameDirectory: string): LauncherSettings => ({
  theme: 'dark',
  language: 'pt-BR',
  appearance: {
    accentColor: 'green',
    customAccent: '#729d4b',
    preset: 'minimal',
    wallpaper: 'none',
    wallpaperPath: '',
    uiScale: 100,
    effectsEnabled: false,
    animationsEnabled: false,
    reduceMotion: false,
  },
  layout: {
    sidebarWidth: 218,
    profileRailWidth: 220,
    sidebarVisible: true,
    profileRailVisible: true,
    sidebarCompact: false,
    profileRailCompact: false,
  },
  discord: {
    richPresenceEnabled: false,
    applicationId: '',
  },
  gameEdition: 'java',
  selectedVersion: 'latest',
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
  const appearance = value.appearance as Record<string, unknown> | undefined
  const layout = value.layout as Record<string, unknown> | undefined
  const discord = value.discord as Record<string, unknown> | undefined
  if (!['dark', 'light', 'system'].includes(String(value.theme))) throw new Error('Invalid theme.')
  if (typeof value.language !== 'string' || value.language.length < 2 || value.language.length > 10) {
    throw new Error('Invalid language.')
  }
  if (!appearance || typeof appearance !== 'object') throw new Error('Invalid appearance settings.')
  if (!['red', 'purple', 'blue', 'green', 'orange', 'custom'].includes(String(appearance.accentColor))) {
    throw new Error('Invalid accent color.')
  }
  if (typeof appearance.customAccent !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(appearance.customAccent)) {
    throw new Error('Invalid custom accent color.')
  }
  if (!['minimal', 'gaming', 'premium'].includes(String(appearance.preset))) {
    throw new Error('Invalid appearance preset.')
  }
  if (!['arkan', 'none', 'ember', 'dusk', 'forest', 'custom'].includes(String(appearance.wallpaper))) {
    throw new Error('Invalid wallpaper preset.')
  }
  if (typeof appearance.wallpaperPath !== 'string' || appearance.wallpaperPath.length > 4096
    || (appearance.wallpaperPath !== '' && !isFileUrl(appearance.wallpaperPath))) {
    throw new Error('Invalid custom wallpaper.')
  }
  if (typeof appearance.uiScale !== 'number' || ![100, 110, 125, 150].includes(appearance.uiScale)) {
    throw new Error('Invalid interface scale.')
  }
  for (const key of ['effectsEnabled', 'animationsEnabled', 'reduceMotion'] as const) {
    if (typeof appearance[key] !== 'boolean') throw new Error(`Invalid appearance ${key}.`)
  }
  if (!layout || typeof layout !== 'object') throw new Error('Invalid launcher layout.')
  if (!Number.isInteger(layout.sidebarWidth) || Number(layout.sidebarWidth) < 170 || Number(layout.sidebarWidth) > 360
    || !Number.isInteger(layout.profileRailWidth) || Number(layout.profileRailWidth) < 170 || Number(layout.profileRailWidth) > 320) {
    throw new Error('Launcher sidebar widths are out of range.')
  }
  for (const key of ['sidebarVisible', 'profileRailVisible', 'sidebarCompact', 'profileRailCompact'] as const) {
    if (typeof layout[key] !== 'boolean') throw new Error(`Invalid launcher layout ${key}.`)
  }
  if (!discord || typeof discord !== 'object') throw new Error('Invalid Discord settings.')
  if (typeof discord.richPresenceEnabled !== 'boolean') throw new Error('Invalid Discord presence setting.')
  if (typeof discord.applicationId !== 'string'
    || (discord.applicationId !== '' && !/^\d{17,20}$/.test(discord.applicationId))) {
    throw new Error('Invalid Discord Application ID.')
  }
  if (!['java', 'bedrock'].includes(String(value.gameEdition))) throw new Error('Invalid game edition.')
  if (typeof value.selectedVersion !== 'string'
    || (value.selectedVersion !== 'latest' && !isMinecraftVersionId(value.selectedVersion))) {
    throw new Error('Invalid selected Minecraft version.')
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
    appearance: {
      accentColor: appearance.accentColor as AppearanceSettings['accentColor'],
      customAccent: appearance.customAccent as string,
      preset: appearance.preset as AppearancePreset,
      wallpaper: appearance.wallpaper as WallpaperPreset,
      wallpaperPath: appearance.wallpaperPath as string,
      uiScale: appearance.uiScale as AppearanceSettings['uiScale'],
      effectsEnabled: appearance.effectsEnabled as boolean,
      animationsEnabled: appearance.animationsEnabled as boolean,
      reduceMotion: appearance.reduceMotion as boolean,
    },
    layout: {
      sidebarWidth: layout.sidebarWidth as number,
      profileRailWidth: layout.profileRailWidth as number,
      sidebarVisible: layout.sidebarVisible as boolean,
      profileRailVisible: layout.profileRailVisible as boolean,
      sidebarCompact: layout.sidebarCompact as boolean,
      profileRailCompact: layout.profileRailCompact as boolean,
    },
    discord: {
      richPresenceEnabled: discord.richPresenceEnabled as boolean,
      applicationId: discord.applicationId as string,
    },
    gameEdition: value.gameEdition as LauncherSettings['gameEdition'],
    selectedVersion: value.selectedVersion as string,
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

function isFileUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'file:'
  } catch {
    return false
  }
}
