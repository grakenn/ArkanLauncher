import { Boxes, ExternalLink, Search } from 'lucide-react'

export function ModsPage() {
  return <div className="page inner-page">
    <div className="page-intro"><div className="eyebrow">PERSONALIZE YOUR GAME</div><h1>Mods</h1><p>Discover and manage mods from supported platforms.</p></div>
    <section className="panel mods-panel">
      <div className="mods-toolbar"><div className="search-field"><Search size={16} /><span>Search mods</span></div><button className="filter-button" disabled>All loaders <span>⌄</span></button><button className="filter-button" disabled>All versions <span>⌄</span></button></div>
      <div className="empty-panel mods-empty"><div className="empty-icon"><Boxes size={20} /></div><strong>Your mod library is empty</strong><p>Modrinth and CurseForge browsing will be available after API and licensing integrations are implemented.</p><span className="pill">NO MODS INSTALLED</span></div>
    </section>
    <div className="info-grid platform-grid"><article className="info-card"><div className="platform-title"><strong>Modrinth</strong><span className="pill">NOT CONNECTED</span></div><p>API integration and mod compatibility checks are not available yet.</p><span className="text-link disabled-link">INTEGRATION PLANNED <ExternalLink size={12} /></span></article><article className="info-card"><div className="platform-title"><strong>CurseForge</strong><span className="pill">NOT CONNECTED</span></div><p>Requires API credentials and compliance with platform distribution terms.</p><span className="text-link disabled-link">INTEGRATION PLANNED <ExternalLink size={12} /></span></article></div>
  </div>
}
