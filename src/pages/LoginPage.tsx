import { useEffect, useState } from 'react'
import { Check, Copy, ShieldCheck } from 'lucide-react'
import type { DeviceCodePrompt } from '../types/launcher'

interface LoginPageProps {
  deviceCode: DeviceCodePrompt | null
  initialError: string | null
  onClearDeviceCode: () => void
}

const MICROSOFT_LINK = 'https://www.microsoft.com/link'

export function LoginPage({ deviceCode, initialError, onClearDeviceCode }: LoginPageProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(0)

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

  async function signIn() {
    setBusy(true)
    setError('')
    try {
      await window.arkan.accounts.signIn()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir o login. Tente novamente.')
    } finally {
      onClearDeviceCode()
      setCopied(false)
      setBusy(false)
    }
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
    if (!deviceCode) return
    try {
      await window.arkan.accounts.copyCode(deviceCode.userCode)
      setCopied(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível copiar o código.')
    }
  }

  return <main className="login-screen">
    <div className="login-orb login-orb-one" />
    <div className="login-orb login-orb-two" />
    <section className="login-card">
      <div className="login-brand">
        <span className="login-brand-mark">A</span>
        <span>ARKAN<span>LAUNCHER</span></span>
      </div>

      <div className="login-content">
        <div className="login-eyebrow"><span /> ACESSO SEGURO AO LAUNCHER</div>
        <h1>Bem-vindo ao <span>Arkan</span></h1>
        <p className="login-description">
          Entre com sua conta Microsoft para continuar. Vamos verificar seu perfil e sua licença do Minecraft Java.
        </p>

        {(error || initialError) && <div className="inline-error login-error" role="alert">{error || initialError}</div>}

        {deviceCode ? <div className="login-device-flow" aria-live="polite">
          <div className="login-device-heading"><ShieldCheck size={17} /><span>CONFIRME NO NAVEGADOR MICROSOFT</span></div>
          <p>O navegador padrão foi aberto. Acesse o endereço oficial e informe este código:</p>
          <a className="login-device-link" href={MICROSOFT_LINK} target="_blank" rel="noreferrer">{MICROSOFT_LINK}</a>
          <p>Para usar outra conta Microsoft, abra esse endereço em uma janela privada/anônima do navegador.</p>
          <div className="login-code-row">
            <code>{deviceCode.userCode}</code>
            <button className="button button-secondary" onClick={() => void copyCode()} aria-label="Copiar código de autenticação">
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'COPIADO' : 'COPIAR'}
            </button>
          </div>
          <span className="login-code-expiry">
            {secondsLeft > 0 ? `O código expira em ${formatTime(secondsLeft)}.` : 'O código expirou. Inicie um novo login.'}
          </span>
          <div className="login-auth-progress"><span /></div>
          <div className="login-waiting"><span className="spinner" /> Aguardando autorização e verificação do perfil…</div>
          <button className="text-link login-cancel" onClick={() => void cancelSignIn()}>CANCELAR LOGIN</button>
        </div> : <button className="button button-primary login-microsoft-button" onClick={() => void signIn()} disabled={busy}>
          {busy ? <span className="spinner" /> : <span className="microsoft-mark" aria-hidden="true"><i /><i /><i /><i /></span>}
          {busy ? 'Conectando à Microsoft…' : 'Entrar com Microsoft'}
        </button>}

        {!deviceCode && <div className="login-security-note">
          <ShieldCheck size={15} />
          <span>Você fará login no navegador oficial da Microsoft. O ArkanLauncher nunca solicita sua senha.</span>
        </div>}
      </div>
      <footer className="login-footer"><span>ARKAN LAUNCHER</span><span>MICROSOFT ACCOUNT • MINECRAFT JAVA</span></footer>
    </section>
  </main>
}

function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
