import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConnection, type Socket } from 'node:net'
import type { DiscordActivity, DiscordPresenceStatus, DiscordSettings } from '../../../../src/types/launcher'

const RPC_VERSION = 1
const FRAME_LIMIT = 1024 * 1024
const CONNECT_TIMEOUT_MS = 500
const RECONNECT_DELAY_MS = 15_000

interface RpcFrame {
  cmd?: string
  evt?: string
  data?: { code?: number; message?: string }
}

export function createRpcFrame(opcode: number, payload: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  const frame = Buffer.allocUnsafe(8 + body.length)
  frame.writeUInt32LE(opcode, 0)
  frame.writeUInt32LE(body.length, 4)
  body.copy(frame, 8)
  return frame
}

export function createPresenceActivity(activity: DiscordActivity): Record<string, unknown> {
  switch (activity.kind) {
    case 'launcher':
      return { type: 0, details: 'Usando ArkanLauncher' }
    case 'selecting-version':
      return { type: 0, details: 'Selecionando uma versão', state: `Minecraft Java ${activity.version}` }
    case 'arkan-client':
      return { type: 0, details: 'Configurando o Arkan Client' }
    case 'playing-java':
      return {
        type: 0,
        details: 'Jogando Minecraft Java',
        state: `Versão ${activity.version}`,
        timestamps: { start: Math.floor(Date.now() / 1000) },
      }
  }
}

export class DiscordPresenceService {
  private applicationId = ''
  private enabled = false
  private activity: DiscordActivity = { kind: 'launcher' }
  private socket: Socket | null = null
  private buffer = Buffer.alloc(0)
  private status: DiscordPresenceStatus = 'disabled'
  private reconnectTimer: NodeJS.Timeout | null = null
  private generation = 0
  private connecting = false
  private readonly listeners = new Set<(status: DiscordPresenceStatus) => void>()

  configure(settings: DiscordSettings): void {
    const applicationId = settings.applicationId
    const enabled = settings.richPresenceEnabled
    if (applicationId === this.applicationId && enabled === this.enabled) return

    this.applicationId = applicationId
    this.enabled = enabled
    this.disconnect()
    if (!enabled) {
      this.publishStatus('disabled')
      return
    }
    if (!applicationId) {
      this.publishStatus('missing-id')
      return
    }
    this.connect()
  }

  setActivity(activity: DiscordActivity): void {
    this.activity = activity
    if (this.socket && this.status === 'connected') this.sendActivity(activity)
  }

  getStatus(): DiscordPresenceStatus {
    return this.status
  }

  clearActivity(): void {
    this.activity = { kind: 'launcher' }
    if (this.socket && this.status === 'connected') this.sendActivity(null)
  }

