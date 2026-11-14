import { useEffect, useState } from 'react'
import { Blocks, RefreshCw } from 'lucide-react'
import type { BedrockAvailability } from '../types/launcher'

export function BedrockPage() {
  const [state, setState] = useState<BedrockAvailability | null>(null)
  const [error, setError] = useState('')

  async function detect() {
    setError('')
    try { setState(await window.arkan.bedrock.detect()) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not check Bedrock availability.') }
  }
  useEffect(() => { void detect() }, [])

  return <div className="page inner-page">
    <div className="page-intro"><div className="eyebrow">GAME LIBRARY / BEDROCK</div><h1>Minecraft Bedrock</h1><p>Availability depends on your platform and official Minecraft installation.</p></div>
    <section className="panel availability-panel">
      <div className="feature-icon"><Blocks size={20} /></div>
      <h2>Official Bedrock integration</h2>
      <p className="panel-copy">{state?.message ?? 'Checking whether an official installation is available…'}</p>
      {state && <span className={`pill ${state.installed ? 'pill-ready' : ''}`}>{state.installed ? 'INSTALLATION DETECTED' : state.supported ? 'NOT INSTALLED' : 'UNSUPPORTED PLATFORM'}</span>}
      {error && <div className="inline-error" role="alert">{error}</div>}
      <div className="panel-divider" />
      <p className="small-note">This launcher only detects supported official installations. No DRM workarounds are used.</p>
      <button className="button button-secondary" onClick={() => void detect()}><RefreshCw size={15} /> CHECK AGAIN</button>
    </section>
  </div>
}
