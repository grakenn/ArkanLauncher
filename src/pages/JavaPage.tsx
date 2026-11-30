import { useEffect, useMemo, useState } from 'react'
import { ArrowDownToLine, Check, ChevronDown, Gamepad2, Play, RefreshCw } from 'lucide-react'
import type {
  JavaRuntimeInfo, LauncherSettings, MinecraftAccount, MinecraftGameEvent, MinecraftInstallProgress,
  MinecraftVersion,
} from '../types/launcher'

interface JavaPageProps {
  account: MinecraftAccount | null
  settings: LauncherSettings
  installedVersions: string[]
  installProgress: MinecraftInstallProgress | null
  gameEvent: MinecraftGameEvent
  gameLogs: string[]
  minecraftError: string
  onSaveSettings: (settings: LauncherSettings) => Promise<void>
  onInstall: (versionId: string) => void
  onCancelInstall: () => void
  onPlay: () => void
}

export function JavaPage({
  account, settings, installedVersions, installProgress, gameEvent, gameLogs, minecraftError,
  onSaveSettings, onInstall, onCancelInstall, onPlay,
}: JavaPageProps) {
  const [versions, setVersions] = useState<MinecraftVersion[]>([])
  const [versionType, setVersionType] = useState<'release' | 'snapshot'>('release')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [javaRuntime, setJavaRuntime] = useState<JavaRuntimeInfo | null>(null)
  const [javaBusy, setJavaBusy] = useState(false)
  const [selectedVersion, setSelectedVersion] = useState<MinecraftVersion | null>(null)

  async function loadVersions() {
    setBusy(true)
    setError('')
    try {
      const result = await window.arkan.minecraft.versions()
      setVersions(result)
      const selected = settings.selectedVersion === 'latest'
        ? result.find(version => version.type === 'release')
        : result.find(version => version.id === settings.selectedVersion)
      setSelectedVersion(selected ?? null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as versões oficiais.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { void loadVersions() }, [])

  const visibleVersions = useMemo(
    () => versions.filter(version => version.type === versionType).slice(0, 40),
    [versionType, versions],
  )
  const selectedIsInstalled = selectedVersion ? installedVersions.includes(selectedVersion.id) : false
  const currentInstall = installProgress?.versionId === selectedVersion?.id ? installProgress : null
  const installing = installProgress !== null

  async function selectVersion(version: MinecraftVersion) {
    setSelectedVersion(version)
    setJavaRuntime(null)
    setError('')
    try {
      await onSaveSettings({ ...settings, selectedVersion: version.id })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a versão selecionada.')
    }
  }

  async function detectJava() {
    if (!selectedVersion) return
    setJavaBusy(true)
    setError('')
    try {
      setJavaRuntime(await window.arkan.minecraft.detectJava(selectedVersion.id))
    } catch (cause) {
      setJavaRuntime(null)
      setError(cause instanceof Error ? cause.message : 'Não foi possível localizar um Java compatível.')
    } finally {
      setJavaBusy(false)
    }
  }

  return <div className="page inner-page">
    <PageIntro eyebrow="BIBLIOTECA / MINECRAFT JAVA" title="Minecraft Java" description="Instale versões oficiais, verifique o Java necessário e inicie o jogo com sua conta licenciada." />
    <section className="panel edition-panel">
      <div className="panel-title-row"><div className="feature-icon purple-icon"><Gamepad2 size={20} /></div><div><h2>Edição Java</h2><p>Arquivos obtidos de manifestos e servidores oficiais</p></div><span className="pill pill-ready">FONTES OFICIAIS</span></div>
      <div className="panel-divider" />
      <div className="java-account-status"><span>CONTA MICROSOFT VERIFICADA</span><strong>{account?.username ?? 'Nenhuma conta conectada'}</strong><span>{account ? `UUID ${account.uuid}` : 'A instalação pode ser preparada sem login; iniciar o jogo exige sessão e licença Java válidas.'}</span></div>

      <div className="java-toolbar">
        <label className="form-field"><span>TIPO DE VERSÃO</span>
          <span className="select-wrap"><select value={versionType} onChange={event => setVersionType(event.target.value as 'release' | 'snapshot')}>
            <option value="release">Release</option><option value="snapshot">Snapshot</option>
          </select><ChevronDown size={14} /></span>
        </label>
        <button className="button button-secondary" onClick={() => void loadVersions()} disabled={busy}>
          {busy ? <span className="spinner" /> : <RefreshCw size={15} />}{busy ? ' CONSULTANDO…' : ' ATUALIZAR MANIFESTO'}
        </button>
      </div>

      {error && <div className="inline-error" role="alert">{error}</div>}
      {minecraftError && <div className="inline-error" role="alert">{minecraftError}</div>}

      {selectedVersion && <div className="selected-java-version">
        <div><span>VERSÃO SELECIONADA</span><strong>{selectedVersion.id}</strong><small>{selectedVersion.type === 'snapshot' ? 'Snapshot de desenvolvimento' : 'Versão estável'}</small></div>
        <button type="button" className="button button-secondary" onClick={() => void detectJava()} disabled={javaBusy}>
          {javaBusy ? <span className="spinner" /> : <RefreshCw size={14} />}{javaBusy ? ' VERIFICANDO JAVA…' : ' VERIFICAR JAVA'}
        </button>
        <button type="button" className="button button-primary" disabled={selectedIsInstalled || installing}
          onClick={() => onInstall(selectedVersion.id)}>
          {selectedIsInstalled ? <Check size={15} /> : <ArrowDownToLine size={15} />}
          {selectedIsInstalled ? ' INSTALADO' : ' INSTALAR VERSÃO'}
        </button>
        <button type="button" className="button button-secondary" disabled={!selectedIsInstalled || !account || gameEvent.status === 'starting' || gameEvent.status === 'running' || installing}
          onClick={onPlay}><Play size={14} /> JOGAR</button>
      </div>}

      {javaRuntime && <div className="java-runtime-result" role="status">
        Java {javaRuntime.version} · versão {javaRuntime.majorVersion} · {
          javaRuntime.source === 'configured' ? 'executável configurado'
            : javaRuntime.source === 'launcher' ? 'runtime do launcher'
              : 'Java do sistema'
        } · {javaRuntime.executable}
      </div>}

      {currentInstall && <InstallProgress progress={currentInstall} onCancel={onCancelInstall} />}
      {gameEvent.status !== 'idle' && <div className={`java-game-status status-${gameEvent.status}`} role="status" aria-live="polite">
        <span>{gameStatusLabel(gameEvent)}</span>
        {gameEvent.message && <span>{gameEvent.message}</span>}
        {gameEvent.exitCode !== undefined && gameEvent.exitCode !== null && <span>Código de saída: {gameEvent.exitCode}</span>}
      </div>}

      {visibleVersions.length > 0 && <div className="version-list" aria-live="polite">
        <div className="list-heading">{versionType === 'release' ? 'VERSÕES RELEASE' : 'VERSÕES SNAPSHOT'} <span>{visibleVersions.length} recentes · selecione para preparar</span></div>
        {visibleVersions.map(version => {
          const installed = installedVersions.includes(version.id)
          const selected = selectedVersion?.id === version.id
          return <div className={`version-row ${selected ? 'selected' : ''}`} key={version.id}>
            <span className="version-bullet" />
            <button type="button" className="version-select-button" onClick={() => void selectVersion(version)} aria-pressed={selected}>
              {version.id}
            </button>
            <span className="version-date">{new Date(version.releaseTime).toLocaleDateString('pt-BR')}</span>
            <span className={`pill ${installed ? 'pill-ready' : ''}`}>{installed ? 'INSTALADO' : version.type.toUpperCase()}</span>
            <button type="button" className="subtle-button" disabled={installed || installing}
              title={installed ? 'Versão instalada' : `Instalar Minecraft ${version.id}`}
              aria-label={installed ? `${version.id} instalada` : `Instalar Minecraft ${version.id}`}
              onClick={() => onInstall(version.id)}>
              {installed ? <Check size={15} /> : <ArrowDownToLine size={15} />}
            </button>
          </div>
        })}
      </div>}
    </section>

    {gameLogs.length > 0 && <section className="panel java-logs">
      <h2>Logs do Minecraft</h2>
      <pre aria-live="polite">{gameLogs.join('')}</pre>
    </section>}

    <div className="info-grid">
      <InfoCard title="Bibliotecas e assets" copy="Downloads oficiais com validação SHA-1, retomada por arquivos já íntegros e cancelamento seguro." badge="IMPLEMENTADO" />
      <InfoCard title="Java Runtime" copy="Detecta executável configurado, runtime colocado na pasta do launcher e Java disponível no sistema." badge="VERIFICAR POR VERSÃO" />
      <InfoCard title="Conta obrigatória para jogar" copy="Antes de iniciar, renova a sessão, confirma entitlement Java e valida UUID e perfil." badge="VALIDAÇÃO NO MAIN" />
    </div>
  </div>
}

function InstallProgress({ progress, onCancel }: { progress: MinecraftInstallProgress; onCancel: () => void }) {
  const total = progress.totalBytes || Math.max(progress.totalFiles, 1)
  const value = progress.totalBytes
    ? Math.min(progress.transferredBytes, progress.totalBytes)
    : progress.completedFiles
  return <div className="install-progress java-install-progress" role="status" aria-live="polite">
    <div className="install-progress-copy">
      <span>{installPhaseLabel(progress.phase)} · {progress.currentFile || progress.versionId}</span>
      <span>{progress.totalBytes > 0
        ? `${formatBytes(progress.transferredBytes)} / ${formatBytes(progress.totalBytes)}`
        : `${progress.completedFiles} de ${progress.totalFiles} arquivos`}</span>
    </div>
    <progress max={total} value={value} />
    <button type="button" className="text-link install-cancel" onClick={onCancel}>CANCELAR</button>
  </div>
}

function installPhaseLabel(phase: MinecraftInstallProgress['phase']): string {
  const labels: Record<MinecraftInstallProgress['phase'], string> = {
    metadata: 'Consultando manifesto oficial',
    client: 'Baixando cliente',
    libraries: 'Baixando bibliotecas',
    assets: 'Baixando assets',
    runtime: 'Baixando runtime Java',
    finalizing: 'Concluindo instalação',
  }
  return labels[phase]
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function gameStatusLabel(event: MinecraftGameEvent): string {
  const labels: Record<MinecraftGameEvent['status'], string> = {
    idle: 'Pronto',
    installing: 'Preparando arquivos do Minecraft…',
    starting: `Iniciando Minecraft ${event.versionId ?? ''}…`,
    running: `Minecraft ${event.versionId ?? ''} em execução`,
    stopped: 'Minecraft encerrado.',
    error: 'Ocorreu um erro no Minecraft.',
  }
  return labels[event.status]
}

function PageIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="page-intro"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>
}

function InfoCard({ title, copy, badge }: { title: string; copy: string; badge: string }) {
  return <article className="info-card"><h3>{title}</h3><p>{copy}</p><span className="pill">{badge}</span></article>
}