  onStatusChanged(listener: (status: DiscordPresenceStatus) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  stop(): void {
    this.enabled = false
    this.generation += 1
    this.clearReconnectTimer()
    if (this.socket && this.status === 'connected') this.sendActivity(null)
    this.closeSocket()
    this.publishStatus('disabled')
  }

  private connect(): void {
    if (!this.enabled || !this.applicationId || this.socket || this.connecting) return
    this.connecting = true
    const generation = this.generation
    this.publishStatus('connecting')
    void this.connectCandidates(generation)
  }

  private async connectCandidates(generation: number): Promise<void> {
    for (const path of getDiscordIpcPaths()) {
      if (generation !== this.generation || !this.enabled) break
      const socket = await tryConnect(path, candidate => this.onSocketFailure(candidate, generation))
      if (!socket) continue
      if (generation !== this.generation || !this.enabled) {
        socket.destroy()
        break
      }
      if (socket.destroyed) continue

      this.socket = socket
      this.buffer = Buffer.alloc(0)
      socket.setNoDelay(true)
      socket.on('data', data => this.onData(socket, generation, data))
      socket.on('end', () => this.onSocketFailure(socket, generation))
      socket.on('close', () => this.onSocketFailure(socket, generation))
      socket.write(createRpcFrame(0, { v: RPC_VERSION, client_id: this.applicationId }))
      this.connecting = false
      return
    }

    this.connecting = false
    if (generation === this.generation && this.enabled) {
      this.publishStatus('waiting')
      this.scheduleReconnect(generation)
    }
  }

  private onData(socket: Socket, generation: number, data: Buffer): void {
    if (socket !== this.socket || generation !== this.generation) return
    this.buffer = Buffer.concat([this.buffer, data])
    while (this.buffer.length >= 8) {
      const opcode = this.buffer.readUInt32LE(0)
      const length = this.buffer.readUInt32LE(4)
      if (length > FRAME_LIMIT) {
        socket.destroy()
        return
      }
      if (this.buffer.length < 8 + length) return

      const payload = this.buffer.subarray(8, 8 + length)
      this.buffer = this.buffer.subarray(8 + length)
      if (opcode === 3) {
        socket.write(createRpcFrame(4, parseRpcPayload(payload)))
        continue
      }
      if (opcode === 2) {
        socket.destroy()
        return
      }
      if (opcode !== 1) continue

      const message = parseRpcPayload(payload)
      if (message?.evt === 'READY') {
        this.publishStatus('connected')
        this.sendActivity(this.activity)
      } else if (message?.evt === 'ERROR') {
        this.publishStatus('waiting')
        socket.destroy()
        return
      }
    }
  }

  private sendActivity(activity: DiscordActivity | null): void {
    if (!this.socket || this.socket.destroyed) return
    this.socket.write(createRpcFrame(1, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity: activity ? createPresenceActivity(activity) : null },
      nonce: randomUUID(),
    }))
  }

  private onSocketFailure(socket: Socket, generation: number): void {
    if (generation !== this.generation || socket !== this.socket) return
    this.closeSocket()
    if (this.enabled) {
      this.publishStatus('waiting')
      this.scheduleReconnect(generation)
    }
  }

  private scheduleReconnect(generation: number): void {
    this.clearReconnectTimer()
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (generation === this.generation) this.connect()
    }, RECONNECT_DELAY_MS)
    this.reconnectTimer.unref()
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }

  private disconnect(): void {
    this.generation += 1
    this.connecting = false
    this.clearReconnectTimer()
    if (this.socket && this.status === 'connected') this.sendActivity(null)
    this.closeSocket()
  }

  private closeSocket(): void {
    const socket = this.socket
    this.socket = null
    this.buffer = Buffer.alloc(0)
    if (socket && !socket.destroyed) socket.end()
  }

  private publishStatus(status: DiscordPresenceStatus): void {
    if (this.status === status) return
    this.status = status
    for (const listener of this.listeners) listener(status)
  }
}

function getDiscordIpcPaths(): string[] {
  if (process.platform === 'win32') {
    return Array.from({ length: 10 }, (_, index) => `\\\\?\\pipe\\discord-ipc-${index}`)
  }
  const directories = [
    process.env.XDG_RUNTIME_DIR,
    process.env.TMPDIR,
    process.env.TMP,
    process.env.TEMP,
    tmpdir(),
    '/tmp',
  ].filter((value): value is string => Boolean(value))
  return [...new Set(directories)]
    .flatMap(directory => Array.from({ length: 10 }, (_, index) => join(directory, `discord-ipc-${index}`)))
    .filter(path => {
      try { return existsSync(path) && statSync(path).isSocket() }
      catch { return false }
    })
}

function tryConnect(
  path: string,
  onFailure: (socket: Socket) => void,
): Promise<Socket | null> {
  return new Promise(resolve => {
    const socket = createConnection(path)
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        socket.destroy()
        resolve(null)
      }
    }, CONNECT_TIMEOUT_MS)

    socket.once('connect', () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(socket)
    })
    socket.on('error', () => {
      if (settled) {
        onFailure(socket)
        return
      }
      settled = true
      clearTimeout(timer)
      resolve(null)
    })
  })
}

function parseRpcPayload(payload: Buffer): RpcFrame | null {
  try {
    return JSON.parse(payload.toString('utf8')) as RpcFrame
  } catch {
    return null
  }
}
