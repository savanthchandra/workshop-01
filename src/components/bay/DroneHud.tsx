import { useEffect, useRef, useState } from 'react'
import { createDroneState, type DroneInput, type DroneState, type FlightMode, type PidConfig } from '../../bay/dronePhysics'
import { sfx } from '../../lib/sfx'

interface Props {
  stateRef: React.MutableRefObject<DroneState>
  inputRef: React.MutableRefObject<DroneInput>
  pid: PidConfig
  setPid: (fn: (p: PidConfig) => PidConfig) => void
}

/** SVG Artificial Horizon (ArduPilot / PX4 style PFD). */
function ArtificialHorizon({ roll, pitch, yaw, alt, vy, armed, mode }: { roll: number; pitch: number; yaw: number; alt: number; vy: number; armed: boolean; mode: FlightMode }) {
  const rollDeg = (roll * 180) / Math.PI
  const pitchDeg = (pitch * 180) / Math.PI
  const hdg = Math.round(((yaw * 180) / Math.PI + 360) % 360)
  const pitchPx = Math.max(-44, Math.min(44, pitchDeg * 2.1))

  return (
    <svg viewBox="0 0 320 170" className="pfd" aria-label="Flight attitude indicator">
      <defs>
        <clipPath id="pfd-clip">
          <rect x="0" y="0" width="320" height="170" rx="8" />
        </clipPath>
      </defs>
      <g clipPath="url(#pfd-clip)">
        {/* Rotating sky & ground */}
        <g transform={`translate(160 85) rotate(${-rollDeg}) translate(0 ${pitchPx})`}>
          <rect x="-260" y="-220" width="520" height="220" fill="#062236" />
          <rect x="-260" y="0" width="520" height="220" fill="#04131c" />
          <line x1="-260" y1="0" x2="260" y2="0" stroke="#3fe0ff" strokeWidth="1.6" />
          {/* Pitch ladder */}
          {[-20, -10, 10, 20].map((deg) => (
            <g key={deg} transform={`translate(0 ${-deg * 2.1})`}>
              <line x1="-28" y1="0" x2="-10" y2="0" stroke="rgba(63,224,255,.55)" strokeWidth="1.2" />
              <line x1="10" y1="0" x2="28" y2="0" stroke="rgba(63,224,255,.55)" strokeWidth="1.2" />
              <text x="34" y="3" fontSize="8" fill="rgba(63,224,255,.65)" fontFamily="JetBrains Mono, monospace">
                {Math.abs(deg)}
              </text>
            </g>
          ))}
        </g>

        {/* Fixed aircraft reticle */}
        <g stroke="#ffb547" strokeWidth="2" fill="none">
          <line x1="118" y1="85" x2="146" y2="85" />
          <line x1="146" y1="85" x2="146" y2="91" />
          <line x1="174" y1="85" x2="202" y2="85" />
          <line x1="174" y1="85" x2="174" y2="91" />
          <circle cx="160" cy="85" r="2.5" fill="#ffb547" />
        </g>

        {/* Top heading + status strip */}
        <rect x="0" y="0" width="320" height="22" fill="rgba(2,8,14,.72)" />
        <text x="10" y="15" fontSize="10" fill={armed ? '#3dffa8' : '#ffb547'} fontFamily="JetBrains Mono, monospace">
          {armed ? '● ARMED' : '○ DISARMED'}
        </text>
        <text x="160" y="15" textAnchor="middle" fontSize="10" fill="#3fe0ff" fontFamily="JetBrains Mono, monospace">
          HDG {String(hdg).padStart(3, '0')}°
        </text>
        <text x="310" y="15" textAnchor="end" fontSize="10" fill="#cfefff" fontFamily="JetBrains Mono, monospace">
          {mode === 'althold' ? 'ALT HOLD' : mode.toUpperCase()}
        </text>

        {/* Bottom telemetry strip */}
        <rect x="0" y="146" width="320" height="24" fill="rgba(2,8,14,.78)" />
        <text x="10" y="162" fontSize="10" fill="#3fe0ff" fontFamily="JetBrains Mono, monospace">
          ALT {alt.toFixed(2)}m
        </text>
        <text x="112" y="162" fontSize="10" fill="#cfefff" fontFamily="JetBrains Mono, monospace">
          VS {vy >= 0 ? '+' : ''}
          {vy.toFixed(1)}m/s
        </text>
        <text x="310" y="162" textAnchor="end" fontSize="10" fill="#5d87a3" fontFamily="JetBrains Mono, monospace">
          R:{rollDeg.toFixed(0)}° P:{pitchDeg.toFixed(0)}°
        </text>
      </g>
    </svg>
  )
}

