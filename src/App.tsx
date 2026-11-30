import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type KeyboardEvent } from 'react'
import { AlertCircle, LoaderCircle } from 'lucide-react'
import backgroundImage from '../assets/background.gif'
import { Sidebar, type PageId } from './components/Sidebar'
import { Topbar } from './components/Topbar'
import { ProfileRail } from './components/ProfileRail'
import { HomePage } from './pages/HomePage'
import { JavaPage } from './pages/JavaPage'
import { BedrockPage } from './pages/BedrockPage'
import { ArkanPage } from './pages/ArkanPage'
import { ModsPage } from './pages/ModsPage'
import { AccountsPage } from './pages/AccountsPage'
import { SettingsPage, type SettingsSection } from './pages/SettingsPage'
import type {
  AccountSnapshot, AuthSessionState, DeviceCodePrompt, DiscordPresenceStatus, DiscordRendererActivity, LauncherLayoutSettings,
  LauncherSettings, MinecraftAccount, MinecraftGameEvent, MinecraftInstallProgress,
} from './types/launcher'

const EMPTY_ACCOUNT_STATE: AccountSnapshot = {
  accounts: [],
  activeAccountId: null,
  defaultAccountId: null,
}

const accentValues: Record<Exclude<LauncherSettings['appearance']['accentColor'], 'custom'>, string> = {
  red: '#e12632',
  purple: '#8b5cf6',
  blue: '#3b82f6',
  green: '#729d4b',
  orange: '#f97316',
}

