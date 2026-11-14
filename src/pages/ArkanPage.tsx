import { useState } from 'react'
import { ChevronDown, CircleHelp, Plus, Sparkles } from 'lucide-react'
import type { LauncherSettings } from '../types/launcher'
import type { MinecraftAccount } from '../types/launcher'

interface ArkanPageProps {
  settings: LauncherSettings
  account: MinecraftAccount | null
  onSave: (settings: LauncherSettings) => Promise<void>
}

export function ArkanPage({ settings, account, onSave }: ArkanPageProps) {
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  async function update(next: LauncherSettings) {
    setError(''); setSaved('')
    try { await onSave(next); setSaved('Client preferences saved.') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save client preferences.') }
  }

  return <div className="page inner-page">
    <div className="page-intro"><div className="eyebrow">ARKAN ECOSYSTEM</div><h1>Arkan Client</h1><p>Your own setup for a world that feels like yours.</p></div>
    <section className="panel client-panel">
      <div className="client-panel-art"><div className="client-emblem"><span>A</span></div><div><span className="eyebrow">PERSONAL CLIENT PROFILE</span><h2>Arkan Client</h2><p>Configure your profile. Client integrations are still in development.</p></div></div>
      <div className="panel-divider" />
      <div className="setting-row"><div><strong>Client activation</strong><span>Saved preference only; does not install or activate mods.</span></div><button className={`toggle ${settings.clientActive ? 'on' : ''}`} role="switch" aria-checked={settings.clientActive} onClick={() => void update({ ...settings, clientActive: !settings.clientActive })}><span /></button></div>
      <div className="panel-divider" />
      <div className="setting-row"><div><strong>Mod loader</strong><span>Preference for future Arkan Client compatibility.</span></div><label className="select-wrap"><select value={settings.clientLoader} onChange={event => void update({ ...settings, clientLoader: event.target.value as LauncherSettings['clientLoader'] })}><option>Fabric</option><option>Forge</option><option>NeoForge</option><option>Quilt</option></select><ChevronDown size={14} /></label></div>
      <div className="panel-divider" />
      <div className="setting-row"><div><strong>Selected game profile</strong><span>{account ? `Active Java account: ${account.username}. Game profiles are not implemented yet.` : 'A Minecraft game profile has not been configured yet.'}</span></div><span className="pill">{account ? 'ACCOUNT CONNECTED' : 'NONE SELECTED'}</span></div>
    </section>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {saved && <div className="inline-success" role="status">{saved}</div>}
    <div className="section-heading compact-heading"><div><div className="eyebrow">YOUR CLIENT</div><h2>Mods overview</h2></div><span className="section-caption">0 MODS CONFIGURED</span></div>
    <div className="empty-panel"><div className="empty-icon"><Sparkles size={19} /></div><strong>Your mod collection starts here</strong><p>Mod installation, enable/disable and compatibility checks are not implemented yet.</p><button className="button button-secondary" disabled><Plus size={15} /> ADD MODS <CircleHelp size={13} /></button></div>
    <div className="notice-strip"><Sparkles size={15} /><span>Activation and loader preferences are saved locally. Actual client installation and mod activation are not implemented.</span></div>
  </div>
}
