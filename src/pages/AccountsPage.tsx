import { useEffect, useState } from 'react'
import {
  Check, CircleUserRound, Copy, LogOut, Plus, RefreshCw, ShieldCheck, Star, Trash2,
} from 'lucide-react'
import type { AccountSnapshot, DeviceCodePrompt, MinecraftAccount } from '../types/launcher'

interface AccountsPageProps {
  snapshot: AccountSnapshot
  deviceCode: DeviceCodePrompt | null
  initialError: string
  onClearDeviceCode: () => void
}

export function AccountsPage({ snapshot, deviceCode, initialError, onClearDeviceCode }: AccountsPageProps) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const readyAccounts = snapshot.accounts.filter(account => account.status === 'ready')

  useEffect(() => {
    if (!deviceCode) {
      setSecondsLeft(0)
      return
    }
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((deviceCode.expiresAt - Date.now()) / 1000)))
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [deviceCode])

  async function run(action: string, operation: () => Promise<unknown>) {
    setBusy(action)
    setError('')
    try { await operation() }
    catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ocorreu um erro inesperado. Tente novamente.')
    } finally { setBusy('') }
  }

  async function signIn() {
    await run('sign-in', async () => {
      try { await window.arkan.accounts.signIn() }
      finally {
        onClearDeviceCode()
        setCopied(false)
      }
    })
  }

  async function cancelSignIn() {
    try {
      const cancelled = await window.arkan.accounts.cancelSignIn()
      if (!cancelled) setError('Não há uma autenticação ativa para cancelar.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível cancelar a autenticação.')
    }
  }

  async function copyCode() {
    try {
      await window.arkan.accounts.copyCode(deviceCode?.userCode ?? '')
      setCopied(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível copiar o código.')
    }
  }

  return <div className="page inner-page accounts-page">
    <div className="page-intro"><div className="eyebrow">ARKAN ACCOUNTS / MICROSOFT</div><h1>Contas</h1><p>Conecte uma conta Microsoft e verifique seu perfil oficial do Minecraft Java.</p></div>

    {(error || initialError) && <div className="inline-error" role="alert">{error || initialError}</div>}

    {deviceCode && <section className="panel device-flow-panel" aria-live="polite">
      <div className="device-flow-icon"><ShieldCheck size={20} /></div>
      <div className="device-flow-copy">
        <span className="eyebrow">AUTENTICAÇÃO SEGURA MICROSOFT</span>
        <h2>Conclua o login no navegador</h2>
        <p>Abra o endereço oficial em um navegador externo e informe o código abaixo. O ArkanLauncher nunca solicita sua senha. Para adicionar uma conta diferente da sessão atual do navegador, use uma janela privada/anônima.</p>
        <a className="verification-link" href={deviceCode.verificationUri} target="_blank" rel="noreferrer">{deviceCode.verificationUri}</a>
        <div className="device-code-row"><code>{deviceCode.userCode}</code><button className="button button-secondary" onClick={() => void copyCode()}><Copy size={14} />{copied ? ' COPIADO' : ' COPIAR CÓDIGO'}</button></div>
        <span className="device-expiry">{secondsLeft > 0 ? `O código expira em ${formatTime(secondsLeft)}.` : 'O código expirou. Inicie uma nova autenticação.'}</span>
        <div className="device-progress"><span /></div>
        <div className="device-waiting"><span className="spinner" /> Aguardando confirmação da Microsoft…</div>
        <button className="text-link cancel-auth" onClick={() => void cancelSignIn()}>CANCELAR AUTENTICAÇÃO</button>
      </div>
    </section>}

    <section className="accounts-heading">
      <div><div className="eyebrow">SUAS CONTAS</div><h2>{snapshot.accounts.length ? `${snapshot.accounts.length} ${snapshot.accounts.length === 1 ? 'conta salva' : 'contas salvas'}` : 'Uma identidade, todos os mundos'}</h2></div>
      <button className="button button-primary" onClick={() => void signIn()} disabled={busy !== ''}>
        {busy === 'sign-in' ? <span className="spinner" /> : <Plus size={16} />}
        {busy === 'sign-in' ? ' AGUARDANDO LOGIN…' : snapshot.accounts.length ? ' ADICIONAR CONTA' : ' CONECTAR CONTA MICROSOFT'}
      </button>
    </section>

    {!snapshot.accounts.length && !deviceCode && <section className="panel account-onboarding">
      <div className="account-brand-mark"><span>A</span></div>
      <span className="eyebrow">ARKAN ACCOUNTS</span>
      <h2>Seu perfil Minecraft, verificado.</h2>
      <p>Entre usando o fluxo oficial de código de dispositivo da Microsoft. Sua senha será inserida somente no navegador oficial da Microsoft.</p>
      <div className="account-security-list">
        <span><ShieldCheck size={15} /> Tokens protegidos pelo armazenamento seguro do sistema</span>
        <span><Check size={15} /> Verificação de licença do Minecraft Java</span>
        <span><Check size={15} /> Suporte a múltiplas contas Microsoft pessoais</span>
      </div>
      <div className="account-provider-note">O login requer um Client ID Microsoft configurado pelo mantenedor do aplicativo.</div>
    </section>}

    {snapshot.accounts.length > 0 && <div className="account-card-list">
      {snapshot.accounts.map(account => <AccountCard
        key={account.id}
        account={account}
        active={snapshot.activeAccountId === account.id}
        isDefault={snapshot.defaultAccountId === account.id}
        busy={busy !== ''}
        onSwitch={() => void run(`switch:${account.id}`, () => window.arkan.accounts.switchAccount(account.id))}
        onSetDefault={() => void run(`default:${account.id}`, () => window.arkan.accounts.setDefaultAccount(account.id))}
        onRefresh={() => void run(`refresh:${account.id}`, () => window.arkan.accounts.refresh(account.id))}
        onLogout={() => void run('logout', () => window.arkan.accounts.logout())}
        onRemove={() => void run(`remove:${account.id}`, () => window.arkan.accounts.remove(account.id))}
      />)}
    </div>}

    {readyAccounts.length > 0 && <div className="account-footer-note"><ShieldCheck size={14} /> O selo Java é exibido somente após a verificação de entitlement nos serviços do Minecraft.</div>}
  </div>
}

