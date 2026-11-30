import { useEffect, useState } from 'react'
import { Blocks, RefreshCw } from 'lucide-react'
import type { BedrockAvailability } from '../types/launcher'

export function BedrockPage() {
  const [state, setState] = useState<BedrockAvailability | null>(null)
  const [error, setError] = useState('')

  async function detect(refresh = false) {
    setError('')
    try { setState(await window.arkan.bedrock.detect(refresh)) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not check Bedrock availability.') }
  }
  useEffect(() => { void detect() }, [])

  return <div className="page inner-page">
    <div className="page-intro"><div className="eyebrow">BIBLIOTECA / MINECRAFT BEDROCK</div><h1>Minecraft Bedrock</h1><p>A disponibilidade depende do sistema e de uma instalação oficial do Minecraft.</p></div>
    <section className="panel availability-panel">
      <div className="feature-icon"><Blocks size={20} /></div>
      <h2>Integração oficial Bedrock</h2>
      <p className="panel-copy">{state?.message ?? 'Verificando se há uma instalação oficial disponível…'}</p>
      {state && <span className={`pill ${state.installed ? 'pill-ready' : ''}`}>{state.installed ? 'INSTALAÇÃO DETECTADA' : state.supported ? 'NÃO INSTALADO' : 'SISTEMA NÃO SUPORTADO'}</span>}
      {error && <div className="inline-error" role="alert">{error}</div>}
      <div className="panel-divider" />
      <p className="small-note">O launcher apenas detecta instalações oficiais compatíveis. Nenhum contorno de DRM é utilizado.</p>
      <button className="button button-secondary" onClick={() => void detect(true)}><RefreshCw size={15} /> VERIFICAR NOVAMENTE</button>
    </section>
  </div>
}
