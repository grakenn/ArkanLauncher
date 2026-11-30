import { delimiter, join } from 'node:path'
import { release as osRelease } from 'node:os'
import { authFailure } from '../../auth/types'
import type { LauncherSettings } from '../../settings/model'
import type { ActiveMinecraftJavaSession } from '../../auth/accountManager'
import type { PreparedMinecraftVersion } from './installer'

type VersionArgument = string | { rules?: unknown[]; value?: string | string[] }

export function buildMinecraftLaunchArguments(
  prepared: PreparedMinecraftVersion,
  session: ActiveMinecraftJavaSession,
  settings: LauncherSettings,
  launcherVersion = '0.3.0',
): { mainClass: string; args: string[] } {
  const { metadata } = prepared
  if (typeof session.xuid !== 'string' || !/^\d{1,20}$/.test(session.xuid)) {
    throw authFailure('XSTS_XUID_UNAVAILABLE')
  }
  const classpath = [...prepared.libraries, join(prepared.directory, `${prepared.id}.jar`)].join(delimiter)
  const values: Record<string, string> = {
    auth_player_name: session.username,
    version_name: metadata.id,
    game_directory: settings.gameDirectory,
    assets_root: prepared.assetsDirectory,
    assets_index_name: prepared.assetIndex,
    auth_uuid: session.uuid.replace(/-/g, ''),
    auth_access_token: session.accessToken,
    auth_session: session.accessToken,
    auth_xuid: session.xuid,
    clientid: session.clientId,
    user_type: 'msa',
    user_properties: '{}',
    version_type: typeof metadata.type === 'string' ? metadata.type : 'release',
    natives_directory: prepared.nativesDirectory,
    library_directory: join(settings.gameDirectory, 'libraries'),
    classpath,
    classpath_separator: delimiter,
    launcher_name: 'ArkanLauncher',
    launcher_version: launcherVersion,
    resolution_width: String(settings.resolution.width),
    resolution_height: String(settings.resolution.height),
    quickPlayMultiplayer: '',
    quickPlayPath: '',
    quickPlayRealms: '',
    quickPlaySingleplayer: '',
  }
  const logging = metadata.logging
  if (isRecord(logging) && isRecord(logging.client) && isRecord(logging.client.file)
    && typeof logging.client.file.id === 'string') {
    values.path = join(settings.gameDirectory, 'assets', 'log_configs', logging.client.file.id)
  }
  const features = {
    is_demo_user: false,
    has_custom_resolution: true,
    has_quick_plays_support: false,
    is_quick_play: false,
  }

  const versionArguments = isRecord(metadata.arguments) ? metadata.arguments : {}
  const jvmArguments = Array.isArray(versionArguments.jvm)
    ? selectArguments(versionArguments.jvm, features)
    : []
  const gameArguments = Array.isArray(versionArguments.game)
    ? selectArguments(versionArguments.game, features)
    : splitLegacyArguments(metadata.minecraftArguments)

  const args = jvmArguments
    .filter(argument => !/^-Xm[sx]\d+[kKmMgG]?$/.test(argument))
    .map(argument => substitute(argument, values))
  if (isRecord(logging) && isRecord(logging.client) && typeof logging.client.argument === 'string') {
    args.push(substitute(logging.client.argument, values))
  }
  const minimumMemory = Math.min(1024, settings.ramMb)
  args.push(`-Xms${minimumMemory}m`, `-Xmx${settings.ramMb}m`)
  args.push(...splitUserJvmArguments(settings.jvmArguments).map(argument => substitute(argument, values)))
  if (!jvmArguments.some(argument => argument.includes('${classpath}'))) args.push('-cp', classpath)

  const mainClass = typeof metadata.mainClass === 'string' ? metadata.mainClass : ''
  if (!/^[A-Za-z_$][A-Za-z0-9_$.]*$/.test(mainClass)) throw new Error('Minecraft metadata contains an invalid main class.')
  args.push(mainClass, ...gameArguments.map(argument => substitute(argument, values)))
  return { mainClass, args }
}

function selectArguments(input: unknown, features: Record<string, boolean>): string[] {
  if (!Array.isArray(input)) throw new Error('Minecraft launch argument metadata is incomplete.')
  const result: string[] = []
  for (const item of input as VersionArgument[]) {
    if (typeof item === 'string') {
      result.push(item)
      continue
    }
    if (!item || typeof item !== 'object' || item.value === undefined
      || (item.rules !== undefined && !Array.isArray(item.rules))) {
      throw new Error('Minecraft launch argument metadata is invalid.')
    }
    if (item.rules && !rulesAllow(item.rules, features)) continue
    const values = Array.isArray(item.value) ? item.value : [item.value]
    if (!values.every(value => typeof value === 'string')) throw new Error('Minecraft launch argument value is invalid.')
    result.push(...values)
  }
  return result
}

function rulesAllow(rules: unknown[], features: Record<string, boolean>): boolean {
  if (!rules.length) return true
  let allowed = false
  for (const item of rules) {
    if (!item || typeof item !== 'object') continue
    const rule = item as { action?: unknown; os?: { name?: unknown; arch?: unknown; version?: unknown }; features?: unknown }
    if (rule.action !== 'allow' && rule.action !== 'disallow') continue
    if (rule.os?.name && rule.os.name !== minecraftOsName()) continue
    if (rule.os?.arch && !matchesArchitecture(String(rule.os.arch))) continue
    if (rule.os?.version) {
      try {
        if (!new RegExp(String(rule.os.version)).test(osRelease())) continue
      } catch {
        continue
      }
    }
    if (rule.features && typeof rule.features === 'object'
      && !Object.entries(rule.features as Record<string, unknown>)
        .every(([key, value]) => features[key] === value)) continue
    allowed = rule.action === 'allow'
  }
  return allowed
}

function splitLegacyArguments(input: unknown): string[] {
  if (typeof input !== 'string' || input.length > 32_768) {
    throw new Error('Minecraft launch arguments are missing or invalid.')
  }
  return input.trim().split(/\s+/).filter(Boolean)
}

function splitUserJvmArguments(input: string): string[] {
  if (input.length > 4096) throw new Error('Additional JVM arguments exceed the allowed length.')
  return input.trim() ? input.trim().split(/\s+/) : []
}

function substitute(argument: string, values: Record<string, string>): string {
  const result = argument.replace(/\$\{([^}]+)\}/g, (_match, key: string) => {
    if (!(key in values)) throw new Error(`Unsupported Minecraft launch argument: \${${key}}.`)
    if ((key === 'auth_xuid' || key === 'clientid') && !values[key]) {
      throw new Error(`A sessão autenticada não forneceu ${key}; não é possível iniciar esta versão.`)
    }
    return values[key]
  })
  if (/\$\{[^}]+\}/.test(result)) throw new Error('Minecraft launch arguments contain unresolved placeholders.')
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function minecraftOsName(): string {
  if (process.platform === 'win32') return 'windows'
  if (process.platform === 'darwin') return 'osx'
  return 'linux'
}

function matchesArchitecture(ruleArch: string): boolean {
  const arch = process.arch === 'x64' ? 'x86_64' : process.arch === 'ia32' ? 'x86' : process.arch
  return arch === ruleArch
}