function AccountCard({
  account, active, isDefault, busy, onSwitch, onSetDefault, onRefresh, onLogout, onRemove,
}: {
  account: MinecraftAccount
  active: boolean
  isDefault: boolean
  busy: boolean
  onSwitch: () => void
  onSetDefault: () => void
  onRefresh: () => void
  onLogout: () => void
  onRemove: () => void
}) {
  const statusText = account.status === 'ready' ? 'LICENÇA JAVA VERIFICADA'
    : account.status === 'java-unowned' ? 'SEM LICENÇA JAVA'
      : account.status === 'profile-unavailable' ? 'PERFIL JAVA INDISPONÍVEL'
        : account.status === 'verification-failed' ? 'VERIFICAÇÃO INDISPONÍVEL'
        : 'DESCONECTADA'
  return <article className={`account-card ${active ? 'account-card-active' : ''}`}>
    <div className="account-card-main">
      <div className="account-skin-avatar">
        {account.skinUrl ? <img src={account.skinUrl} alt={`Skin de ${account.username ?? 'Minecraft'}`} /> : <CircleUserRound size={25} />}
      </div>
      <div className="account-card-details">
        <div className="account-card-name-row"><h3>{account.username ?? 'Conta Microsoft'}</h3>
          {active && <span className="pill pill-ready">CONTA ATIVA</span>}
          {isDefault && <span className="pill"><Star size={10} /> PADRÃO</span>}
        </div>
        <span className="account-uuid">{account.uuid ? `UUID ${account.uuid}` : `ID ${account.id.slice(0, 12)}…`}</span>
        <span className={`account-license ${account.javaOwned && account.status !== 'signed-out' ? 'license-ok' : ''}`}><span className="status-dot" />{statusText}</span>
      </div>
      {account.capeUrls[0] && <img className="account-cape" src={account.capeUrls[0]} alt="Capa do Minecraft" title="Capa do Minecraft" />}
    </div>
    <div className="account-card-actions">
      {account.status === 'ready' && !active && <button className="button button-secondary" onClick={onSwitch} disabled={busy}>USAR CONTA</button>}
      {account.status === 'ready' && !isDefault && <button className="account-icon-action" onClick={onSetDefault} disabled={busy} title="Definir como conta padrão" aria-label="Definir como conta padrão"><Star size={15} /></button>}
      {account.status !== 'signed-out' && <button className="account-icon-action" onClick={onRefresh} disabled={busy} title="Atualizar perfil e licença" aria-label="Atualizar perfil e licença"><RefreshCw size={15} /></button>}
      {active && <button className="account-icon-action" onClick={onLogout} disabled={busy} title="Sair desta conta" aria-label="Sair desta conta"><LogOut size={15} /></button>}
      <button className="account-icon-action danger-action" onClick={onRemove} disabled={busy} title="Remover conta e credenciais" aria-label="Remover conta"><Trash2 size={15} /></button>
    </div>
  </article>
}

function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
