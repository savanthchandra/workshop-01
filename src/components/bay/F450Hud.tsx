import { useEffect, useRef, useState } from 'react'
import { createF450State, HOME_LAT, HOME_LON, MISSIONS, type F450Input, type F450Mode, type F450State } from '../../bay/f450Physics'
import { sfx } from '../../lib/sfx'

interface Props {
  stateRef: React.MutableRefObject<F450State>
  inputRef: React.MutableRefObject<F450Input>
  onMissionSync: (wpIndex: number, missionKey: string) => void
}

function GcsHorizon({ s }: { s: F450State }) {
  const rollDeg = (s.roll * 180) / Math.PI
  const pitchDeg = (s.pitch * 180) / Math.PI
  const hdg = Math.round(((s.yaw * 180) / Math.PI + 360) % 360)
  const pitchPx = Math.max(-42, Math.min(42, pitchDeg * 2.1))
  const gs = Math.hypot(s.vx, s.vz)
  const distHome = Math.hypot(s.x, s.z)

  return (
    <svg viewBox="0 0 320 170" className="pfd" aria-label="ArduPilot / PX4 attitude and GPS HUD">
      <defs>
        <clipPath id="gcs-clip">
          <rect x="0" y="0" width="320" height="170" rx="8" />
        </clipPath>
      </defs>
      <g clipPath="url(#gcs-clip)">
        <g transform={`translate(160 85) rotate(${-rollDeg}) translate(0 ${pitchPx})`}>
          <rect x="-260" y="-220" width="520" height="220" fill="#062338" />
          <rect x="-260" y="0" width="520" height="220" fill="#05161f" />
          <line x1="-260" y1="0" x2="260" y2="0" stroke="#3fe0ff" strokeWidth="1.6" />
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

        <g stroke="#ffb547" strokeWidth="2" fill="none">
          <line x1="118" y1="85" x2="146" y2="85" />
          <line x1="146" y1="85" x2="146" y2="91" />
          <line x1="174" y1="85" x2="202" y2="85" />
          <line x1="174" y1="85" x2="174" y2="91" />
          <circle cx="160" cy="85" r="2.5" fill="#ffb547" />
        </g>

        <rect x="0" y="0" width="320" height="22" fill="rgba(2,8,14,.76)" />
        <text x="10" y="15" fontSize="10" fill={s.armed ? '#3dffa8' : '#ffb547'} fontFamily="JetBrains Mono, monospace">
          {s.armed ? '● ARMED' : '○ DISARMED'}
        </text>
        <text x="160" y="15" textAnchor="middle" fontSize="10" fill="#3fe0ff" fontFamily="JetBrains Mono, monospace">
          HDG {String(hdg).padStart(3, '0')}°
        </text>
        <text x="310" y="15" textAnchor="end" fontSize="10" fill="#cfefff" fontFamily="JetBrains Mono, monospace">
          {s.mode.toUpperCase()}
        </text>

        <rect x="0" y="146" width="320" height="24" fill="rgba(2,8,14,.8)" />
        <text x="10" y="162" fontSize="10" fill="#3fe0ff" fontFamily="JetBrains Mono, monospace">
          ALT {s.y.toFixed(1)}m
        </text>
        <text x="96" y="162" fontSize="10" fill="#3dffa8" fontFamily="JetBrains Mono, monospace">
          GS {gs.toFixed(1)}m/s
        </text>
        <text x="190" y="162" fontSize="10" fill="#ffb547" fontFamily="JetBrains Mono, monospace">
          HOME {distHome.toFixed(1)}m
        </text>
        <text x="310" y="162" textAnchor="end" fontSize="10" fill="#5d87a3" fontFamily="JetBrains Mono, monospace">
          3D FIX
        </text>
      </g>
    </svg>
  )
}

