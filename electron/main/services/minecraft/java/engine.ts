import { spawn as spawnProcess, type ChildProcess } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type {
  JavaRuntimeInfo, LauncherSettings, MinecraftGameEvent, MinecraftInstallProgress, MinecraftVersion,
} from '../../../../../src/types/launcher'
import type { AccountManager } from '../../auth/accountManager'
import { installMinecraftVersion, isMinecraftVersionInstalled, type PreparedMinecraftVersion } from './installer'
import { buildMinecraftLaunchArguments } from './launchArguments'
import { detectJavaRuntime } from './runtime'
import { installManagedJavaRuntime } from './runtimeInstaller'
import { discoverMinecraftVersions } from './versions'
import { isMinecraftVersionId } from './versionId'

interface MinecraftJavaEngineDependencies {
  discoverVersions?: typeof discoverMinecraftVersions
  installVersion?: typeof installMinecraftVersion
  isInstalled?: typeof isMinecraftVersionInstalled
  detectRuntime?: typeof detectJavaRuntime
  installRuntime?: typeof installManagedJavaRuntime
  spawn?: typeof spawnProcess
  launcherRuntimeDirectory?: string
}

export class MinecraftJavaEngine {
  private readonly discoverVersions: typeof discoverMinecraftVersions
  private readonly installVersion: typeof installMinecraftVersion
  private readonly isInstalled: typeof isMinecraftVersionInstalled
  private readonly detectRuntime: typeof detectJavaRuntime
  private readonly installRuntime: typeof installManagedJavaRuntime
  private readonly spawn: typeof spawnProcess
  private readonly launcherRuntimeDirectory: string
  private installController: AbortController | null = null
  private child: ChildProcess | null = null
  private launching = false
  private readonly listeners = new Set<(event: MinecraftGameEvent) => void>()

  constructor(dependencies: MinecraftJavaEngineDependencies = {}) {
    this.discoverVersions = dependencies.discoverVersions ?? discoverMinecraftVersions
    this.installVersion = dependencies.installVersion ?? installMinecraftVersion
    this.isInstalled = dependencies.isInstalled ?? isMinecraftVersionInstalled
    this.detectRuntime = dependencies.detectRuntime ?? detectJavaRuntime
    this.installRuntime = dependencies.installRuntime ?? installManagedJavaRuntime
    this.spawn = dependencies.spawn ?? spawnProcess
    this.launcherRuntimeDirectory = dependencies.launcherRuntimeDirectory
      ?? join(process.resourcesPath ?? process.cwd(), 'runtime')
  }

  versions(): Promise<MinecraftVersion[]> {
    return this.discoverVersions()
  }

