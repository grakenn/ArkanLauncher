import { Boxes, ExternalLink, Search } from 'lucide-react'

export function ModsPage() {
  return <div className="page inner-page">
    <div className="page-intro"><div className="eyebrow">PERSONALIZE SEU JOGO</div><h1>Mods</h1><p>Explore e gerencie mods de plataformas compatíveis.</p></div>
    <section className="panel mods-panel">
      <div className="mods-toolbar"><div className="search-field"><Search size={16} /><span>Buscar mods</span></div><button className="filter-button" disabled>Todos os loaders <span>⌄</span></button><button className="filter-button" disabled>Todas as versões <span>⌄</span></button></div>
      <div className="empty-panel mods-empty"><div className="empty-icon"><Boxes size={20} /></div><strong>Sua biblioteca está vazia</strong><p>A navegação por Modrinth e CurseForge depende de integrações de API e licenciamento ainda não implementadas.</p><span className="pill">NENHUM MOD INSTALADO</span></div>
    </section>
    <div className="info-grid platform-grid"><article className="info-card"><div className="platform-title"><strong>Modrinth</strong><span className="pill">NÃO CONECTADO</span></div><p>Integração de API e compatibilidade de mods ainda indisponíveis.</p><span className="text-link disabled-link">INTEGRAÇÃO PLANEJADA <ExternalLink size={12} /></span></article><article className="info-card"><div className="platform-title"><strong>CurseForge</strong><span className="pill">NÃO CONECTADO</span></div><p>Depende de credenciais de API e dos termos de distribuição da plataforma.</p><span className="text-link disabled-link">INTEGRAÇÃO PLANEJADA <ExternalLink size={12} /></span></article></div>
  </div>
}
