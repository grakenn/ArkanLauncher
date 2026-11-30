import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { platform as getPlatform } from 'node:os'

const execFileAsync = promisify(execFile)
const CACHE_TTL_MS = 30_000
const POWERSHELL_QUERY = "$ErrorActionPreference = 'Stop'; $package = Get-AppxPackage -Name 'Microsoft.MinecraftUWP' -ErrorAction Stop; if ($null -ne $package) { [Console]::Out.Write('installed') } else { [Console]::Out.Write('not-installed') }"

export interface BedrockAvailability {
  supported: boolean
  installed: boolean
  message: string
}

interface BedrockDetectionDependencies {
  platform?: string
  runPowerShell?: (executable: string, args: string[]) => Promise<{ stdout: string | Buffer }>
}

let cachedResult: { result: BedrockAvailability; expiresAt: number } | null = null
let detectionInFlight: Promise<BedrockAvailability> | null = null

export async function detectBedrock(
  refresh = false,
  dependencies: BedrockDetectionDependencies = {},
): Promise<BedrockAvailability> {
  if ((dependencies.platform ?? getPlatform()) !== 'win32') {
    return { supported: false, installed: false, message: 'A integração oficial de Bedrock só está disponível no Windows.' }
  }
  if (refresh) cachedResult = null
  if (!refresh && cachedResult && Date.now() < cachedResult.expiresAt) return cachedResult.result
  if (detectionInFlight) return detectionInFlight

  const runPowerShell = dependencies.runPowerShell ?? executePowerShell
  const detection = detectWindowsBedrock(runPowerShell)
    .then(result => {
      cachedResult = { result, expiresAt: Date.now() + CACHE_TTL_MS }
      return result
    })
    .finally(() => {
      if (detectionInFlight === detection) detectionInFlight = null
    })
  detectionInFlight = detection
  return detection
}

async function detectWindowsBedrock(
  runPowerShell: NonNullable<BedrockDetectionDependencies['runPowerShell']>,
): Promise<BedrockAvailability> {
  try {
    const { stdout } = await runPowerShell('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command', POWERSHELL_QUERY,
    ])
    const result = String(stdout).trim()
    if (result === 'installed') {
      return { supported: true, installed: true, message: 'Uma instalação oficial do Minecraft para Windows foi detectada.' }
    }
    if (result === 'not-installed') {
      return { supported: true, installed: false, message: 'O Minecraft para Windows não foi detectado para este usuário.' }
    }
    throw new Error('PowerShell returned an unexpected Bedrock detection response.')
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown PowerShell error.'
    throw new Error(`Could not check the official Bedrock installation: ${detail}`)
  }
}

async function executePowerShell(executable: string, args: string[]): Promise<{ stdout: string | Buffer }> {
  const { stdout } = await execFileAsync(executable, args, {
    windowsHide: true,
    timeout: 5000,
    encoding: 'utf8',
  })
  return { stdout }
}
