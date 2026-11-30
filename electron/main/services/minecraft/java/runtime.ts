import { execFile as execFileCallback } from 'node:child_process'
import { access, constants, readdir } from 'node:fs/promises'
import { delimiter, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const execFile = promisify(execFileCallback)

export type JavaRuntimeSource = 'configured' | 'launcher' | 'system'

export interface JavaRuntimeInfo {
  executable: string
  version: string
  majorVersion: number
  source: JavaRuntimeSource
}

export type JavaVersionRunner = (executable: string) => Promise<string>

export async function detectJavaRuntime(
  requiredMajor: number,
  configuredExecutable: string,
  gameDirectory: string,
  launcherRuntimeDirectory: string,
  runVersion: JavaVersionRunner = readJavaVersion,
): Promise<JavaRuntimeInfo> {
  if (!Number.isInteger(requiredMajor) || requiredMajor < 8 || requiredMajor > 100) {
    throw new Error('Minecraft metadata specified an invalid Java version.')
  }

  if (configuredExecutable.trim()) {
    const configured = configuredExecutable.trim()
    const executable = /[\\/]/.test(configured) || /^[A-Za-z]:/.test(configured) ? resolve(configured) : configured
    const runtime = await testCandidate(executable, requiredMajor, 'configured', runVersion)
    if (!runtime) throw new Error(`O Java configurado não foi encontrado ou não é compatível; esta versão exige Java ${requiredMajor}.`)
    return runtime
  }

  const bundledCandidates = [
    ...await managedCandidates(join(resolve(gameDirectory), 'runtime'), requiredMajor),
    ...await managedCandidates(resolve(launcherRuntimeDirectory), requiredMajor),
  ]
  for (const executable of bundledCandidates) {
    const runtime = await testCandidate(executable, requiredMajor, 'launcher', runVersion)
    if (runtime) return runtime
  }

  const system = await testCandidate(process.platform === 'win32' ? 'java.exe' : 'java', requiredMajor, 'system', runVersion)
  if (system) return system
  throw new Error(`Não foi encontrado um Java compatível. Esta versão do Minecraft exige Java ${requiredMajor}. Configure o executável nas Configurações ou instale um runtime em runtime/${requiredMajor}.`)
}

export async function readJavaVersion(executable: string): Promise<string> {
  const { stdout, stderr } = await execFile(executable, ['-version'], { timeout: 10_000, windowsHide: true })
  return `${stdout}\n${stderr}`
}

export function parseJavaVersion(output: string): { version: string; majorVersion: number } | null {
  const match = output.match(/(?:java|openjdk)\s+version\s+"?(\d+(?:\.\d+)*(?:_[0-9]+)?(?:[-+][A-Za-z0-9._+-]+)?)/i)
    ?? output.match(/(?:java|openjdk)\s+(\d+(?:\.\d+)*(?:_[0-9]+)?(?:[-+][A-Za-z0-9._+-]+)?)/i)
  if (!match) return null
  const version = match[1]
  const first = Number(version.split(/[._+-]/, 1)[0])
  const legacy = version.startsWith('1.')
  const majorVersion = legacy ? Number(version.split('.')[1]) : first
  if (!Number.isInteger(majorVersion) || majorVersion < 1) return null
  return { version, majorVersion }
}

async function testCandidate(
  executable: string,
  requiredMajor: number,
  source: JavaRuntimeSource,
  runVersion: JavaVersionRunner,
): Promise<JavaRuntimeInfo | null> {
  try {
    if (source !== 'system' && /[\\/]/.test(executable)) {
      await access(executable, constants.F_OK)
    }
    const details = parseJavaVersion(await runVersion(executable))
    if (!details || details.majorVersion !== requiredMajor) return null
    return { executable, ...details, source }
  } catch {
    return null
  }
}

async function managedCandidates(root: string, major: number): Promise<string[]> {
  const base = join(root, String(major))
  const javaName = process.platform === 'win32' ? 'java.exe' : 'java'
  const candidates = [
    join(base, 'bin', javaName),
    join(root, `java-${major}`, 'bin', javaName),
  ]
  try {
    const directories = await readdir(root, { withFileTypes: true })
    for (const entry of directories) {
      if (entry.isDirectory() && entry.name.startsWith(`temurin-${major}-`)) {
        candidates.push(join(root, entry.name, 'bin', javaName))
      }
    }
  } catch {
    // Missing managed-runtime directories are normal before a runtime is provisioned.
  }
  return [...new Set(candidates)]
}

export function splitJvmArguments(value: string): string[] {
  if (value.length > 4096) throw new Error('JVM arguments exceed the allowed length.')
  return value.trim() ? value.trim().split(/\s+/) : []
}
