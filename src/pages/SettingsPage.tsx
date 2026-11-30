import { useState, type CSSProperties, type ReactNode } from 'react'
import {
  Check, FolderOpen, ImagePlus, Monitor, Paintbrush, RotateCcw, Save, ShieldCheck, Accessibility,
} from 'lucide-react'
import type { AppearanceSettings, DiscordPresenceStatus, LauncherSettings } from '../types/launcher'

export type SettingsSection = 'general' | 'personalize' | 'accessibility'

interface SettingsPageProps {
  settings: LauncherSettings
  initialSection: SettingsSection
  discordStatus: DiscordPresenceStatus
  onPreview: (settings: LauncherSettings) => void
  onSave: (settings: LauncherSettings) => Promise<void>
}

const defaultAppearance: AppearanceSettings = {
  accentColor: 'green',
  customAccent: '#729d4b',
  preset: 'minimal',
  wallpaper: 'none',
  wallpaperPath: '',
  uiScale: 100,
  effectsEnabled: false,
  animationsEnabled: false,
  reduceMotion: false,
}

const accentOptions: Array<{ id: AppearanceSettings['accentColor']; label: string; color: string }> = [
  { id: 'red', label: 'Vermelho', color: '#e12632' },
  { id: 'purple', label: 'Roxo', color: '#8b5cf6' },
  { id: 'blue', label: 'Azul', color: '#3b82f6' },
  { id: 'green', label: 'Verde', color: '#729d4b' },
  { id: 'orange', label: 'Laranja', color: '#f97316' },
]

const wallpaperOptions: Array<{ id: AppearanceSettings['wallpaper']; label: string; description: string }> = [
  { id: 'arkan', label: 'Arkan', description: 'Fundo animado' },
  { id: 'none', label: 'Sólido', description: 'Menor consumo' },
  { id: 'ember', label: 'Brasas', description: 'Gradiente vermelho' },
  { id: 'dusk', label: 'Crepúsculo', description: 'Luz suave' },
  { id: 'forest', label: 'Floresta', description: 'Tons naturais' },
]

export function SettingsPage({ settings, initialSection, discordStatus, onPreview, onSave }: SettingsPageProps) {
  const [draft, setDraft] = useState(settings)
  const [section, setSection] = useState(initialSection)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  function update<K extends keyof LauncherSettings>(key: K, value: LauncherSettings[K]) {
    const next = { ...draft, [key]: value }
    setDraft(next)
    onPreview(next)
    setMessage('')
    setError('')
  }

  function updateAppearance(value: Partial<AppearanceSettings>) {
    update('appearance', { ...draft.appearance, ...value })
  }

  async function save(nextSettings = draft, successMessage = 'Preferências salvas neste dispositivo.') {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      await onSave(nextSettings)
      setDraft(nextSettings)
      setMessage(successMessage)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar as configurações.')
    } finally {
      setBusy(false)
    }
  }

  async function chooseWallpaper() {
    setError('')
    try {
      const wallpaperPath = await window.arkan.settings.chooseWallpaper()
      if (wallpaperPath) updateAppearance({ wallpaper: 'custom', wallpaperPath })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível abrir a imagem selecionada.')
    }
  }

  async function restoreVisualDefaults() {
    const restored = { ...draft, theme: 'dark' as const, appearance: { ...defaultAppearance } }
    setDraft(restored)
    onPreview(restored)
    await save(restored, 'A aparência padrão foi restaurada e salva.')
  }

  return (
    <div className="page inner-page settings-page">
      <div className="page-intro">
        <h1>Configurações</h1>
        <p>Personalize a interface e as preferências deste dispositivo.</p>
      </div>

      <nav className="settings-tabs" aria-label="Seções das configurações">
        <SettingsTab active={section === 'general'} icon={<Monitor size={16} />} onClick={() => setSection('general')}>Geral</SettingsTab>
        <SettingsTab active={section === 'personalize'} icon={<Paintbrush size={16} />} onClick={() => setSection('personalize')}>Personalizar</SettingsTab>
        <SettingsTab active={section === 'accessibility'} icon={<Accessibility size={16} />} onClick={() => setSection('accessibility')}>Acessibilidade</SettingsTab>
      </nav>

      <section className="panel settings-panel">
        {section === 'personalize' && <PersonalizeSettings
          draft={draft}
          update={update}
          updateAppearance={updateAppearance}
          chooseWallpaper={() => void chooseWallpaper()}
          restoreDefaults={() => void restoreVisualDefaults()}
        />}
        {section === 'accessibility' && <AccessibilitySettings draft={draft} updateAppearance={updateAppearance} />}
        {section === 'general' && <GeneralSettings draft={draft} update={update} />}
        {section === 'general' && <DiscordSettingsPanel settings={draft} status={discordStatus} update={update} />}

        {error && <div className="inline-error" role="alert">{error}</div>}
        {message && <div className="inline-success" role="status"><Check size={15} />{message}</div>}
        <div className="save-row">
          <span>As alterações visuais aparecem na hora; salve para mantê-las.</span>
          <button className="button button-primary" onClick={() => void save()} disabled={busy}>
            {busy ? <span className="spinner" /> : <Save size={15} />}
            {busy ? ' SALVANDO…' : ' SALVAR'}
          </button>
        </div>
      </section>
    </div>
  )
}

