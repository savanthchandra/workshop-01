import { useEffect, useRef } from 'react'
import type { LiveControls } from './RoverModel'

interface Props {
  live: LiveControls
  setLive: (fn: (l: LiveControls) => LiveControls) => void
  maxSpeed: number
  setMaxSpeed: (v: number) => void
  battery: number
}

/** Fake camera feed: perspective floor grid that moves with the controls. */
function Feed({ live }: { live: LiveControls }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef(live)
  liveRef.current = live
  useEffect(() => {
    let raf = 0
    let travel = 0
    let last = performance.now()
    const draw = (now: number) => {
      const c = canvas.current
      const g = c?.getContext('2d')
      if (!c || !g) return
      const dt = (now - last) / 1000
      last = now
      const l = liveRef.current
      travel += l.speed * dt * 3
      const W = c.width
      const H = c.height
      const horizon = H * 0.42 + l.tilt * 2.2
      const shift = -l.pan * 3 - l.steer * 20
      g.fillStyle = '#020a12'
      g.fillRect(0, 0, W, H)
      const sky = g.createLinearGradient(0, 0, 0, horizon)
      sky.addColorStop(0, '#04121f')
      sky.addColorStop(1, '#0b2c40')
      g.fillStyle = sky
      g.fillRect(0, 0, W, horizon)
      // floor grid in perspective
      g.strokeStyle = 'rgba(63,224,255,.35)'
      g.lineWidth = 1
      for (let i = -12; i <= 12; i++) {
        g.beginPath()
        g.moveTo(W / 2 + shift, horizon)
        g.lineTo(W / 2 + shift + i * 90, H)
        g.stroke()
      }
      for (let k = 0; k < 14; k++) {
        const d = ((k + (travel % 1) + 1) % 14) + 0.3
        const y = horizon + (H - horizon) * (1 / (14.3 - d)) * 1.4
        if (y > H) continue
        g.globalAlpha = Math.min(1, (y - horizon) / 60)
        g.beginPath()
        g.moveTo(0, y)
        g.lineTo(W, y)
        g.stroke()
      }
      g.globalAlpha = 1
      // a "wall" ahead to give the ultrasonic something to see
      g.fillStyle = 'rgba(63,224,255,.08)'
      g.fillRect(W * 0.62 + shift, horizon - 60, 70, 60)
      g.strokeStyle = 'rgba(63,224,255,.5)'
      g.strokeRect(W * 0.62 + shift, horizon - 60, 70, 60)
      // noise + scanlines
      for (let n = 0; n < 220; n++) {
        g.fillStyle = `rgba(200,240,255,${Math.random() * 0.12})`
        g.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5)
      }
      g.fillStyle = 'rgba(0,0,0,.18)'
      for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1)
      // HUD
      g.strokeStyle = 'rgba(63,224,255,.8)'
      g.beginPath()
      g.arc(W / 2, H / 2, 18, 0, Math.PI * 2)
      g.moveTo(W / 2 - 30, H / 2)
      g.lineTo(W / 2 - 22, H / 2)
      g.moveTo(W / 2 + 22, H / 2)
      g.lineTo(W / 2 + 30, H / 2)
      g.stroke()
      g.font = '11px JetBrains Mono, monospace'
      g.fillStyle = '#ff5470'
      if (Math.floor(now / 600) % 2) g.fillText('● SIM', 10, 18)
      g.fillStyle = '#3fe0ff'
      g.fillText(`PAN ${Math.round(l.pan)}°  TILT ${Math.round(l.tilt)}°`, 10, H - 10)
      g.fillText(`${Math.round(Math.abs(l.speed) * 100)}%`, W - 44, H - 10)
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={canvas} width={360} height={220} className="feed" aria-label="Simulated camera feed" />
}

export function GoLive({ live, setLive, maxSpeed, setMaxSpeed, battery }: Props) {
  // keyboard driving: W/S or ↑/↓ throttle, A/D or ←/→ steer
  const keys = useRef(new Set<string>())
  useEffect(() => {
    const apply = () => {
      const k = keys.current
      const fwd = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0)
      const turn = (k.has('a') || k.has('arrowleft') ? 1 : 0) - (k.has('d') || k.has('arrowright') ? 1 : 0)
      setLive((l) => ({ ...l, speed: fwd * maxSpeed, steer: turn }))
    }
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const k = e.key.toLowerCase()
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault()
        keys.current.add(k)
        apply()
      }
    }
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.key.toLowerCase())
      apply()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      setLive((l) => ({ ...l, speed: 0, steer: 0 }))
    }
  }, [maxSpeed, setLive])

  const hold = (speed: number, steer: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      setLive((l) => ({ ...l, speed: speed * maxSpeed, steer }))
    },
    onPointerUp: () => setLive((l) => ({ ...l, speed: 0, steer: 0 })),
    onPointerCancel: () => setLive((l) => ({ ...l, speed: 0, steer: 0 })),
  })

  return (
    <div className="golive">
      <div className="link-row">
        <span className="dot amber" />
        <span className="mono amber">SIMULATED LINK</span>
        <span className="mono dim">Pi 3B+ not connected</span>
      </div>
      <Feed live={live} />

      <div className="drive">
        <div className="pad">
          <button {...hold(1, 1)} aria-label="Forward left">↖</button>
          <button {...hold(1, 0)} aria-label="Forward">▲</button>
          <button {...hold(1, -1)} aria-label="Forward right">↗</button>
          <button {...hold(0, 1)} aria-label="Steer left">◀</button>
          <button className="stop" onClick={() => setLive((l) => ({ ...l, speed: 0, steer: 0 }))} aria-label="Stop">
            ■
          </button>
          <button {...hold(0, -1)} aria-label="Steer right">▶</button>
          <button {...hold(-1, 1)} aria-label="Reverse left">↙</button>
          <button {...hold(-1, 0)} aria-label="Reverse">▼</button>
          <button {...hold(-1, -1)} aria-label="Reverse right">↘</button>
        </div>
        <div className="gauges">
          <div className="gauge">
            <span className="label">Speed</span>
            <b className="c">{Math.round(Math.abs(live.speed) * 100)}%</b>
          </div>
          <div className="gauge">
            <span className="label">Battery</span>
            <b className={battery < 25 ? 'red' : 'green'}>{battery.toFixed(0)}%</b>
            <div className="bar">
              <div style={{ width: `${battery}%` }} />
            </div>
          </div>
          <div className="mono dim" style={{ fontSize: 10 }}>W A S D / arrows</div>
        </div>
      </div>

      <label className="sim-slider">
        <span>
          MAX SPEED <b>{Math.round(maxSpeed * 100)}%</b>
        </span>
        <input type="range" min={0.1} max={1} step={0.05} value={maxSpeed} onChange={(e) => setMaxSpeed(Number(e.target.value))} />
      </label>
      <label className="sim-slider">
        <span>
          HEAD PAN <b>{Math.round(live.pan)}°</b>
        </span>
        <input type="range" min={-80} max={80} value={live.pan} onChange={(e) => setLive((l) => ({ ...l, pan: Number(e.target.value) }))} />
      </label>
      <label className="sim-slider">
        <span>
          HEAD TILT <b>{Math.round(live.tilt)}°</b>
        </span>
        <input type="range" min={-30} max={40} value={live.tilt} onChange={(e) => setLive((l) => ({ ...l, tilt: Number(e.target.value) }))} />
      </label>
      <div className="led-row">
        <span className="label" style={{ margin: 0 }}>Rear LEDs</span>
        {[
          { hex: '#ff3355', name: 'Red' },
          { hex: '#3dffa8', name: 'Green' },
          { hex: '#3fe0ff', name: 'Cyan' },
          { hex: '#b46bff', name: 'Violet' },
          { hex: '#ffb547', name: 'Amber' },
          { hex: '#111111', name: 'Off' },
        ].map(({ hex, name }) => (
          <button
            key={hex}
            className={`swatch ${live.led === hex ? 'on' : ''}`}
            style={{ background: hex }}
            onClick={() => setLive((l) => ({ ...l, led: hex }))}
            title={name}
            aria-label={name === 'Off' ? 'Rear LEDs off' : `Rear LED colour ${name}`}
          />
        ))}
      </div>
      <p className="golive-note">
        Mock-up for now. When the Pi 3B+ arrives, the rover runs its own control server on your Wi-Fi and this panel drives the real car and shows the real camera.
      </p>
    </div>
  )
}
