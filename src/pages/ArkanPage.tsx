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
    try { await onSave(next); setSaved('Preferências do cliente salvas.') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar as preferências do cliente.') }
  }

  return <div className="page inner-page">
    <section className="panel client-panel">
      <div className="client-panel-art"><div className="client-emblem"><span>A</span></div><div><span className="eyebrow">PERFIL DO CLIENTE</span><h2>Arkan Client</h2><p>As integrações do cliente ainda estão em desenvolvimento.</p></div></div>
      <div className="panel-divider" />
      <div className="setting-row"><div><strong>Preferência do Arkan Client</strong><span>A opção é salva localmente; não instala nem ativa mods.</span></div><button className={`toggle ${settings.clientActive ? 'on' : ''}`} role="switch" aria-checked={settings.clientActive} aria-label="Ativar preferência do Arkan Client" onClick={() => void update({ ...settings, clientActive: !settings.clientActive })}><span /></button></div>
      <div className="panel-divider" />
      <div className="setting-row"><div><strong>Mod loader</strong><span>Preferência para compatibilidade futura.</span></div><label className="select-wrap"><select value={settings.clientLoader} onChange={event => void update({ ...settings, clientLoader: event.target.value as LauncherSettings['clientLoader'] })}><option>Fabric</option><option>Forge</option><option>NeoForge</option><option>Quilt</option></select><ChevronDown size={14} /></label></div>
      <div className="panel-divider" />
      <div className="setting-row"><div><strong>Perfil do jogador</strong><span>{account ? `Conta Java verificada: ${account.username}. Perfis de jogo ainda não estão disponíveis.` : 'Nenhuma conta Minecraft conectada.'}</span></div><span className="pill">{account ? 'CONTA VERIFICADA' : 'VISITANTE'}</span></div>
    </section>
    {error && <div className="inline-error" role="alert">{error}</div>}
    {saved && <div className="inline-success" role="status">{saved}</div>}
    <div className="section-heading compact-heading"><div><div className="eyebrow">SEU CLIENTE</div><h2>Visão geral dos mods</h2></div><span className="section-caption">NENHUM MOD CONFIGURADO</span></div>
    <div className="empty-panel"><div className="empty-icon"><Sparkles size={19} /></div><strong>Sua coleção começa aqui</strong><p>Instalação, ativação e verificação de compatibilidade de mods ainda não estão disponíveis.</p><button className="button button-secondary" disabled><Plus size={15} /> ADICIONAR MODS <CircleHelp size={13} /></button></div>
    <div className="notice-strip"><Sparkles size={15} /><span>As preferências de ativação e loader são salvas localmente. A integração real do cliente ainda não está disponível.</span></div>
  </div>
}
