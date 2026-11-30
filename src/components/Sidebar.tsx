import {
  Blocks, ChevronDown, ChevronRight, CircleHelp, ExternalLink, Gamepad2, House, Newspaper, PanelLeftClose,
  PanelLeftOpen, Play, Puzzle, Settings2, Shield, ShoppingBag,
} from 'lucide-react'
import logo from '../../assets/icons/arkan/arkan516.png'
import { COMMUNITY_LINKS } from '../constants/communityLinks'

export type PageId = 'home' | 'java' | 'bedrock' | 'arkan' | 'mods' | 'accounts' | 'settings'

interface SidebarProps {
  activePage: PageId
  compact: boolean
  onNavigate: (page: PageId) => void
  onToggleCompact: () => void
}

export function Sidebar({ activePage, compact, onNavigate, onToggleCompact }: SidebarProps) {
  const minecraftActive = activePage === 'java' || activePage === 'bedrock'

  return (
    <aside className={`sidebar ${compact ? 'is-compact' : ''}`} aria-label="Navegação principal">
      <div className="sidebar-brand-row">
        <button type="button" className="sidebar-brand" onClick={() => onNavigate('home')} aria-label="ArkanLauncher — início">
          <img src={logo} alt="" />
          <span><strong>ARKAN</strong><small>LAUNCHER</small></span>
        </button>
        <button type="button" className="rail-size-toggle" onClick={onToggleCompact}
          aria-label={compact ? 'Expandir barra lateral esquerda' : 'Ativar modo compacto na barra esquerda'}
          title={compact ? 'Expandir barra lateral' : 'Modo compacto'}>
          {compact ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      <nav className="nav-list">
        <span className="nav-section-label">JOGAR</span>
        <button
          className={`nav-item ${activePage === 'home' ? 'active' : ''}`}
          onClick={() => onNavigate('home')}
          title="Jogar"
          aria-label="Jogar"
          aria-current={activePage === 'home' ? 'page' : undefined}
        >
          <Play size={18} strokeWidth={1.8} /><span>Jogar</span>
        </button>
        <button
          className={`nav-item ${minecraftActive ? 'active' : ''}`}
          onClick={() => onNavigate('java')}
          title="Minecraft Java"
          aria-label="Minecraft Java"
          aria-current={minecraftActive ? 'page' : undefined}
        >
          <Gamepad2 size={18} strokeWidth={1.8} /><span>Minecraft</span>
          {minecraftActive ? <ChevronDown className="nav-chevron" size={14} /> : <ChevronRight className="nav-chevron" size={14} />}
        </button>
        {minecraftActive && <div className="nav-sublist">
          <button className={`nav-subitem ${activePage === 'java' ? 'active' : ''}`} onClick={() => onNavigate('java')}
            title="Minecraft Java" aria-label="Minecraft Java"><Gamepad2 size={15} /><span>Java Edition</span></button>
          <button className={`nav-subitem ${activePage === 'bedrock' ? 'active' : ''}`} onClick={() => onNavigate('bedrock')}
            title="Minecraft Bedrock" aria-label="Minecraft Bedrock"><Blocks size={15} /><span>Bedrock</span></button>
        </div>}

        <span className="nav-section-label">REDE ARKAN</span>
        <a className="nav-item" href={COMMUNITY_LINKS.website} target="_blank" rel="noreferrer" title="Notícias da Rede Arkan">
          <Newspaper size={18} strokeWidth={1.8} /><span>Notícias</span><ExternalLink className="nav-external" size={13} />
        </a>
        <a className="nav-item" href={COMMUNITY_LINKS.website} target="_blank" rel="noreferrer" title="Loja da Rede Arkan">
          <ShoppingBag size={18} strokeWidth={1.8} /><span>Loja</span><ExternalLink className="nav-external" size={13} />
        </a>
        <button
          className={`nav-item ${activePage === 'arkan' ? 'active' : ''}`}
          onClick={() => onNavigate('arkan')}
          title="Arkan Client"
          aria-label="Arkan Client"
          aria-current={activePage === 'arkan' ? 'page' : undefined}
        >
          <Shield size={18} strokeWidth={1.8} /><span>Arkan Client</span>
        </button>
        <button
          className={`nav-item ${activePage === 'mods' ? 'active' : ''}`}
          onClick={() => onNavigate('mods')}
          title="Mods"
          aria-label="Mods"
          aria-current={activePage === 'mods' ? 'page' : undefined}
        >
          <Puzzle size={18} strokeWidth={1.8} /><span>Mods</span>
        </button>
        <button
          className={`nav-item ${activePage === 'settings' ? 'active' : ''}`}
          onClick={() => onNavigate('settings')}
          title="Configurações"
          aria-label="Configurações"
          aria-current={activePage === 'settings' ? 'page' : undefined}
        >
          <Settings2 size={18} strokeWidth={1.8} /><span>Configurações</span>
        </button>
      </nav>
      <a className="nav-item sidebar-help" href={COMMUNITY_LINKS.discord} target="_blank" rel="noreferrer" title="Ajuda no Discord">
        <CircleHelp size={18} strokeWidth={1.8} /><span>Ajuda no Discord</span><ExternalLink className="nav-external" size={13} />
      </a>
    </aside>
  )
}