function PersonalizeSettings({
  draft, update, updateAppearance, chooseWallpaper, restoreDefaults,
}: {
  draft: LauncherSettings
  update: <K extends keyof LauncherSettings>(key: K, value: LauncherSettings[K]) => void
  updateAppearance: (value: Partial<AppearanceSettings>) => void
  chooseWallpaper: () => void
  restoreDefaults: () => void
}) {
  return <>
    <SettingGroup title="Tema" description="Escolha como o launcher aparece no seu dispositivo.">
      <div className="form-grid">
        <label className="form-field"><span>ESQUEMA DE CORES</span>
          <select value={draft.theme} onChange={event => update('theme', event.target.value as LauncherSettings['theme'])}>
            <option value="dark">Escuro</option><option value="light">Claro</option><option value="system">Automático (sistema)</option>
          </select>
        </label>
        <label className="form-field"><span>ESCALA DA INTERFACE</span>
          <select value={draft.appearance.uiScale} onChange={event => updateAppearance({
            uiScale: Number(event.target.value) as AppearanceSettings['uiScale'],
          })}>
            <option value={100}>100%</option><option value={110}>110%</option>
            <option value={125}>125%</option><option value={150}>150%</option>
          </select>
        </label>
      </div>
    </SettingGroup>

    <SettingGroup title="Cor de destaque" description="Personalize os detalhes e elementos ativos da interface.">
      <div className="accent-options" role="radiogroup" aria-label="Cor de destaque">
        {accentOptions.map(option => <button
          key={option.id}
          type="button"
          className={`accent-option ${draft.appearance.accentColor === option.id ? 'selected' : ''}`}
          role="radio"
          aria-checked={draft.appearance.accentColor === option.id}
          onClick={() => updateAppearance({ accentColor: option.id })}
        >
          <span style={{ '--swatch': option.color } as CSSProperties} />
          {option.label}
        </button>)}
        <label className={`accent-option accent-custom ${draft.appearance.accentColor === 'custom' ? 'selected' : ''}`}>
          <input
            type="color"
            aria-label="Escolher cor personalizada"
            value={draft.appearance.customAccent}
            onChange={event => updateAppearance({ accentColor: 'custom', customAccent: event.target.value })}
          />
          Personalizada
        </label>
      </div>
    </SettingGroup>

    <SettingGroup title="Predefinição" description="Uma base visual que você pode combinar com suas cores.">
      <div className="preset-options">
        {([
          ['minimal', 'Minimalista', 'Essencial e discreto'],
          ['gaming', 'Gaming', 'Mais contraste e energia'],
          ['premium', 'Premium', 'Superfícies refinadas'],
        ] as const).map(([id, label, description]) => <button
          key={id}
          type="button"
          className={`preset-option preset-${id} ${draft.appearance.preset === id ? 'selected' : ''}`}
          aria-pressed={draft.appearance.preset === id}
          onClick={() => updateAppearance({ preset: id })}
        >
          <span className="preset-preview" />
          <strong>{label}</strong><small>{description}</small>
        </button>)}
      </div>
    </SettingGroup>

    <SettingGroup title="Papel de parede" description="Escolha um fundo integrado ou uma imagem local leve.">
      <div className="wallpaper-options">
        {wallpaperOptions.map(option => <button
          key={option.id}
          type="button"
          className={`wallpaper-option wallpaper-${option.id} ${draft.appearance.wallpaper === option.id ? 'selected' : ''}`}
          aria-pressed={draft.appearance.wallpaper === option.id}
          onClick={() => updateAppearance({ wallpaper: option.id, wallpaperPath: '' })}
        >
          <span className="wallpaper-preview" />
          <strong>{option.label}</strong><small>{option.description}</small>
        </button>)}
        <button type="button" className={`wallpaper-option wallpaper-custom ${draft.appearance.wallpaper === 'custom' ? 'selected' : ''}`} onClick={chooseWallpaper}>
          <span className="wallpaper-preview"><ImagePlus size={19} /></span>
          <strong>{draft.appearance.wallpaper === 'custom' ? 'Imagem escolhida' : 'Minha imagem'}</strong>
          <small>{draft.appearance.wallpaper === 'custom' ? 'Clique para trocar' : 'PNG, JPG, WEBP ou GIF · até 20 MB'}</small>
        </button>
      </div>
    </SettingGroup>

    <SettingGroup title="Efeitos" description="Mantenha a interface leve ou ative detalhes visuais sutis.">
      <ToggleRow title="Efeitos visuais" description="Ativa brilhos discretos e realces de superfície." value={draft.appearance.effectsEnabled} onChange={value => updateAppearance({ effectsEnabled: value })} />
      <ToggleRow title="Animações" description="Transições suaves; a preferência de movimento reduzido do sistema sempre é respeitada." value={draft.appearance.animationsEnabled} onChange={value => updateAppearance({ animationsEnabled: value })} />
    </SettingGroup>

    <button className="reset-appearance" type="button" onClick={restoreDefaults}><RotateCcw size={15} /> Restaurar aparência padrão</button>
  </>
}

