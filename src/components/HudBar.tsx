import { useEffect, useState } from 'react'
import { sfx } from '../lib/sfx'
import { useLab } from '../store/useLab'
import { ZONES, type ZoneId } from '../zones'

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function HudBar({
  zone,
  onNav,
  onReplay,
  onCredits,
  onShortcuts,
}: {
  zone: ZoneId
  onNav: (z: ZoneId) => void
  onReplay: () => void
  onCredits: () => void
  onShortcuts: () => void
}) {
  const now = useClock()
  const soundOn = useLab((s) => s.soundOn)
  const toggleSound = useLab((s) => s.toggleSound)
  const [menu, setMenu] = useState(false)

  const date = now.toLocaleDateString('en-GB').replace(/\//g, '.')
  const time = now.toLocaleTimeString('en-GB', { hour12: false })

  const toggle = () => {
    if (soundOn) sfx.humOff()
    toggleSound()
    if (!soundOn) {
      // state updates synchronously in zustand, so sfx sees the new value
      sfx.confirm()
      sfx.humOn()
    }
  }

  return (
    <header className="hud">
      <button className="hud-logo" onClick={() => onNav('hub')} aria-label="Go to hub">
        WORKSHOP<span className="dim"> //</span> 01
      </button>

      <nav className="hud-nav" aria-label="Zones">
        {ZONES.map((z) => (
          <a
            key={z.id}
            href={`#${z.id}`}
            className={`${zone === z.id ? 'on' : ''} ${z.layer ? 'locked' : ''}`}
            onClick={(e) => {
              e.preventDefault()
              onNav(z.id)
            }}
            onMouseEnter={sfx.hover}
            aria-current={zone === z.id ? 'page' : undefined}
            title={z.layer ? `Unlocks in Layer ${z.layer}` : undefined}
          >
            {z.label}
            {z.layer && <span className="lock">L{z.layer}</span>}
          </a>
        ))}
      </nav>

      <div className="hud-right">
        <span className="clock">
          {date} · <span className="c">{time}</span>
        </span>
        <button className="icon-btn" onClick={onShortcuts} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
          ?
        </button>
        <button className="icon-btn" onClick={onCredits} title="Credits & licences" aria-label="Credits and licences">
          ⓘ
        </button>
        <button className="icon-btn" onClick={onReplay} title="Replay boot intro">
          ⟲ INTRO
        </button>
        <button className={`icon-btn ${soundOn ? 'on' : ''}`} onClick={toggle} aria-pressed={soundOn} title="Sound effects">
          {soundOn ? '🔊 ON' : '🔈 OFF'}
        </button>
        <span style={{ position: 'relative' }} className="mobile-only">
          <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="Zones menu">
            ☰
          </button>
          {menu && (
            <div className="panel" style={{ position: 'absolute', right: 0, top: 38, padding: 8, minWidth: 190, zIndex: 30 }}>
              {ZONES.map((z) => (
                <button
                  key={z.id}
                  className={`rail-opt ${zone === z.id ? 'on' : ''}`}
                  style={{ fontFamily: 'var(--f-display)', fontSize: 12, letterSpacing: '.15em' }}
                  onClick={() => {
                    setMenu(false)
                    onNav(z.id)
                  }}
                >
                  {z.label}
                  {z.layer && <span className="n">L{z.layer}</span>}
                </button>
              ))}
            </div>
          )}
        </span>
      </div>
    </header>
  )
}