  async installedVersions(gameDirectory: string): Promise<string[]> {
    let entries
    try {
      entries = await readdir(join(resolve(gameDirectory), 'versions'), { withFileTypes: true })
    } catch (error) {
      if (error && typeof error === 'object' && (error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    const candidates = entries.filter(entry => entry.isDirectory() && isMinecraftVersionId(entry.name))
    const statuses = await Promise.all(candidates.map(async entry => ({
      id: entry.name,
      installed: await this.isInstalled(gameDirectory, entry.name),
    })))
    return statuses.filter(status => status.installed).map(status => status.id).sort()
  }

  async install(
    versionId: string,
    gameDirectory: string,
    onProgress: (progress: MinecraftInstallProgress) => void,
  ): Promise<PreparedMinecraftVersion> {
    return this.runInstallOperation(versionId, onProgress, signal => this.installVersion(versionId, gameDirectory, {
      signal,
      onProgress,
    }))
  }

  cancelInstallation(): boolean {
    if (!this.installController) return false
    this.installController.abort()
    return true
  }

  async detectJava(versionId: string, settings: LauncherSettings): Promise<JavaRuntimeInfo> {
    const version = await this.getVersion(versionId)
    const requiredMajor = getRequiredJavaMajor(versionId, version)
    return this.detectRuntime(
      requiredMajor,
      settings.javaExecutable,
      settings.gameDirectory,
      this.launcherRuntimeDirectory,
    )
  }

  async launch(
    accounts: AccountManager,
    settings: LauncherSettings,
    onProgress: (progress: MinecraftInstallProgress) => void,
    requestedVersion?: string,
  ): Promise<void> {
    if (this.launching || this.child) throw new Error('Minecraft já está em execução ou iniciando.')
    if (settings.gameEdition !== 'java') throw new Error('Selecione Minecraft Java antes de iniciar o jogo.')
    this.launching = true
    let versionId = requestedVersion ?? settings.selectedVersion
    try {
      const session = await accounts.requireActiveJavaSession()
      if (versionId === 'latest') {
        const manifest = await this.discoverVersions()
        versionId = manifest.find(item => item.type === 'release')?.id ?? ''
      }
      if (!isMinecraftVersionId(versionId)) {
        throw new Error('Não foi possível resolver a versão selecionada do Minecraft.')
      }

      const prepared = await this.install(versionId, settings.gameDirectory, onProgress)
      const runtime = await this.ensureJavaRuntime(versionId, prepared.metadata, settings, onProgress)
      const { args } = buildMinecraftLaunchArguments(prepared, session, settings)
      await this.startProcess(runtime, prepared, args, settings.gameDirectory, session.accessToken)
    } catch (error) {
      if (!this.child) {
        this.publish({
          status: isAbortError(error) ? 'stopped' : 'error',
          versionId,
          message: isAbortError(error) ? 'Inicialização cancelada.' : errorMessage(error),
        })
      }
      throw error
    } finally {
      this.launching = false
    }
  }

  private async ensureJavaRuntime(
    versionId: string,
    metadata: PreparedMinecraftVersion['metadata'],
    settings: LauncherSettings,
    onProgress: (progress: MinecraftInstallProgress) => void,
  ): Promise<JavaRuntimeInfo> {
    const requiredMajor = getRequiredJavaMajor(versionId, metadata)
    try {
      return await this.detectRuntime(
        requiredMajor,
        settings.javaExecutable,
        settings.gameDirectory,
        this.launcherRuntimeDirectory,
      )
    } catch (error) {
      if (settings.javaExecutable.trim()) throw error
      await this.runInstallOperation(versionId, onProgress, async signal => {
        await this.installRuntime(requiredMajor, join(resolve(settings.gameDirectory), 'runtime'), versionId, {
          signal,
          onProgress,
        })
      })
      return this.detectRuntime(requiredMajor, '', settings.gameDirectory, this.launcherRuntimeDirectory)
    }
  }

  private async runInstallOperation<T>(
    versionId: string,
    onProgress: (progress: MinecraftInstallProgress) => void,
    operation: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (this.installController) throw new Error('Uma instalação já está em andamento.')
    const controller = new AbortController()
    this.installController = controller
    this.publish({ status: 'installing', versionId })
    try {
      return await operation(controller.signal)
    } catch (error) {
      this.publish({
        status: controller.signal.aborted ? 'stopped' : 'error',
        versionId,
        message: controller.signal.aborted ? 'Instalação cancelada.' : errorMessage(error),
      })
      throw error
    } finally {
      if (this.installController === controller) this.installController = null
    }
  }

  onGameEvent(listener: (event: MinecraftGameEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private async getVersion(versionId: string): Promise<MinecraftVersion> {
    if (!isMinecraftVersionId(versionId)) throw new Error('Invalid Minecraft version identifier.')
    const version = (await this.discoverVersions()).find(item => item.id === versionId)
    if (!version) throw new Error(`Minecraft version ${versionId} is not listed in the official manifest.`)
    return version
  }

  private async startProcess(
    runtime: JavaRuntimeInfo,
    prepared: PreparedMinecraftVersion,
    args: string[],
    gameDirectory: string,
    accessToken: string,
  ): Promise<void> {
    this.publish({
      status: 'starting',
      versionId: prepared.id,
      javaExecutable: runtime.executable,
    })
    const child = this.spawn(runtime.executable, args, {
      cwd: resolve(gameDirectory),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.child = child

    child.stdout?.on('data', chunk => this.publishLog(prepared.id, chunk, accessToken))
    child.stderr?.on('data', chunk => this.publishLog(prepared.id, chunk, accessToken))
    child.once('close', (code, signal) => {
      if (this.child === child) this.child = null
      this.publish({
        status: code === 0 ? 'stopped' : 'error',
        versionId: prepared.id,
        exitCode: code,
        message: signal
          ? `O processo Java foi encerrado (${signal}).`
          : code && code !== 0 ? `O Minecraft encerrou com código ${code}.` : undefined,
      })
    })

    await new Promise<void>((resolvePromise, rejectPromise) => {
      let started = false
      child.once('spawn', () => {
        started = true
        this.publish({
          status: 'running',
          versionId: prepared.id,
          javaExecutable: runtime.executable,
        })
        resolvePromise()
      })
      child.once('error', error => {
        if (this.child === child) this.child = null
        this.publish({ status: 'error', versionId: prepared.id, message: error.message })
        if (!started) rejectPromise(new Error(`Não foi possível iniciar o processo Java: ${error.message}`))
      })
      child.once('close', (code, signal) => {
        if (!started) {
          if (this.child === child) this.child = null
          rejectPromise(new Error(`O processo Java terminou antes de iniciar${signal ? ` (${signal})` : ` (código ${code})`}.`))
        }
      })
    })
  }

  private publishLog(versionId: string, chunk: unknown, accessToken: string): void {
    const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
    if (!text) return
    this.publish({ status: 'running', versionId, log: text.replaceAll(accessToken, '[redacted]').slice(0, 8192) })
  }

  private publish(event: MinecraftGameEvent): void {
    for (const listener of this.listeners) listener(event)
  }
}

function getRequiredJavaMajor(versionId: string, metadata: { id: string; javaVersion?: unknown }): number {
  const javaVersion = metadata.javaVersion
  if (javaVersion && typeof javaVersion === 'object') {
    const major = (javaVersion as { majorVersion?: unknown }).majorVersion
    if (Number.isInteger(major) && Number(major) >= 8 && Number(major) <= 100) return Number(major)
  }
  const match = versionId.match(/^1\.(\d+)(?:\.|$)/)
  if (!match) return 8
  const minor = Number(match[1])
  if (minor >= 18) return 17
  if (minor === 17) return 16
  return 8
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Erro inesperado no mecanismo Java.'
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}
