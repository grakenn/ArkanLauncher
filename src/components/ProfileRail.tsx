import {
  Activity, Accessibility, Bell, CircleUserRound, ExternalLink, Gamepad2, LogIn, LogOut, Palette, PanelRightClose,
  PanelRightOpen, Settings2, UserRound,
} from 'lucide-react'
import { COMMUNITY_LINKS } from '../constants/communityLinks'
import type { MinecraftAccount, MinecraftGameEvent, MinecraftInstallProgress } from '../types/launcher'

interface ProfileRailProps {
  account: MinecraftAccount | null
  busy: boolean
  compact: boolean
  gameEvent: MinecraftGameEvent
  installProgress: MinecraftInstallProgress | null
  notice: string
  onNavigateToAccounts: () => void
  onNavigateToSettings: () => void
  onPersonalize: () => void
  onAccessibility: () => void
  onLogout: () => void
  onToggleCompact: () => void
}

export function ProfileRail({
  account, busy, compact, gameEvent, installProgress, notice, onNavigateToAccounts, onNavigateToSettings,
  onPersonalize, onAccessibility, onLogout, onToggleCompact,
}: ProfileRailProps) {
  const activity = installProgress
    ? `Instalando Minecraft ${installProgress.versionId}`
    : gameEvent.status === 'running' ? `Minecraft ${gameEvent.versionId ?? 'Java'} em execução`
      : gameEvent.status === 'starting' ? 'Iniciando Minecraft Java'
        : gameEvent.status === 'error' ? 'O jogo encontrou um erro'
          : gameEvent.status === 'stopped' ? 'Última sessão encerrada'
            : 'Launcher pronto para jogar'

  return (
    <aside className={`profile-rail ${compact ? 'is-compact' : ''}`} aria-label="Perfil e configurações">
      <div className="rail-header">
        <button type="button" className="rail-size-toggle" onClick={onToggleCompact}
          aria-label={compact ? 'Expandir barra lateral direita' : 'Ativar modo compacto na barra direita'}
          title={compact ? 'Expandir barra lateral' : 'Modo compacto'}>
          {compact ? <PanelRightOpen size={17} /> : <PanelRightClose size={17} />}
        </button>
      </div>
      <div className="rail-profile">
        <button className="rail-profile-summary" onClick={onNavigateToAccounts}>
          <span className="rail-avatar">
            {account?.skinUrl ? <img src={account.skinUrl} alt="" /> : <CircleUserRound size={25} />}
            {account && <span className="rail-account-dot" />}
          </span>
          <strong>{account?.username ?? 'Visitante'}</strong>
          <small>{account ? 'Minecraft Java verificado' : 'Nenhuma conta conectada'}</small>
        </button>
        <button
          className="rail-inline-action"
          disabled={busy}
          aria-label={account ? 'Sair da conta' : 'Conectar conta'}
          title={account ? 'Sair da conta' : 'Conectar conta'}
          onClick={account ? onLogout : onNavigateToAccounts}
        >
          {account ? <LogOut size={14} /> : <LogIn size={14} />}
        </button>
      </div>

      <div className="rail-divider" />
      <section className="rail-status" aria-label="Atividade do launcher">
        <div className="rail-section-heading"><Activity size={14} /><span>ATIVIDADE</span></div>
        <div className="rail-activity"><span className={`status-dot ${gameEvent.status === 'error' ? 'status-error' : ''}`} /><span>{activity}</span></div>
        {installProgress && <progress
          max={installProgress.totalBytes || Math.max(installProgress.totalFiles, 1)}
          value={installProgress.totalBytes
            ? Math.min(installProgress.transferredBytes, installProgress.totalBytes)
            : installProgress.completedFiles}
          aria-label={`Progresso da instalação do Minecraft ${installProgress.versionId}`}
        />}
        <div className="rail-notice">
          <Bell size={13} />
          <span>{notice || 'Nenhum aviso no momento'}</span>
        </div>
      </section>
      <div className="rail-divider" />
      <nav className="rail-nav">
        <button onClick={onNavigateToAccounts} title="Perfil"><UserRound size={17} /><span>Perfil</span></button>
        <button onClick={onNavigateToAccounts} title="Conta"><CircleUserRound size={17} /><span>Conta</span></button>
        <button onClick={onPersonalize} title="Personalizar"><Palette size={17} /><span>Personalizar</span></button>
        <button onClick={onNavigateToSettings} title="Configurações"><Settings2 size={17} /><span>Configurações</span></button>
        <button onClick={onAccessibility} title="Acessibilidade"><Accessibility size={17} /><span>Acessibilidade</span></button>
      </nav>
      <div className="rail-socials" aria-label="Redes sociais da Rede Arkan">
        <span className="rail-section-heading">COMUNIDADE</span>
        <a href={COMMUNITY_LINKS.discord} target="_blank" rel="noreferrer" aria-label="Discord da Rede Arkan" title="Discord">
          <span>Discord</span><ExternalLink size={12} />
        </a>
        <a href={COMMUNITY_LINKS.tiktok} target="_blank" rel="noreferrer" aria-label="TikTok da Rede Arkan" title="TikTok">
          <span>TikTok</span><ExternalLink size={12} />
        </a>
      </div>
    </aside>
  )
}