export function DroneHud({ stateRef, inputRef, pid, setPid }: Props) {
  // Poll live telemetry at ~15 fps for smooth HUD readouts without slowing Three.js
  const [snap, setSnap] = useState<DroneState>(() => ({ ...stateRef.current }))
  const [throttleUi, setThrottleUi] = useState(() => inputRef.current.throttle)
  const keys = useRef(new Set<string>())
  const padInput = useRef({ pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 })

  useEffect(() => {
    const id = setInterval(() => {
      const s = stateRef.current
      setSnap({ ...s, motors: [...s.motors] as [number, number, number, number] })
    }, 66)
    return () => clearInterval(id)
  }, [stateRef])

  // Keyboard flight controls: W/S throttle, A/D yaw, Arrows pitch/roll, Space arm/disarm
  useEffect(() => {
    const sync = () => {
      const k = keys.current
      const pitch = (k.has('arrowup') ? 1 : 0) - (k.has('arrowdown') ? 1 : 0) + padInput.current.pitch
      const roll = (k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0) + padInput.current.roll
      const yaw = (k.has('a') ? 1 : 0) - (k.has('d') ? 1 : 0) + padInput.current.yaw
      const thKey = (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0) + padInput.current.throttleDelta

      inputRef.current.pitch = Math.max(-1, Math.min(1, pitch))
      inputRef.current.roll = Math.max(-1, Math.min(1, roll))
      inputRef.current.yaw = Math.max(-1, Math.min(1, yaw))

      if (stateRef.current.mode === 'althold') {
        inputRef.current.throttle = 0.5 + thKey * 0.45
      } else if (thKey !== 0) {
        const next = Math.max(0, Math.min(1, inputRef.current.throttle + thKey * 0.04))
        inputRef.current.throttle = next
        setThrottleUi(next)
      }
    }

    const tick = setInterval(() => {
      const k = keys.current
      if (stateRef.current.mode !== 'althold' && (k.has('w') || k.has('s') || padInput.current.throttleDelta !== 0)) {
        sync()
      }
    }, 45)

    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      const k = e.key.toLowerCase()
      if (k === ' ') {
        e.preventDefault()
        stateRef.current.armed = !stateRef.current.armed
        sfx.confirm()
        return
      }
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault()
        keys.current.add(k)
        sync()
      }
    }
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if (keys.current.delete(k)) sync()
    }

    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      clearInterval(tick)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      inputRef.current = { throttle: 0.5, pitch: 0, roll: 0, yaw: 0 }
    }
  }, [inputRef, stateRef])

  const setMode = (m: FlightMode) => {
    sfx.click()
    stateRef.current.mode = m
    if (m === 'althold') {
      stateRef.current.targetAlt = stateRef.current.y
      inputRef.current.throttle = 0.5
      setThrottleUi(0.5)
    } else {
      const hover = stateRef.current.y > 0.1 ? 0.54 : 0.15
      inputRef.current.throttle = hover
      setThrottleUi(hover)
    }
  }

  const toggleArm = () => {
    const next = !stateRef.current.armed
    stateRef.current.armed = next
    if (next && stateRef.current.mode === 'althold') {
      stateRef.current.targetAlt = Math.max(stateRef.current.y, 0)
    }
    sfx.confirm()
  }

  const takeoff = () => {
    stateRef.current.armed = true
    stateRef.current.mode = 'althold'
    stateRef.current.targetAlt = 1.6
    inputRef.current.throttle = 0.5
    setThrottleUi(0.5)
    sfx.confirm()
  }

  const land = () => {
    stateRef.current.mode = 'althold'
    stateRef.current.targetAlt = 0
    inputRef.current.throttle = 0.5
    setThrottleUi(0.5)
    sfx.click()
  }

  const reset = () => {
    const fresh = createDroneState()
    Object.assign(stateRef.current, fresh)
    inputRef.current = { throttle: 0.5, pitch: 0, roll: 0, yaw: 0 }
    setThrottleUi(0.5)
    sfx.scan()
  }

  const holdPad = (patch: Partial<typeof padInput.current>) => ({
    onPointerDown: (e: React.PointerEvent) => {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      Object.assign(padInput.current, patch)
      inputRef.current.pitch = padInput.current.pitch
      inputRef.current.roll = padInput.current.roll
      inputRef.current.yaw = padInput.current.yaw
      if (stateRef.current.mode === 'althold' && patch.throttleDelta !== undefined) {
        inputRef.current.throttle = 0.5 + patch.throttleDelta * 0.45
      }
    },
    onPointerUp: () => {
      padInput.current = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 }
      inputRef.current.pitch = 0
      inputRef.current.roll = 0
      inputRef.current.yaw = 0
      if (stateRef.current.mode === 'althold') inputRef.current.throttle = 0.5
    },
    onPointerCancel: () => {
      padInput.current = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 }
      inputRef.current.pitch = 0
      inputRef.current.roll = 0
      inputRef.current.yaw = 0
      if (stateRef.current.mode === 'althold') inputRef.current.throttle = 0.5
    },
  })

  const motorLabels = ['M1 FL', 'M2 FR', 'M3 RL', 'M4 RR']

  return (
    <div className="golive drone-hud">
      <div className="link-row">
        <span className={`dot ${snap.armed ? 'green' : 'amber'}`} />
        <span className={`mono ${snap.armed ? 'green' : 'amber'}`}>{snap.armed ? 'FLIGHT SIM LIVE' : 'STANDBY · DISARMED'}</span>
        <span className="mono dim" style={{ marginLeft: 'auto' }}>
          BAT <b className={snap.battery < 25 ? 'red' : 'green'}>{snap.battery.toFixed(0)}%</b>
        </span>
      </div>

      <ArtificialHorizon roll={snap.roll} pitch={snap.pitch} yaw={snap.yaw} alt={snap.y} vy={snap.vy} armed={snap.armed} mode={snap.mode} />

      {/* Flight Mode selector */}
      <div className="seg drone-modes" role="radiogroup" aria-label="Flight mode">
        {(['stabilize', 'althold', 'acro'] as FlightMode[]).map((m) => (
          <button key={m} role="radio" aria-checked={snap.mode === m} className={snap.mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {m === 'althold' ? 'ALT HOLD' : m.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Quick actions */}
      <div className="drone-actions">
        <button className={`btn ${snap.armed ? 'danger' : 'solid'}`} onClick={toggleArm}>
          {snap.armed ? '■ DISARM' : '⚡ ARM'}
        </button>
        <button className="btn" onClick={takeoff}>
          ▲ TAKEOFF
        </button>
        <button className="btn" onClick={land} disabled={!snap.armed}>
          ▼ LAND
        </button>
        <button className="icon-btn" onClick={reset} title="Reset drone to landing pad">
          ⟲
        </button>
      </div>

      {/* Flight Controls: Left = Climb/Yaw, Right = Pitch/Roll */}
      <div className="drone-sticks">
        <div className="stick-col">
          <span className="label" style={{ margin: 0 }}>Throttle / Yaw</span>
          <div className="pad small">
            <span />
            <button {...holdPad({ throttleDelta: 1 })} aria-label="Climb / Throttle Up">▲</button>
            <span />
            <button {...holdPad({ yaw: 1 })} aria-label="Yaw Left">↶</button>
            <button className="stop" onClick={land} aria-label="Land">■</button>
            <button {...holdPad({ yaw: -1 })} aria-label="Yaw Right">↷</button>
            <span />
            <button {...holdPad({ throttleDelta: -1 })} aria-label="Descend / Throttle Down">▼</button>
            <span />
          </div>
          <span className="mono dim" style={{ fontSize: 10 }}>W S · A D</span>
        </div>
        <div className="stick-col">
          <span className="label" style={{ margin: 0 }}>Pitch / Roll</span>
          <div className="pad small">
            <button {...holdPad({ pitch: 1, roll: -1 })} aria-label="Forward Left">↖</button>
            <button {...holdPad({ pitch: 1 })} aria-label="Pitch Forward">▲</button>
            <button {...holdPad({ pitch: 1, roll: 1 })} aria-label="Forward Right">↗</button>
            <button {...holdPad({ roll: -1 })} aria-label="Roll Left">◀</button>
            <button className="stop" onClick={() => { inputRef.current.pitch = 0; inputRef.current.roll = 0 }} aria-label="Level">◎</button>
            <button {...holdPad({ roll: 1 })} aria-label="Roll Right">▶</button>
            <button {...holdPad({ pitch: -1, roll: -1 })} aria-label="Back Left">↙</button>
            <button {...holdPad({ pitch: -1 })} aria-label="Pitch Back">▼</button>
            <button {...holdPad({ pitch: -1, roll: 1 })} aria-label="Back Right">↘</button>
          </div>
          <span className="mono dim" style={{ fontSize: 10 }}>↑ ↓ ← → · SPACE arm</span>
        </div>
      </div>

      {snap.mode !== 'althold' && (
        <label className="sim-slider">
          <span>
            COLLECTIVE THROTTLE <b>{Math.round(throttleUi * 100)}%</b>
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={throttleUi}
            onChange={(e) => {
              const v = Number(e.target.value)
              setThrottleUi(v)
              inputRef.current.throttle = v
            }}
          />
        </label>
      )}

      {/* 4-Motor Mixer Output */}
      <div className="motor-bars">
        <span className="label" style={{ margin: 0 }}>Motor Mixer (PWM)</span>
        <div className="motor-grid">
          {snap.motors.map((m, i) => (
            <div key={motorLabels[i]} className="motor-cell">
              <div className="motor-track">
                <div style={{ height: `${Math.round(m * 100)}%` }} />
              </div>
              <span className="mono dim">{motorLabels[i]}</span>
              <b className="mono c">{Math.round(m * 100)}%</b>
            </div>
          ))}
        </div>
      </div>

      {/* PID Tuning */}
      <div className="pid-box">
        <span className="label" style={{ margin: 0 }}>PID Controller Tuning</span>
        <label className="sim-slider">
          <span>
            P-GAIN (STIFFNESS) <b>{pid.kp.toFixed(1)}</b>
          </span>
          <input type="range" min={2} max={12} step={0.5} value={pid.kp} onChange={(e) => setPid((p) => ({ ...p, kp: Number(e.target.value) }))} />
        </label>
        <label className="sim-slider">
          <span>
            D-GAIN (DAMPING) <b>{pid.kd.toFixed(1)}</b>
          </span>
          <input type="range" min={0.4} max={3.5} step={0.1} value={pid.kd} onChange={(e) => setPid((p) => ({ ...p, kd: Number(e.target.value) }))} />
        </label>
        <label className="sim-slider">
          <span>
            MAX TILT ANGLE <b>{pid.maxTiltDeg}°</b>
          </span>
          <input type="range" min={10} max={35} step={1} value={pid.maxTiltDeg} onChange={(e) => setPid((p) => ({ ...p, maxTiltDeg: Number(e.target.value) }))} />
        </label>
      </div>
    </div>
  )
}
