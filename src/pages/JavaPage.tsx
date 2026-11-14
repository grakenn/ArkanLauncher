import { useState } from 'react'
import { ArrowDownToLine, ChevronDown, Gamepad2, RefreshCw } from 'lucide-react'
import type { MinecraftVersion } from '../types/launcher'
import type { MinecraftAccount } from '../types/launcher'

export function JavaPage({ account }: { account: MinecraftAccount | null }) {
  const [versions, setVersions] = useState<MinecraftVersion[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function loadVersions() {
    setBusy(true)
    setError('')
    try { setVersions(await window.arkan.minecraft.versions()) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load Minecraft version metadata.') }
    finally { setBusy(false) }
  }

  return <div className="page inner-page">
    <PageIntro eyebrow="GAME LIBRARY / JAVA" title="Minecraft Java" description="Manage Java Edition versions, game profiles and launch settings." />
    <section className="panel edition-panel">
      <div className="panel-title-row"><div className="feature-icon purple-icon"><Gamepad2 size={20} /></div><div><h2>Java Edition</h2><p>Official Minecraft Java version metadata</p></div><span className="pill pill-ready">METADATA READY</span></div>
      <div className="panel-divider" />
      <p className="panel-copy">Browse the official Mojang version manifest. Installing or launching a game requires an authenticated account and is not yet available.</p>
      <div className="java-account-status"><span>ACTIVE ACCOUNT</span><strong>{account?.username ?? 'No account selected'}</strong><span>{account ? `UUID ${account.uuid}` : 'Connect a Microsoft account to verify Java ownership.'}</span></div>
      <button className="button button-primary" onClick={loadVersions} disabled={busy}>{busy ? <span className="spinner" /> : <RefreshCw size={15} />}{busy ? ' LOADING…' : versions.length ? ' REFRESH VERSIONS' : ' DISCOVER VERSIONS'}</button>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {versions.length > 0 && <div className="version-list" aria-live="polite">
        <div className="list-heading">RECENT RELEASES <span>{versions.filter(version => version.type === 'release').length} total</span></div>
        {versions.filter(version => version.type === 'release').slice(0, 8).map(version => <div className="version-row" key={version.id}><span className="version-bullet" /><strong>{version.id}</strong><span className="version-type">{version.type}</span><span className="version-date">{new Date(version.releaseTime).toLocaleDateString()}</span><button className="subtle-button" disabled title="Installation is not available yet"><ArrowDownToLine size={15} /></button></div>)}
      </div>}
    </section>
    <div className="info-grid">
      <InfoCard title="Game profiles" copy="Separate directories and settings for your game configurations." badge="NOT AVAILABLE" />
      <InfoCard title="Mod loaders" copy="Fabric, Forge, NeoForge and Quilt integration points are planned." badge="NOT AVAILABLE" />
      <InfoCard title="Java runtime" copy="Select a Java executable in Settings. Runtime detection is not implemented yet." badge="CONFIGURE IN SETTINGS" />
    </div>
  </div>
}

function PageIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="page-intro"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>
}

function InfoCard({ title, copy, badge }: { title: string; copy: string; badge: string }) {
  return <article className="info-card"><h3>{title}</h3><p>{copy}</p><span className="pill">{badge}</span></article>
}
