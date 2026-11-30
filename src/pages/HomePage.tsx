import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownToLine, Blocks, Check, ChevronDown, CirclePlay, ExternalLink, Gamepad2,
} from 'lucide-react'
import packageJson from '../../package.json'
import logo from '../../assets/icons/arkan/arkan516.png'
import { COMMUNITY_LINKS } from '../constants/communityLinks'
import type {
  LauncherSettings, MinecraftGameEvent, MinecraftInstallProgress, MinecraftVersion,
} from '../types/launcher'

interface HomePageProps {
  settings: LauncherSettings
  playBusy: boolean
  playError: string
  minecraftError: string
  installedVersions: string[]
  installProgress: MinecraftInstallProgress | null
  gameEvent: MinecraftGameEvent
  onPlay: () => void
  onInstall: (versionId: string) => void
  onCancelInstall: () => void
  onSelectVersion: (version: string) => void
  onSaveSettings: (settings: LauncherSettings) => Promise<void>
}

export function HomePage({
  settings, playBusy, playError, onPlay, onSaveSettings, onSelectVersion,
  minecraftError, installedVersions, installProgress, gameEvent, onInstall, onCancelInstall,
}: HomePageProps) {
  const [versions, setVersions] = useState<MinecraftVersion[]>([])
  const [versionsBusy, setVersionsBusy] = useState(true)
  const [versionsError, setVersionsError] = useState('')
  const [saveError, setSaveError] = useState('')
  const editionIsJava = settings.gameEdition === 'java'

  useEffect(() => {
    if (!editionIsJava) return
    let active = true
    setVersionsBusy(true)
    setVersionsError('')
    window.arkan.minecraft.versions().then(result => {
      if (active) setVersions(result)
    }).catch(cause => {
      if (active) setVersionsError(cause instanceof Error ? cause.message : 'Não foi possível consultar as versões oficiais.')
    }).finally(() => {
      if (active) setVersionsBusy(false)
    })
    return () => { active = false }
  }, [editionIsJava])

  const latestRelease = versions.find(version => version.type === 'release')
  const selectedVersion = useMemo(() => settings.selectedVersion === 'latest'
    ? latestRelease
    : versions.find(version => version.id === settings.selectedVersion), [latestRelease, settings.selectedVersion, versions])
  const releaseVersions = versions.filter(version => version.type === 'release').slice(0, 40)
  const snapshotVersions = versions.filter(version => version.type === 'snapshot').slice(0, 40)
  const selectedVersionInstalled = selectedVersion ? installedVersions.includes(selectedVersion.id) : false
  const installationInProgress = installProgress?.versionId === selectedVersion?.id
  const launcherStatus = gameEvent.status === 'running' ? 'Minecraft em execução'
    : gameEvent.status === 'starting' ? 'Iniciando Minecraft'
      : gameEvent.status === 'error' ? 'A última sessão apresentou um erro'
        : 'Launcher pronto'

  async function updateSettings(next: LauncherSettings) {
    setSaveError('')
    try { await onSaveSettings(next) }
    catch (cause) { setSaveError(cause instanceof Error ? cause.message : 'Não foi possível salvar esta preferência.') }
  }

  return (
    <div className="home-page arkan-dashboard">
      <section className="dashboard-banner" aria-labelledby="dashboard-release-title">
        <div className="dashboard-banner-copy">
          <span className="dashboard-eyebrow">ARKANLAUNCHER</span>
          <h1 id="dashboard-release-title">Versão {packageJson.version}</h1>
          <p>Publicações e notas de versão.</p>
          <a className="banner-action" href={COMMUNITY_LINKS.launcherReleases} target="_blank" rel="noreferrer">
            Ver publicações <ExternalLink size={13} />
          </a>
        </div>
        <img className="dashboard-banner-logo" src={logo} alt="" />
      </section>

      <section className="dashboard-launch" aria-label="Iniciar Minecraft">
        <div className="dashboard-launch-heading">
          <div>
            <span className="dashboard-eyebrow">MINECRAFT</span>
            <h2>Jogar</h2>
          </div>
          <span className={`dashboard-status ${gameEvent.status === 'error' ? 'has-error' : ''}`}>
            <span className="status-dot" />{launcherStatus}
          </span>
        </div>

        <div className="dashboard-launch-controls">
          <div className="dashboard-game-options">
            {editionIsJava
              ? <label className="dashboard-version-select">
                <Gamepad2 size={17} />
                <span>
                  <small>VERSÃO DO MINECRAFT JAVA</small>
                  <select
                    value={settings.selectedVersion}
                    onChange={event => {
                      const version = event.target.value
                      onSelectVersion(version === 'latest' ? latestRelease?.id ?? version : version)
                      void updateSettings({ ...settings, selectedVersion: version })
                    }}
                    disabled={versionsBusy || versions.length === 0}
                    aria-label="Selecionar versão do Minecraft Java"
                  >
                    <option value="latest">{latestRelease ? `Última versão · ${latestRelease.id}` : 'Última versão'}</option>
                    {settings.selectedVersion !== 'latest' && !versions.some(version => version.id === settings.selectedVersion)
                      && <option value={settings.selectedVersion}>{settings.selectedVersion} · indisponível</option>}
                    {releaseVersions.length > 0 && <optgroup label="Releases">
                      {releaseVersions.map(version => <option key={version.id} value={version.id}>{version.id}</option>)}
                    </optgroup>}
                    {snapshotVersions.length > 0 && <optgroup label="Snapshots">
                      {snapshotVersions.map(version => <option key={version.id} value={version.id}>{version.id}</option>)}
                    </optgroup>}
                  </select>
                </span>
                <ChevronDown size={15} />
              </label>
              : <div className="dashboard-version-select dashboard-bedrock-note">
                <Blocks size={17} /><span><small>EDIÇÃO SELECIONADA</small><strong>Minecraft Bedrock</strong></span>
              </div>}
            <div className="dashboard-edition-select" role="radiogroup" aria-label="Edição do Minecraft">
              <button type="button" className={editionIsJava ? 'selected' : ''} role="radio" aria-checked={editionIsJava}
                onClick={() => void updateSettings({ ...settings, gameEdition: 'java' })}>
                <Gamepad2 size={15} />Java
              </button>
              <button type="button" className={!editionIsJava ? 'selected' : ''} role="radio" aria-checked={!editionIsJava}
                onClick={() => void updateSettings({ ...settings, gameEdition: 'bedrock' })}>
                <Blocks size={15} />Bedrock
              </button>
            </div>
          </div>
          <button type="button" className="dashboard-play-button" onClick={onPlay} disabled={playBusy}>
            <CirclePlay size={22} />
            <span>{playBusy ? 'PREPARANDO…' : 'JOGAR'}</span>
          </button>
        </div>

        {editionIsJava && selectedVersion && (
          <div className="dashboard-install-row">
            {installationInProgress && installProgress
              ? <div className="install-progress dashboard-install-progress" role="status" aria-live="polite">
                <div className="install-progress-copy">
                  <span>{installPhaseLabel(installProgress.phase)} · {selectedVersion.id}</span>
                  <span>{installProgress.totalBytes > 0
                    ? `${formatBytes(installProgress.transferredBytes)} / ${formatBytes(installProgress.totalBytes)}`
                    : `${installProgress.completedFiles} de ${installProgress.totalFiles} arquivos`}</span>
                </div>
                <progress max={installProgress.totalBytes || Math.max(installProgress.totalFiles, 1)}
                  value={installProgress.totalBytes
                    ? Math.min(installProgress.transferredBytes, installProgress.totalBytes)
                    : installProgress.completedFiles} />
                <button type="button" className="text-link install-cancel" onClick={onCancelInstall}>CANCELAR</button>
              </div>
              : <div className="dashboard-install-summary">
                <span><span className={`status-dot ${selectedVersionInstalled ? '' : 'status-muted'}`} />
                  {selectedVersionInstalled ? `${selectedVersion.id} instalado` : `Minecraft Java ${selectedVersion.id}`}</span>
                <button type="button" className="dashboard-install-button" disabled={selectedVersionInstalled || Boolean(installProgress)}
                  onClick={() => onInstall(selectedVersion.id)}>
                  {selectedVersionInstalled ? <Check size={14} /> : <ArrowDownToLine size={14} />}
                  {selectedVersionInstalled ? 'INSTALADO' : 'INSTALAR VERSÃO'}
                </button>
              </div>}
          </div>
        )}

        {versionsBusy && <p className="dashboard-feedback" role="status">Consultando o catálogo oficial de versões…</p>}
        {versionsError && <p className="dashboard-feedback is-error" role="alert">{versionsError}</p>}
        {saveError && <p className="dashboard-feedback is-error" role="alert">{saveError}</p>}
        {minecraftError && <p className="dashboard-feedback is-error" role="alert">{minecraftError}</p>}
        {playError && <p className="dashboard-feedback is-error" role="alert">{playError}</p>}
      </section>
    </div>
  )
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