export default function App() {
  const [page, setPage] = useState<PageId>('home')
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general')
  const [settings, setSettings] = useState<LauncherSettings | null>(null)
  const settingsRef = useRef<LauncherSettings | null>(null)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [settingsError, setSettingsError] = useState('')
  const [playBusy, setPlayBusy] = useState(false)
  const [playError, setPlayError] = useState('')
  const [minecraftActionError, setMinecraftActionError] = useState('')
  const [installProgress, setInstallProgress] = useState<MinecraftInstallProgress | null>(null)
  const [installedVersions, setInstalledVersions] = useState<string[]>([])
  const [gameEvent, setGameEvent] = useState<MinecraftGameEvent>({ status: 'idle' })
  const [gameLogs, setGameLogs] = useState<string[]>([])
  const [accountState, setAccountState] = useState<AccountSnapshot>(EMPTY_ACCOUNT_STATE)
  const [authState, setAuthState] = useState<AuthSessionState | null>(null)
  const [deviceCode, setDeviceCode] = useState<DeviceCodePrompt | null>(null)
  const [accountsError, setAccountsError] = useState('')
  const [accountBusy, setAccountBusy] = useState(false)
  const [systemPrefersDark, setSystemPrefersDark] = useState(true)
  const [discordStatus, setDiscordStatus] = useState<DiscordPresenceStatus>('disabled')
  const [responsiveCompact, setResponsiveCompact] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    setSystemPrefersDark(media.matches)
    const updateSystemTheme = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches)
    media.addEventListener('change', updateSystemTheme)
    return () => media.removeEventListener('change', updateSystemTheme)
  }, [])

  useEffect(() => {
    const updateResponsiveLayout = () => setResponsiveCompact(window.innerWidth <= 1050)
    updateResponsiveLayout()
    window.addEventListener('resize', updateResponsiveLayout)
    return () => window.removeEventListener('resize', updateResponsiveLayout)
  }, [])

  useEffect(() => {
    if (gameEvent.status === 'running') return
    setDiscordActivity(page === 'arkan' ? { kind: 'arkan-client' } : { kind: 'launcher' })
  }, [page, gameEvent.status])

  useEffect(() => {
    let active = true
    const unsubscribeDeviceCode = window.arkan.accounts.onDeviceCode(setDeviceCode)
    const unsubscribeAccountState = window.arkan.accounts.onStateChanged(snapshot => {
      setAccountState(snapshot)
      setAccountsError('')
    })
    const unsubscribeSession = window.arkan.accounts.onSessionChanged(state => setAuthState(state))

    void window.arkan.settings.read().then(nextSettings => {
      if (active) {
        settingsRef.current = nextSettings
        setSettings(nextSettings)
        setSettingsError('')
      }
    }).catch(cause => {
      if (active) setSettingsError(cause instanceof Error ? cause.message : 'Não foi possível carregar as configurações.')
    }).finally(() => {
      if (active) setSettingsLoading(false)
    })

    const unsubscribeDiscord = window.arkan.discord.onStatusChanged(setDiscordStatus)
    const unsubscribeInstallProgress = window.arkan.minecraft.onInstallProgress(progress => {
      setInstallProgress(progress)
      setMinecraftActionError('')
    })
    const unsubscribeMinecraftEvent = window.arkan.minecraft.onGameEvent(event => {
      setGameEvent(event)
      if (event.log) {
        setGameLogs(current => [...current, event.log ?? ''].slice(-200))
      }
      if (event.status === 'error') setMinecraftActionError(event.message ?? 'O Minecraft apresentou um erro.')
    })
    void window.arkan.discord.getStatus().then(status => {
      if (active) setDiscordStatus(status)
    })

    void window.arkan.accounts.list().then(snapshot => {
      if (active) setAccountState(snapshot)
    }).catch(cause => {
      if (active) setAccountsError(cause instanceof Error ? cause.message : 'Não foi possível carregar as contas.')
    })

    void window.arkan.accounts.restoreSession().then(state => {
      if (!active) return
      setAuthState(state)
      if (state.authenticated) {
        void window.arkan.accounts.list().then(setAccountState).catch(cause => {
          setAccountsError(cause instanceof Error ? cause.message : 'Não foi possível atualizar as contas.')
        })
      } else if (state.error) {
        setAccountsError(state.error)
      }
    }).catch(cause => {
      if (active) {
        setAuthState({ authenticated: false, account: null, error: null })
        setAccountsError(cause instanceof Error ? cause.message : 'Não foi possível restaurar a sessão Microsoft.')
      }
    })

    return () => {
      active = false
      unsubscribeDeviceCode()
      unsubscribeAccountState()
      unsubscribeSession()
      unsubscribeDiscord()
      unsubscribeInstallProgress()
      unsubscribeMinecraftEvent()
    }
  }, [])

  useEffect(() => {
    if (!settings) return
    let active = true
    void window.arkan.minecraft.installed().then(installed => {
      if (active) setInstalledVersions(installed)
    }).catch(cause => {
      if (active) setMinecraftActionError(cause instanceof Error ? cause.message : 'Não foi possível verificar as instalações.')
    })
    return () => { active = false }
  }, [settings?.gameDirectory])

  const activeAccount = useMemo(() => {
    if (!authState?.authenticated || !accountState.activeAccountId) return null
    return accountState.accounts.find(account =>
      account.id === accountState.activeAccountId && account.status === 'ready') ?? null
  }, [accountState, authState])

  const appearance = settings?.appearance
  const resolvedTheme = settings?.theme === 'system'
    ? systemPrefersDark ? 'dark' : 'light'
    : settings?.theme ?? 'dark'
  const accentColor = appearance?.accentColor === 'custom'
    ? appearance.customAccent
    : accentValues[appearance?.accentColor ?? 'red']
  const layout = settings?.layout
  const sidebarCompact = Boolean(layout?.sidebarCompact || responsiveCompact)
  const profileRailCompact = Boolean(layout?.profileRailCompact || responsiveCompact)
  const sidebarWidth = !layout?.sidebarVisible ? '0px'
    : sidebarCompact ? '66px' : `${layout.sidebarWidth}px`
  const profileRailWidth = !layout?.profileRailVisible ? '0px'
    : profileRailCompact ? '66px' : `${layout.profileRailWidth}px`
  const appStyle: CSSProperties & {
    '--accent': string
    '--accent-bright': string
    '--custom-wallpaper-image': string
    '--default-wallpaper-image': string
    '--ui-scale': string
    '--sidebar-width': string
    '--profile-rail-width': string
    '--left-resizer-width': string
    '--right-resizer-width': string
  } = {
    '--accent': accentColor,
    '--accent-bright': `color-mix(in srgb, ${accentColor} 78%, white)`,
    '--custom-wallpaper-image': appearance?.wallpaper === 'custom' && appearance.wallpaperPath
      ? `url("${appearance.wallpaperPath}")`
      : 'none',
    '--default-wallpaper-image': `url("${backgroundImage}")`,
    '--ui-scale': String((appearance?.uiScale ?? 100) / 100),
    '--sidebar-width': sidebarWidth,
    '--profile-rail-width': profileRailWidth,
    '--left-resizer-width': layout?.sidebarVisible ? '6px' : '0px',
    '--right-resizer-width': layout?.profileRailVisible ? '6px' : '0px',
  }

  async function saveSettings(next: LauncherSettings) {
    settingsRef.current = next
    const saved = await window.arkan.settings.write(next)
    settingsRef.current = saved
    setSettings(saved)
    setSettingsError('')
  }

  function previewSettings(next: LauncherSettings) {
    settingsRef.current = next
    setSettings(next)
  }

  function updateLayout(patch: Partial<LauncherLayoutSettings>, persist = false) {
    const current = settingsRef.current
    if (!current) return
    const next = { ...current, layout: { ...current.layout, ...patch } }
    settingsRef.current = next
    setSettings(next)
    if (persist) {
      void window.arkan.settings.write(next).then(saved => {
        if (settingsRef.current?.layout === next.layout) {
          settingsRef.current = saved
          setSettings(saved)
        }
      }).catch(cause => {
        setSettingsError(cause instanceof Error ? cause.message : 'Não foi possível salvar o layout.')
      })
    }
  }

  function setDiscordActivity(activity: DiscordRendererActivity) {
    window.arkan.discord.setActivity(activity)
  }

  function navigateTo(nextPage: PageId) {
    if (nextPage === 'settings') setSettingsSection('general')
    setPage(nextPage)
  }

  function navigateToSettingsSection(section: SettingsSection) {
    setSettingsSection(section)
    setPage('settings')
  }

  async function launchGame() {
    setPlayError('')
    if (!settings) {
      setPlayError('As configurações ainda estão carregando.')
      return
    }
    if (settings?.gameEdition === 'bedrock') {
      setPage('bedrock')
      return
    }
    if (!activeAccount) {
      setPlayError('Conecte uma conta Microsoft com Minecraft Java para continuar.')
      return
    }
    setPlayBusy(true)
    try { await window.arkan.minecraft.launch(settings.selectedVersion) }
    catch (cause) { setPlayError(cause instanceof Error ? cause.message : 'Não foi possível iniciar o Minecraft.') }
    finally { setPlayBusy(false) }
  }

  async function installMinecraftVersion(versionId: string) {
    setMinecraftActionError('')
    setInstallProgress(null)
    try {
      await window.arkan.minecraft.install(versionId)
      setInstalledVersions(await window.arkan.minecraft.installed())
      setMinecraftActionError('')
    } catch (cause) {
      setMinecraftActionError(cause instanceof Error ? cause.message : 'Não foi possível instalar o Minecraft.')
    } finally {
      setInstallProgress(null)
    }
  }

  async function cancelMinecraftInstall() {
    try {
      const cancelled = await window.arkan.minecraft.cancelInstall()
      if (!cancelled) setMinecraftActionError('Não há uma instalação em andamento para cancelar.')
    } catch (cause) {
      setMinecraftActionError(cause instanceof Error ? cause.message : 'Não foi possível cancelar a instalação.')
    }
  }

  async function logout() {
    setAccountBusy(true)
    setAccountsError('')
    try {
      setAccountState(await window.arkan.accounts.logout())
    } catch (cause) {
      setAccountsError(cause instanceof Error ? cause.message : 'Não foi possível sair da conta.')
      setPage('accounts')
    } finally {
      setAccountBusy(false)
    }
  }

  return (
    <div
      className={`app-shell ${appearance?.effectsEnabled ? 'effects-on' : 'effects-off'} ${appearance?.animationsEnabled ? 'animations-on' : 'animations-off'} ${appearance?.reduceMotion ? 'reduced-motion' : ''}`}
      data-theme={resolvedTheme}
      data-preset={appearance?.preset ?? 'minimal'}
      data-wallpaper={appearance?.wallpaper ?? 'none'}
      style={appStyle}
    >
      <Topbar
        sidebarVisible={layout?.sidebarVisible ?? true}
        profileRailVisible={layout?.profileRailVisible ?? true}
        onToggleSidebar={() => updateLayout({ sidebarVisible: !layout?.sidebarVisible }, true)}
        onToggleProfileRail={() => updateLayout({ profileRailVisible: !layout?.profileRailVisible }, true)}
      />
      <div className="app-workspace">
        <Sidebar
          activePage={page}
          compact={sidebarCompact}
          onNavigate={navigateTo}
          onToggleCompact={() => updateLayout({ sidebarCompact: !layout?.sidebarCompact }, true)}
        />
        <ResizeHandle
          side="left"
          width={layout?.sidebarWidth ?? 218}
          visible={(layout?.sidebarVisible ?? true) && !sidebarCompact}
          onResize={width => updateLayout({ sidebarWidth: width })}
          onResizeEnd={width => updateLayout({ sidebarWidth: width }, true)}
        />
        <main className="main-shell">
          <div className="content-scroll">
            {settingsError && <div className="global-error" role="alert"><AlertCircle size={16} />{settingsError}</div>}
            {settingsLoading
              ? <div className="loading-screen"><LoaderCircle className="spinner-icon" size={22} />Carregando o ArkanLauncher…</div>
              : !settings
                ? <div className="loading-screen">As configurações não puderam ser carregadas.</div>
                : page === 'home'
                  ? <HomePage
                    settings={settings}
                    onSaveSettings={saveSettings}
                    onPlay={() => void launchGame()}
                    onInstall={versionId => void installMinecraftVersion(versionId)}
                    onCancelInstall={() => void cancelMinecraftInstall()}
                    onSelectVersion={version => setDiscordActivity({ kind: 'selecting-version', version })}
                    playBusy={playBusy}
                    playError={playError}
                    minecraftError={minecraftActionError}
                    installedVersions={installedVersions}
                    installProgress={installProgress}
                    gameEvent={gameEvent}
                  />
                  : page === 'java' ? <JavaPage
                    account={activeAccount}
                    settings={settings}
                    onSaveSettings={saveSettings}
                    installedVersions={installedVersions}
                    installProgress={installProgress}
                    gameEvent={gameEvent}
                    gameLogs={gameLogs}
                    minecraftError={minecraftActionError}
                    onInstall={versionId => void installMinecraftVersion(versionId)}
                    onCancelInstall={() => void cancelMinecraftInstall()}
                    onPlay={() => void launchGame()}
                  />
                    : page === 'bedrock' ? <BedrockPage />
                      : page === 'arkan' ? <ArkanPage settings={settings} account={activeAccount} onSave={saveSettings} />
                        : page === 'mods' ? <ModsPage />
                          : page === 'accounts' ? <AccountsPage
                            snapshot={accountState}
                            deviceCode={deviceCode}
                            initialError={accountsError}
                            onClearDeviceCode={() => setDeviceCode(null)}
                          />
                            : <SettingsPage
                              key={settingsSection}
                              settings={settings}
                              initialSection={settingsSection}
                              discordStatus={discordStatus}
                              onPreview={previewSettings}
                              onSave={saveSettings}
                            />}
          </div>
        </main>
        <ResizeHandle
          side="right"
          width={layout?.profileRailWidth ?? 220}
          visible={(layout?.profileRailVisible ?? true) && !profileRailCompact}
          onResize={width => updateLayout({ profileRailWidth: width })}
          onResizeEnd={width => updateLayout({ profileRailWidth: width }, true)}
        />
        <ProfileRail
          account={activeAccount}
          busy={accountBusy}
          compact={profileRailCompact}
          gameEvent={gameEvent}
          installProgress={installProgress}
          notice={minecraftActionError || accountsError || settingsError || playError}
          onNavigateToAccounts={() => setPage('accounts')}
          onNavigateToSettings={() => navigateToSettingsSection('general')}
          onPersonalize={() => navigateToSettingsSection('personalize')}
          onAccessibility={() => navigateToSettingsSection('accessibility')}
          onLogout={() => void logout()}
          onToggleCompact={() => updateLayout({ profileRailCompact: !layout?.profileRailCompact }, true)}
        />
      </div>
    </div>
  )
}

