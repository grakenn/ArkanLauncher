import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { platform } from 'node:os'

const execFileAsync = promisify(execFile)

export interface BedrockAvailability {
  supported: boolean
  installed: boolean
  message: string
}

export async function detectBedrock(): Promise<BedrockAvailability> {
  if (platform() !== 'win32') {
    return { supported: false, installed: false, message: 'Official Bedrock launching is only supported on Windows.' }
  }
  try {
    await execFileAsync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "if (Get-AppxPackage -Name Microsoft.MinecraftUWP) { exit 0 } else { exit 1 }",
    ], { windowsHide: true, timeout: 5000 })
    return { supported: true, installed: true, message: 'An official Minecraft for Windows installation was detected.' }
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 1) {
      return { supported: true, installed: false, message: 'Minecraft for Windows was not detected for this user.' }
    }
    throw new Error(`Could not check the official Bedrock installation: ${(error as Error).message}`)
  }
}
