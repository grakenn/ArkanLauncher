import { useEffect, useState } from 'react'
import { AlertCircle, LoaderCircle } from 'lucide-react'
import { Sidebar, type PageId } from './components/Sidebar'
import { Topbar } from './components/Topbar'
import { HomePage } from './pages/HomePage'
import { JavaPage } from './pages/JavaPage'
import { BedrockPage } from './pages/BedrockPage'
import { ArkanPage } from './pages/ArkanPage'
import { ModsPage } from './pages/ModsPage'
import { AccountsPage } from './pages/AccountsPage'
import { LoginPage } from './pages/LoginPage'
import { SettingsPage } from './pages/SettingsPage'
import type { AccountSnapshot, AuthSessionState, DeviceCodePrompt, LauncherSettings } from './types/launcher'

const EMPTY_ACCOUNT_STATE: AccountSnapshot = {
  accounts: [],
  activeAccountId: null,
  defaultAccountId: null,
}

const pageTitles: Record<PageId, string> = {
  home: 'GAME CENTER', java: 'MINECRAFT JAVA', bedrock: 'MINECRAFT BEDROCK',
  arkan: 'ARKAN CLIENT', mods: 'MODS', accounts: 'ACCOUNTS', settings: 'SETTINGS',
}

export default function App() {
  const [page, setPage] = useState<PageId>('home')
  const [settings, setSettings] = useState<LauncherSettings | null>(null)
  const [settingsError, setSettingsError] = useState('')
  const [playBusy, setPlayBusy] = useState(false)
  const [playError, setPlayError] = useState('')
  const [accountState, setAccountState] = useState<AccountSnapshot>(EMPTY_ACCOUNT_STATE)
  const [authState, setAuthState] = useState<AuthSessionState | null>(null)
  const [deviceCode, setDeviceCode] = useState<DeviceCodePrompt | null>(null)
  const [accountsError, setAccountsError] = useState('')

  useEffect(() => {
    let activeAccountId: string | null = null
    async function loadAuthorizedData(state: AuthSessionState) {
      if (!state.authenticated || !state.account) {
        activeAccountId = null
        setSettings(null)
        setSettingsError('')
        return
      }
      if (activeAccountId === state.account.id) return
      const requestedAccountId = state.account.id
      activeAccountId = requestedAccountId
      try {
        const [nextSettings, nextAccounts] = await Promise.all([
          window.arkan.settings.read(),
          window.arkan.accounts.list(),
        ])
        if (activeAccountId !== requestedAccountId) return
        setSettings(nextSettings)
        setAccountState(nextAccounts)
        setSettingsError('')
        setAccountsError('')
      } catch (cause) {
        if (activeAccountId !== requestedAccountId) return
        activeAccountId = null
        setSettingsError(cause instanceof Error ? cause.message : 'Não foi possível carregar as configurações.')
      }
    }

    const unsubscribeDeviceCode = window.arkan.accounts.onDeviceCode(setDeviceCode)
    const unsubscribeAccountState = window.arkan.accounts.onStateChanged(snapshot => {
      setAccountState(snapshot)
      setAccountsError('')
    })
    const unsubscribeSession = window.arkan.accounts.onSessionChanged(state => {
      setAuthState(state)
      void loadAuthorizedData(state)
    })
    void window.arkan.accounts.restoreSession().then(state => {
      setAuthState(state)
      void loadAuthorizedData(state)
    }).catch(cause => {
      setAuthState({
        authenticated: false,
        account: null,
        error: cause instanceof Error ? cause.message : 'Não foi possível restaurar a sessão.',
      })
    })
    return () => {
      unsubscribeDeviceCode()
      unsubscribeAccountState()
      unsubscribeSession()
    }
  }, [])

  async function saveSettings(next: LauncherSettings) {
    const saved = await window.arkan.settings.write(next)
    setSettings(saved)
  }

  async function launchGame() {
    setPlayBusy(true); setPlayError('')
    try { await window.arkan.minecraft.launch() }
    catch (cause) { setPlayError(cause instanceof Error ? cause.message : 'Minecraft could not be launched.') }
    finally { setPlayBusy(false) }
  }

  const activeAccount = accountState.accounts.find(account =>
    account.id === accountState.activeAccountId && account.status === 'ready') ?? null

  if (!authState) {
    return <div className="auth-boot-screen"><span className="login-brand-mark">A</span><span className="spinner" />Verificando sessão Microsoft…</div>
  }
  if (!authState.authenticated) {
    return <LoginPage
      deviceCode={deviceCode}
      initialError={authState.error}
      onClearDeviceCode={() => setDeviceCode(null)}
    />
  }

  return <div className="app-shell">
    <Sidebar activePage={page} onNavigate={setPage} />
    <main className="main-shell">
      <Topbar onNavigate={setPage} account={activeAccount} />
      <div className="content-scroll">
        {settingsError && <div className="global-error" role="alert"><AlertCircle size={16} />{settingsError}</div>}
        <div className="screen-title"><span>{pageTitles[page]}</span><span className="title-line" /></div>
        {!settings && !settingsError ? <div className="loading-screen"><LoaderCircle className="spinner-icon" size={22} />Loading your launcher…</div>
          : page === 'home' ? <HomePage onPlay={() => void launchGame()} onNavigate={setPage} clientActive={settings?.clientActive ?? false} account={activeAccount} playBusy={playBusy} playError={playError} />
            : page === 'java' ? <JavaPage account={activeAccount} />
              : page === 'bedrock' ? <BedrockPage />
                : page === 'arkan' && settings ? <ArkanPage settings={settings} account={activeAccount} onSave={saveSettings} />
                  : page === 'mods' ? <ModsPage />
                    : page === 'accounts' ? <AccountsPage snapshot={accountState} deviceCode={deviceCode} initialError={accountsError} onClearDeviceCode={() => setDeviceCode(null)} />
                      : settings ? <SettingsPage key={JSON.stringify(settings)} settings={settings} onSave={saveSettings} /> : null}
      </div>
    </main>
  </div>
}