interface ResizeHandleProps {
  side: 'left' | 'right'
  width: number
  visible: boolean
  onResize: (width: number) => void
  onResizeEnd: (width: number) => void
}

function ResizeHandle({ side, width, visible, onResize, onResizeEnd }: ResizeHandleProps) {
  const dragStart = useRef<{ x: number; width: number } | null>(null)
  const minimum = 170
  const maximum = side === 'left' ? 360 : 320

  function widthFromPointer(event: PointerEvent<HTMLDivElement>): number {
    if (!dragStart.current) return width
    const delta = event.clientX - dragStart.current.x
    const direction = side === 'left' ? 1 : -1
    return Math.max(minimum, Math.min(maximum, Math.round(dragStart.current.width + delta * direction)))
  }

  function startResize(event: PointerEvent<HTMLDivElement>) {
    if (!visible || event.button !== 0) return
    event.preventDefault()
    dragStart.current = { x: event.clientX, width }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveResize(event: PointerEvent<HTMLDivElement>) {
    if (dragStart.current) onResize(widthFromPointer(event))
  }

  function finishResize(event: PointerEvent<HTMLDivElement>) {
    if (!dragStart.current) return
    const nextWidth = widthFromPointer(event)
    dragStart.current = null
    onResizeEnd(nextWidth)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!visible || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
    event.preventDefault()
    const direction = event.key === 'ArrowRight' ? 1 : -1
    const adjusted = side === 'left' ? direction : -direction
    onResizeEnd(Math.max(minimum, Math.min(maximum, width + adjusted * 12)))
  }

  return <div
    className={`resize-handle resize-handle-${side}`}
    role="separator"
    aria-label={`Redimensionar barra lateral ${side === 'left' ? 'esquerda' : 'direita'}`}
    aria-orientation="vertical"
    aria-valuemin={minimum}
    aria-valuemax={maximum}
    aria-valuenow={width}
    aria-hidden={!visible}
    tabIndex={visible ? 0 : -1}
    onPointerDown={startResize}
    onPointerMove={moveResize}
    onPointerUp={finishResize}
    onPointerCancel={finishResize}
    onKeyDown={handleKeyDown}
  />
}
