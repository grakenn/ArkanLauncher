import { Bell, ChevronDown, CircleUserRound, Settings2 } from 'lucide-react'
import type { PageId } from './Sidebar'
import type { MinecraftAccount } from '../types/launcher'

interface TopbarProps {
  onNavigate: (page: PageId) => void
  account: MinecraftAccount | null
}

export function Topbar({ onNavigate, account }: TopbarProps) {
  return (
    <header className="topbar">
      <div className="breadcrumb"><span>ARKAN</span><i>/</i><strong>GAME CENTER</strong></div>
      <div className="topbar-actions">
        <button className="icon-button notification-button" aria-label="Notifications" title="No new notifications">
          <Bell size={18} /><span className="notification-dot" />
        </button>
        <button className="topbar-account" onClick={() => onNavigate('accounts')}>
          <div className="avatar avatar-top">{account?.skinUrl ? <img src={account.skinUrl} alt="" /> : <CircleUserRound size={17} />}</div>
          <span>{account?.username ?? 'Sign in'}</span><ChevronDown size={14} className="muted-icon" />
        </button>
        <button className="icon-button top-settings" aria-label="Settings" onClick={() => onNavigate('settings')}><Settings2 size={19} /></button>
      </div>
    </header>
  )
}
