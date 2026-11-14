import {
  Blocks, Boxes, ChevronDown, CircleUserRound, Gamepad2, House, Settings2, Shield,
} from 'lucide-react'

export type PageId = 'home' | 'java' | 'bedrock' | 'arkan' | 'mods' | 'accounts' | 'settings'

const navigation: Array<{ id: PageId; label: string; icon: typeof House }> = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'java', label: 'Minecraft Java', icon: Gamepad2 },
  { id: 'bedrock', label: 'Minecraft Bedrock', icon: Blocks },
  { id: 'arkan', label: 'Arkan Client', icon: Shield },
  { id: 'mods', label: 'Mods', icon: Boxes },
]

interface SidebarProps {
  activePage: PageId
  onNavigate: (page: PageId) => void
}

export function Sidebar({ activePage, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar">
      <button className="brand" onClick={() => onNavigate('home')} aria-label="ArkanLauncher home">
        <span className="brand-mark"><span>A</span></span>
        <span className="brand-copy"><strong>ARKAN</strong><small>LAUNCHER</small></span>
      </button>

      <div className="sidebar-label">LIBRARY</div>
      <nav className="nav-list" aria-label="Main navigation">
        {navigation.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav-item ${activePage === id ? 'active' : ''}`} onClick={() => onNavigate(id)}>
            <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
            {id === 'arkan' && <span className="nav-dot" />}
          </button>
        ))}
      </nav>

      <div className="sidebar-label sidebar-label-account">ACCOUNT</div>
      <nav className="nav-list">
        <button className={`nav-item ${activePage === 'accounts' ? 'active' : ''}`} onClick={() => onNavigate('accounts')}>
          <CircleUserRound size={18} strokeWidth={1.8} /><span>Accounts</span>
        </button>
        <button className={`nav-item ${activePage === 'settings' ? 'active' : ''}`} onClick={() => onNavigate('settings')}>
          <Settings2 size={18} strokeWidth={1.8} /><span>Settings</span>
        </button>
      </nav>

      <div className="sidebar-bottom">
        <div className="account-chip">
          <div className="avatar avatar-small"><CircleUserRound size={19} /></div>
          <div className="account-info"><strong>Not signed in</strong><span>Microsoft account</span></div>
          <ChevronDown size={15} className="muted-icon" />
        </div>
        <div className="sidebar-version"><span className="status-dot" /> Foundation preview <span>v0.2.0</span></div>
      </div>
    </aside>
  )
}
