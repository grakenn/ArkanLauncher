import { useEffect, useState } from 'react'
import { Maximize2, Minus, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Square, X } from 'lucide-react'
import logo from '../../assets/icons/arkan/arkan516.png'

interface TopbarProps {
  sidebarVisible: boolean
  profileRailVisible: boolean
  onToggleSidebar: () => void
  onToggleProfileRail: () => void
}

export function Topbar({ sidebarVisible, profileRailVisible, onToggleSidebar, onToggleProfileRail }: TopbarProps) {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.arkan.window.isMaximized().then(setMaximized)
    return window.arkan.window.onMaximizedChange(setMaximized)
  }, [])

  return (
    <header className="topbar">
      <div className="titlebar-brand">
        <img src={logo} alt="" />
        <span>Arkan<strong>Launcher</strong></span>
      </div>
      <div className="topbar-actions">
        <div className="layout-controls" aria-label="Exibir barras laterais">
          <button type="button" aria-label={sidebarVisible ? 'Ocultar barra lateral esquerda' : 'Mostrar barra lateral esquerda'}
            title={sidebarVisible ? 'Ocultar navegação' : 'Mostrar navegação'} onClick={onToggleSidebar}>
            {sidebarVisible ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>
          <button type="button" aria-label={profileRailVisible ? 'Ocultar barra lateral direita' : 'Mostrar barra lateral direita'}
            title={profileRailVisible ? 'Ocultar perfil e configurações' : 'Mostrar perfil e configurações'}
            onClick={onToggleProfileRail}>
            {profileRailVisible ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          </button>
        </div>
        <div className="window-controls" aria-label="Controles da janela">
        <button type="button" aria-label="Minimizar" title="Minimizar" onClick={() => window.arkan.window.minimize()}><Minus size={15} /></button>
        <button type="button" aria-label={maximized ? 'Restaurar' : 'Maximizar'} title={maximized ? 'Restaurar' : 'Maximizar'} onClick={() => window.arkan.window.toggleMaximize()}>
          {maximized ? <Square size={12} /> : <Maximize2 size={13} />}
        </button>
        <button type="button" className="window-close" aria-label="Fechar" title="Fechar" onClick={() => window.arkan.window.close()}><X size={16} /></button>
        </div>
      </div>
    </header>
  )
}
