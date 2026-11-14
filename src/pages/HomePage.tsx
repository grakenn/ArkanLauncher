import { ArrowDownToLine, ArrowRight, ArrowUpRight, Check, CirclePlay, Cpu, Gamepad2, Sparkles } from 'lucide-react'
import type { PageId } from '../components/Sidebar'
import type { MinecraftAccount } from '../types/launcher'

interface HomePageProps {
  onPlay: () => void
  onNavigate: (page: PageId) => void
  playBusy: boolean
  playError: string
  clientActive: boolean
  account: MinecraftAccount | null
}

export function HomePage({ onPlay, onNavigate, playBusy, playError, clientActive, account }: HomePageProps) {
  return (
    <div className="page home-page">
      <div className="welcome-row">
        <div><div className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT ADVENTURE STARTS HERE</div>
          <h1>{account ? <>Welcome back, <span>{account.username}.</span></> : <>Welcome to <span>Arkan.</span></>}</h1>
          <p className="subheading">Your worlds, your way. Everything you need to play.</p>
        </div>
        <div className="welcome-meta"><span className="live-dot" /> ARKAN ACCOUNTS <span className="meta-divider" /> BUILD 0.2.0</div>
      </div>

      <section className="hero-card">
        <div className="hero-glow" />
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="art-cube cube-back" /><div className="art-cube cube-main"><span>A</span></div>
          <div className="art-cube cube-front" />
          <div className="art-spark spark-one">✦</div><div className="art-spark spark-two">✧</div>
        </div>
        <div className="hero-content">
          <div className="hero-kicker"><span className="kicker-icon"><Sparkles size={13} /></span> MADE FOR YOUR NEXT WORLD</div>
          <h2>Make every<br />world <em>yours.</em></h2>
          <p>A home for your Minecraft adventures.<br />Built for the way you play.</p>
          <div className="hero-actions">
            <button className="button button-primary hero-cta" onClick={onPlay} disabled={playBusy}>
              {playBusy ? <span className="spinner" /> : <CirclePlay size={18} />}
              {playBusy ? 'CHECKING…' : 'PLAY MINECRAFT'} <ArrowRight size={16} className="button-arrow" />
            </button>
            <div className="hero-version"><span className="version-caption">SELECTED EDITION</span><span className="version-value"><Gamepad2 size={14} /> Java Edition</span></div>
          </div>
          {playError && <div className="inline-error" role="alert">{playError}</div>}
        </div>
        <div className="hero-footer"><span className="hero-state"><span><span className={`status-dot ${account ? '' : 'status-muted'}`} /> {account ? `${account.username} • Java ${account.javaOwned ? 'verified' : 'not owned'}` : 'No Java account selected'}</span><span><span className="status-dot status-muted" /> Version/profile: not configured</span></span><button className="hero-footer-link" onClick={() => onNavigate('java')}>GET STARTED <ArrowUpRight size={12} /></button></div>
      </section>

      <div className="section-heading">
        <div><div className="eyebrow">YOUR SPACE</div><h2>Ready when you are</h2></div>
        <span className="section-caption">PERSONALIZE YOUR EXPERIENCE</span>
      </div>
      <div className="feature-grid">
        <article className="feature-card arkan-feature">
          <div className="feature-icon purple-icon"><Sparkles size={19} /></div>
          <div className="feature-tag">COMING TO LIFE</div>
          <h3>Arkan Client</h3><p>Your personalized Minecraft setup starts here. Configure a client profile for your next session.</p>
          <div className="feature-bottom"><span className="feature-status"><span className={`status-dot ${clientActive ? '' : 'status-muted'}`} /> {clientActive ? 'Preference enabled' : 'Not activated'}</span><button className="text-link" onClick={() => onNavigate('arkan')}>EXPLORE <ArrowRight size={13} /></button></div>
        </article>
        <article className="feature-card">
          <div className="feature-icon"><Cpu size={19} /></div>
          <div className="feature-tag">MAKE IT YOURS</div>
          <h3>Your game, your rules</h3><p>Choose your game directory, memory, Java runtime and more in settings.</p>
          <button className="text-link" onClick={() => onNavigate('settings')}>CONFIGURE SETTINGS <ArrowRight size={13} /></button>
        </article>
        <article className="feature-card news-card">
          <div className="feature-icon news-icon"><ArrowDownToLine size={19} /></div>
          <div className="feature-tag">THE FOUNDATION</div>
          <h3>Built for what's next</h3><p>Version discovery is ready. Install management and profile support are on the roadmap.</p>
          <div className="feature-bottom"><span className="feature-status"><Check size={13} /> Connected to official metadata</span></div>
        </article>
      </div>
      <div className="home-footnote"><span><span className="status-dot status-muted" /> No recent profiles yet</span><span>Sign in and configure a game to get started.</span></div>
    </div>
  )
}