function DiscordSettingsPanel({
  settings, status, update,
}: {
  settings: LauncherSettings
  status: DiscordPresenceStatus
  update: <K extends keyof LauncherSettings>(key: K, value: LauncherSettings[K]) => void
}) {
  const applicationId = settings.discord.applicationId
  const hasValidId = /^\d{17,20}$/.test(applicationId)
  const statusLabel: Record<DiscordPresenceStatus, string> = {
    disabled: 'Desativado',
    'missing-id': 'Configure o Application ID para conectar.',
    connecting: 'Conectando ao Discord…',
    waiting: 'Discord não detectado; reconexão automática ativa.',
    connected: 'Conectado ao Discord; atividade atualizada.',
  }

  return <SettingGroup title="Discord Rich Presence" description="Mostra a atividade real do launcher no seu perfil do Discord.">
    <label className="form-field">
      <span>APPLICATION ID</span>
      <input
        value={applicationId}
        inputMode="numeric"
        maxLength={20}
        placeholder="ID do aplicativo no Discord Developer Portal"
        aria-describedby="discord-application-id-help"
        onChange={event => {
          const nextApplicationId = event.target.value
          update('discord', {
            ...settings.discord,
            applicationId: nextApplicationId,
            richPresenceEnabled: /^\d{17,20}$/.test(nextApplicationId) && settings.discord.richPresenceEnabled,
          })
        }}
      />
      <small id="discord-application-id-help">Discord Developer Portal → sua aplicação → General Information → Application ID. É um identificador público, não um token.</small>
    </label>
    <ToggleRow
      title="Ativar Rich Presence"
      description={hasValidId ? 'O Discord precisa estar aberto; o launcher tentará reconectar automaticamente.' : 'Informe um Application ID válido antes de ativar.'}
      value={settings.discord.richPresenceEnabled && hasValidId}
      disabled={!hasValidId}
      onChange={value => update('discord', { ...settings.discord, richPresenceEnabled: value })}
    />
    <div className="notice-strip discord-status" role="status">{statusLabel[status]}</div>
  </SettingGroup>
}

function AccessibilitySettings({
  draft, updateAppearance,
}: {
  draft: LauncherSettings
  updateAppearance: (value: Partial<AppearanceSettings>) => void
}) {
  return <>
    <SettingGroup title="Movimento" description="Ajuste transições e animações para seu conforto.">
      <ToggleRow title="Reduzir movimento" description="Desativa animações e movimentos decorativos. A preferência do sistema operacional também é respeitada." value={draft.appearance.reduceMotion} onChange={value => updateAppearance({ reduceMotion: value })} />
      <ToggleRow title="Permitir animações" description="Ative para usar transições discretas quando o movimento reduzido estiver desligado." value={draft.appearance.animationsEnabled} onChange={value => updateAppearance({ animationsEnabled: value })} />
    </SettingGroup>
    <div className="notice-strip"><ShieldCheck size={15} /><span>O ArkanLauncher também respeita a configuração de movimento reduzido do Windows, macOS ou Linux.</span></div>
  </>
}

