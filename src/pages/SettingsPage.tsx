import { useState } from 'react'
import { Check, FolderOpen, Save } from 'lucide-react'
import type { LauncherSettings } from '../types/launcher'

interface SettingsPageProps {
  settings: LauncherSettings
  onSave: (settings: LauncherSettings) => Promise<void>
}

export function SettingsPage({ settings, onSave }: SettingsPageProps) {
  const [draft, setDraft] = useState(settings)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  function update<K extends keyof LauncherSettings>(key: K, value: LauncherSettings[K]) {
    setDraft(current => ({ ...current, [key]: value }))
    setMessage('')
  }

  async function save() {
    setBusy(true); setMessage(''); setError('')
    try { await onSave(draft); setMessage('Settings saved to this device.') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save settings.') }
    finally { setBusy(false) }
  }

  return <div className="page inner-page settings-page">
    <div className="page-intro"><div className="eyebrow">MAKE IT YOURS</div><h1>Settings</h1><p>Your launcher preferences, stored locally on this device.</p></div>
    <section className="panel settings-panel">
      <SettingGroup title="Appearance" description="Set the look and language of the launcher.">
        <div className="form-grid">
          <label className="form-field"><span>THEME</span><select value={draft.theme} onChange={event => update('theme', event.target.value as LauncherSettings['theme'])}><option value="dark">Dark</option><option value="light">Light (coming soon)</option><option value="system">System (coming soon)</option></select></label>
          <label className="form-field"><span>LANGUAGE</span><select value={draft.language} onChange={event => update('language', event.target.value)}><option value="en">English</option><option value="pt-BR">Português (Brasil) — coming soon</option></select></label>
        </div>
      </SettingGroup>
      <SettingGroup title="Minecraft" description="Game data folder and Java runtime preferences.">
        <label className="form-field"><span>GAME DIRECTORY</span><div className="input-with-button"><input value={draft.gameDirectory} onChange={event => update('gameDirectory', event.target.value)} placeholder="Choose a game directory" /><button type="button" className="browse-button" title="Native folder picker integration coming soon"><FolderOpen size={16} /></button></div></label>
        <div className="form-grid">
          <label className="form-field"><span>MEMORY ALLOCATION <b>{(draft.ramMb / 1024).toFixed(1)} GB</b></span><input type="range" min="1024" max="16384" step="512" value={draft.ramMb} onChange={event => update('ramMb', Number(event.target.value))} /><small>1–16 GB • Ensure enough memory remains for your operating system.</small></label>
          <label className="form-field"><span>JAVA EXECUTABLE</span><input value={draft.javaExecutable} onChange={event => update('javaExecutable', event.target.value)} placeholder="System default (not detected)" /><small>Automatic runtime detection is not implemented yet.</small></label>
        </div>
        <label className="form-field"><span>JVM ARGUMENTS</span><input value={draft.jvmArguments} onChange={event => update('jvmArguments', event.target.value)} placeholder="Additional JVM arguments" /></label>
      </SettingGroup>
      <SettingGroup title="Game window" description="Preferred game display settings.">
        <div className="form-grid">
          <label className="form-field"><span>WIDTH</span><input type="number" min="640" max="7680" value={draft.resolution.width} onChange={event => update('resolution', { ...draft.resolution, width: Number(event.target.value) })} /></label>
          <label className="form-field"><span>HEIGHT</span><input type="number" min="480" max="4320" value={draft.resolution.height} onChange={event => update('resolution', { ...draft.resolution, height: Number(event.target.value) })} /></label>
        </div>
        <ToggleRow title="Fullscreen" description="Launch the game in fullscreen mode." value={draft.fullscreen} onChange={value => update('fullscreen', value)} />
      </SettingGroup>
      <SettingGroup title="Launcher behavior" description="Choose how ArkanLauncher behaves on your device.">
        <ToggleRow title="Close to tray" description="Keep the launcher running when its window is closed." value={draft.closeToTray} onChange={value => update('closeToTray', value)} />
        <ToggleRow title="Launch on startup" description="Start ArkanLauncher when you sign in to your device." value={draft.launchOnStartup} onChange={value => update('launchOnStartup', value)} />
      </SettingGroup>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {message && <div className="inline-success" role="status"><Check size={15} />{message}</div>}
      <div className="save-row"><span>Changes are applied after saving.</span><button className="button button-primary" onClick={() => void save()} disabled={busy}>{busy ? <span className="spinner" /> : <Save size={15} />}{busy ? ' SAVING…' : ' SAVE SETTINGS'}</button></div>
    </section>
  </div>
}

function SettingGroup({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <div className="setting-group"><div className="setting-group-heading"><h2>{title}</h2><p>{description}</p></div><div className="setting-group-content">{children}</div></div>
}

function ToggleRow({ title, description, value, onChange }: { title: string; description: string; value: boolean; onChange: (value: boolean) => void }) {
  return <div className="setting-row setting-toggle-row"><div><strong>{title}</strong><span>{description}</span></div><button className={`toggle ${value ? 'on' : ''}`} role="switch" aria-checked={value} onClick={() => onChange(!value)}><span /></button></div>
}