export function F450Hud({ stateRef, inputRef, onMissionSync }: Props) {
  const [snap, setSnap] = useState<F450State>(() => ({ ...stateRef.current }))
  const [throttleUi, setThrottleUi] = useState(0.5)
  const keys = useRef(new Set<string>())
  const padInput = useRef({ pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 })
  const lastSyncedWp = useRef(-1)

  useEffect(() => {
    const id = setInterval(() => {
      const s = stateRef.current
      setSnap({ ...s, motors: [...s.motors] as [number, number, number, number] })
      if (s.wpIndex !== lastSyncedWp.current) {
        lastSyncedWp.current = s.wpIndex
        onMissionSync(s.wpIndex, s.missionName)
      }
    }, 66)
    return () => clearInterval(id)
  }, [stateRef, onMissionSync])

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

      if (stateRef.current.mode === 'loiter') {
        inputRef.current.throttle = 0.5 + thKey * 0.45
      } else if (stateRef.current.mode === 'stabilize' && thKey !== 0) {
        const next = Math.max(0, Math.min(1, inputRef.current.throttle + thKey * 0.04))
        inputRef.current.throttle = next
        setThrottleUi(next)
      }
    }

    const tick = setInterval(() => {
      const k = keys.current
      if (stateRef.current.mode === 'stabilize' && (k.has('w') || k.has('s') || padInput.current.throttleDelta !== 0)) sync()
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
      if (keys.current.delete(e.key.toLowerCase())) sync()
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

  const setMode = (m: F450Mode) => {
    sfx.click()
    const s = stateRef.current
    s.mode = m
    if (m === 'loiter') {
      s.targetX = s.x
      s.targetY = s.y
      s.targetZ = s.z
      inputRef.current.throttle = 0.5
      setThrottleUi(0.5)
    } else if (m === 'rtl') {
      s.rtlPhase = 'climb'
    } else if (m === 'stabilize') {
      const hover = s.y > 0.1 ? 0.52 : 0.15
      inputRef.current.throttle = hover
      setThrottleUi(hover)
    }
  }

  const pickMission = (key: string) => {
    sfx.click()
    const m = MISSIONS[key]
    if (!m) return
    stateRef.current.missionName = key
    stateRef.current.waypoints = m.waypoints
    stateRef.current.wpIndex = 0
    onMissionSync(0, key)
  }

  const takeoff = () => {
    const s = stateRef.current
    s.armed = true
    s.mode = 'loiter'
    s.targetX = s.x
    s.targetZ = s.z
    s.targetY = 2.0
    inputRef.current.throttle = 0.5
    setThrottleUi(0.5)
    sfx.confirm()
  }

  const runMission = () => {
    const s = stateRef.current
    s.armed = true
    s.mode = 'auto'
    sfx.confirm()
  }

  const triggerRtl = () => {
    const s = stateRef.current
    if (!s.armed) return
    s.mode = 'rtl'
    s.rtlPhase = 'climb'
    sfx.confirm()
  }

  const reset = () => {
    const fresh = createF450State()
    fresh.missionName = stateRef.current.missionName
    fresh.waypoints = stateRef.current.waypoints
    Object.assign(stateRef.current, fresh)
    inputRef.current = { throttle: 0.5, pitch: 0, roll: 0, yaw: 0 }
    setThrottleUi(0.5)
    onMissionSync(0, fresh.missionName)
    sfx.scan()
  }

  const holdPad = (patch: Partial<typeof padInput.current>) => ({
    onPointerDown: (e: React.PointerEvent) => {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      if (stateRef.current.mode === 'auto' || stateRef.current.mode === 'rtl') {
        setMode('loiter')
      }
      Object.assign(padInput.current, patch)
      inputRef.current.pitch = padInput.current.pitch
      inputRef.current.roll = padInput.current.roll
      inputRef.current.yaw = padInput.current.yaw
      if (stateRef.current.mode === 'loiter' && patch.throttleDelta !== undefined) {
        inputRef.current.throttle = 0.5 + patch.throttleDelta * 0.45
      }
    },
    onPointerUp: () => {
      padInput.current = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 }
      inputRef.current.pitch = 0
      inputRef.current.roll = 0
      inputRef.current.yaw = 0
      if (stateRef.current.mode === 'loiter') inputRef.current.throttle = 0.5
    },
    onPointerCancel: () => {
      padInput.current = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 }
      inputRef.current.pitch = 0
      inputRef.current.roll = 0
      inputRef.current.yaw = 0
      if (stateRef.current.mode === 'loiter') inputRef.current.throttle = 0.5
    },
  })

  const lat = (HOME_LAT + snap.x * 0.00008).toFixed(5)
  const lon = (HOME_LON + snap.z * 0.00009).toFixed(5)
  const motorLabels = ['M1 FL', 'M2 FR', 'M3 RL', 'M4 RR']

  return (
    <div className="golive drone-hud">
      <div className="link-row">
        <span className={`dot ${snap.armed ? 'green' : 'amber'}`} />
        <span className="mono c">MAVLINK · SAT {snap.sats}</span>
        <span className="mono dim" style={{ marginLeft: 'auto' }}>
          <b className={snap.voltage < 11.1 ? 'red' : 'green'}>{snap.voltage.toFixed(1)}V</b> · {snap.currentA.toFixed(1)}A
        </span>
      </div>

      <GcsHorizon s={snap} />

      {/* ArduPilot / PX4 Flight Mode selector */}
      <div className="seg drone-modes" role="radiogroup" aria-label="Autopilot flight mode">
        {(['loiter', 'auto', 'rtl', 'stabilize'] as F450Mode[]).map((m) => (
          <button key={m} role="radio" aria-checked={snap.mode === m} className={snap.mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {m.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Quick Autopilot Actions */}
      <div className="drone-actions">
        <button className="btn solid" onClick={runMission}>
          ▶ AUTO
        </button>
        <button className="btn" onClick={takeoff}>
          ▲ HOVER
        </button>
        <button className="btn danger" onClick={triggerRtl} disabled={!snap.armed}>
          ⌂ RTL
        </button>
        <button className="icon-btn" onClick={reset} title="Reset F450 to launch pad">
          ⟲
        </button>
      </div>

      {/* Mission Planner Box */}
      <div className="pid-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="label" style={{ margin: 0 }}>GPS Mission Planner</span>
          <span className="mono c" style={{ fontSize: 10 }}>
            {snap.mode === 'auto' ? `TARGET WP${(snap.wpIndex % snap.waypoints.length) + 1}/${snap.waypoints.length}` : snap.mode === 'rtl' ? `RTL · ${snap.rtlPhase.toUpperCase()}` : `${snap.waypoints.length} WAYPOINTS`}
          </span>
        </div>
        <div className="seg drone-modes">
          {Object.entries(MISSIONS).map(([key, m]) => (
            <button key={key} className={snap.missionName === key ? 'on' : ''} onClick={() => pickMission(key)}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="mono dim" style={{ fontSize: 10, display: 'flex', justifyContent: 'space-between' }}>
          <span>LAT {lat}° N</span>
          <span>LON {lon}° E</span>
        </div>
      </div>

      {/* Manual Override Pads (auto-switches to LOITER) */}
      <div className="drone-sticks">
        <div className="stick-col">
          <span className="label" style={{ margin: 0 }}>Altitude / Yaw</span>
          <div className="pad small">
            <span />
            <button {...holdPad({ throttleDelta: 1 })} aria-label="Climb">▲</button>
            <span />
            <button {...holdPad({ yaw: 1 })} aria-label="Yaw Left">↶</button>
            <button className="stop" onClick={triggerRtl} aria-label="Return to Launch">⌂</button>
            <button {...holdPad({ yaw: -1 })} aria-label="Yaw Right">↷</button>
            <span />
            <button {...holdPad({ throttleDelta: -1 })} aria-label="Descend">▼</button>
            <span />
          </div>
          <span className="mono dim" style={{ fontSize: 10 }}>W S · A D</span>
        </div>
        <div className="stick-col">
          <span className="label" style={{ margin: 0 }}>GPS Pitch / Roll</span>
          <div className="pad small">
            <button {...holdPad({ pitch: 1, roll: -1 })} aria-label="Forward Left">↖</button>
            <button {...holdPad({ pitch: 1 })} aria-label="Forward">▲</button>
            <button {...holdPad({ pitch: 1, roll: 1 })} aria-label="Forward Right">↗</button>
            <button {...holdPad({ roll: -1 })} aria-label="Left">◀</button>
            <button className="stop" onClick={() => setMode('loiter')} aria-label="Hold Position">◎</button>
            <button {...holdPad({ roll: 1 })} aria-label="Right">▶</button>
            <button {...holdPad({ pitch: -1, roll: -1 })} aria-label="Back Left">↙</button>
            <button {...holdPad({ pitch: -1 })} aria-label="Back">▼</button>
            <button {...holdPad({ pitch: -1, roll: 1 })} aria-label="Back Right">↘</button>
          </div>
          <span className="mono dim" style={{ fontSize: 10 }}>↑ ↓ ← → · SPACE arm</span>
        </div>
      </div>

      {snap.mode === 'stabilize' && (
        <label className="sim-slider">
          <span>
            MANUAL THROTTLE <b>{Math.round(throttleUi * 100)}%</b>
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

      {/* 4-Motor 30A ESC Output */}
      <div className="motor-bars">
        <span className="label" style={{ margin: 0 }}>30A ESC Output (PWM)</span>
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
    </div>
  )
}