function GeneralSettings({
  draft, update,
}: {
  draft: LauncherSettings
  update: <K extends keyof LauncherSettings>(key: K, value: LauncherSettings[K]) => void
}) {
  return <>
    <SettingGroup title="Idioma" description="Idioma da interface. A localização completa será ampliada em futuras versões.">
      <label className="form-field"><span>IDIOMA</span>
        <select value={draft.language} onChange={event => update('language', event.target.value)}>
          <option value="pt-BR">Português (Brasil)</option><option value="en">English</option>
        </select>
      </label>
    </SettingGroup>
    <SettingGroup title="Minecraft" description="Configure onde os arquivos oficiais do jogo e os perfis Java serão mantidos.">
      <label className="form-field"><span>PASTA DO JOGO</span>
        <div className="input-with-button"><input value={draft.gameDirectory} onChange={event => update('gameDirectory', event.target.value)} placeholder="Escolha uma pasta para os dados do jogo" /><button type="button" className="browse-button" title="Seletor de pasta ainda não disponível" aria-label="Seletor de pasta ainda não disponível"><FolderOpen size={16} /></button></div>
      </label>
      <div className="form-grid">
        <label className="form-field"><span>MEMÓRIA <b>{(draft.ramMb / 1024).toFixed(1)} GB</b></span><input type="range" min="1024" max="16384" step="512" value={draft.ramMb} onChange={event => update('ramMb', Number(event.target.value))} /><small>1–16 GB · reserve memória para o sistema operacional.</small></label>
        <label className="form-field"><span>EXECUTÁVEL JAVA</span><input value={draft.javaExecutable} onChange={event => update('javaExecutable', event.target.value)} placeholder="Detecção automática; informe um caminho para substituir" /><small>O launcher verifica a compatibilidade com cada versão. Runtime próprio: gameDirectory/runtime/&lt;versão Java&gt;/bin/java.</small></label>
      </div>
      <label className="form-field"><span>ARGUMENTOS JVM</span><input value={draft.jvmArguments} onChange={event => update('jvmArguments', event.target.value)} placeholder="Argumentos adicionais" /></label>
    </SettingGroup>
    <SettingGroup title="Janela do jogo" description="Opções que serão usadas quando o lançamento do jogo estiver disponível.">
      <div className="form-grid">
        <label className="form-field"><span>LARGURA</span><input type="number" min="640" max="7680" value={draft.resolution.width} onChange={event => update('resolution', { ...draft.resolution, width: Number(event.target.value) })} /></label>
        <label className="form-field"><span>ALTURA</span><input type="number" min="480" max="4320" value={draft.resolution.height} onChange={event => update('resolution', { ...draft.resolution, height: Number(event.target.value) })} /></label>
      </div>
      <ToggleRow title="Tela cheia" description="Preferir tela cheia ao iniciar o jogo." value={draft.fullscreen} onChange={value => update('fullscreen', value)} />
    </SettingGroup>
    <SettingGroup title="Comportamento do launcher" description="Opções adicionais de inicialização e fechamento.">
      <ToggleRow title="Fechar para a bandeja" description="Manter o launcher aberto ao fechar a janela." value={draft.closeToTray} onChange={value => update('closeToTray', value)} />
      <ToggleRow title="Iniciar com o sistema" description="Abrir o launcher ao entrar no dispositivo." value={draft.launchOnStartup} onChange={value => update('launchOnStartup', value)} />
    </SettingGroup>
  </>
}

function SettingsTab({ active, icon, onClick, children }: { active: boolean; icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return <button className={`settings-tab ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onClick}>{icon}{children}</button>
}

function SettingGroup({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <div className="setting-group"><div className="setting-group-heading"><h2>{title}</h2><p>{description}</p></div><div className="setting-group-content">{children}</div></div>
}

function ToggleRow({ title, description, value, onChange, disabled = false }: {
  title: string
  description: string
  value: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  return <div className="setting-row setting-toggle-row"><div><strong>{title}</strong><span>{description}</span></div><button type="button" className={`toggle ${value ? 'on' : ''}`} role="switch" aria-checked={value} disabled={disabled} onClick={() => onChange(!value)}><span /></button></div>
}
