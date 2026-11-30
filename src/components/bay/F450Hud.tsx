import { useEffect, useRef, useState } from 'react'
import {
  ARENA_R,
  createF450State,
  DEFAULT_F450_PARAMS,
  HOME_LAT,
  HOME_LON,
  MISSIONS,
  pushMav,
  type F450Input,
  type F450Mode,
  type F450Params,
  type F450State,
  type Waypoint,
} from '../../bay/f450Physics'
import { sfx } from '../../lib/sfx'

type GcsTab = 'flight' | 'mission' | 'params' | 'mavlink'

interface Props {
  stateRef: React.MutableRefObject<F450State>
  inputRef: React.MutableRefObject<F450Input>
  onMissionSync: (wpIndex: number, waypoints: Waypoint[]) => void
}

function GcsHorizon({ s }: { s: F450State }) {
  const rollDeg = (s.roll * 180) / Math.PI
  const pitchDeg = (s.pitch * 180) / Math.PI
  const hdg = Math.round(((s.yaw * 180) / Math.PI + 360) % 360)
  const pitchPx = Math.max(-42, Math.min(42, pitchDeg * 2.1))
  const gs = Math.hypot(s.vx, s.vz)
  const distHome = Math.hypot(s.x, s.z)

  return (
    <svg viewBox="0 0 320 164" className="pfd" aria-label="ArduPilot / PX4 attitude and GPS HUD">
      <defs>
        <clipPath id="gcs-clip">
          <rect x="0" y="0" width="320" height="164" rx="8" />
        </clipPath>
      </defs>
      <g clipPath="url(#gcs-clip)">
        <g transform={`translate(160 82) rotate(${-rollDeg}) translate(0 ${pitchPx})`}>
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
          <line x1="118" y1="82" x2="146" y2="82" />
          <line x1="146" y1="82" x2="146" y2="88" />
          <line x1="174" y1="82" x2="202" y2="82" />
          <line x1="174" y1="82" x2="174" y2="88" />
          <circle cx="160" cy="82" r="2.5" fill="#ffb547" />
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

        <rect x="0" y="140" width="320" height="24" fill="rgba(2,8,14,.8)" />
        <text x="10" y="156" fontSize="10" fill="#3fe0ff" fontFamily="JetBrains Mono, monospace">
          ALT {s.y.toFixed(1)}m
        </text>
        <text x="96" y="156" fontSize="10" fill="#3dffa8" fontFamily="JetBrains Mono, monospace">
          GS {gs.toFixed(1)}m/s
        </text>
        <text x="190" y="156" fontSize="10" fill="#ffb547" fontFamily="JetBrains Mono, monospace">
          HOME {distHome.toFixed(1)}m
        </text>
        <text x="310" y="156" textAnchor="end" fontSize="10" fill={s.env.gpsLost ? '#ff5470' : '#5d87a3'} fontFamily="JetBrains Mono, monospace">
          {s.env.gpsLost ? 'NO FIX' : '3D FIX'}
        </text>
      </g>
    </svg>
  )
}

/** Interactive 2D top-down GPS Mission Map: click anywhere to drop a custom waypoint. */
function MissionMap({
  s,
  onAddPoint,
}: {
  s: F450State
  onAddPoint: (x: number, z: number) => void
}) {
  const SIZE = 220
  const PAD = 16
  const span = SIZE - PAD * 2
  // Map world z (-ARENA_R..ARENA_R) -> SVG x, world x (ARENA_R..-ARENA_R) -> SVG y (North = up)
  const toSvg = (wx: number, wz: number) => ({
    sx: PAD + ((wz + ARENA_R) / (ARENA_R * 2)) * span,
    sy: PAD + ((ARENA_R - wx) / (ARENA_R * 2)) * span,
  })

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * SIZE
    const py = ((e.clientY - rect.top) / rect.height) * SIZE
    const wz = ((px - PAD) / span) * (ARENA_R * 2) - ARENA_R
    const wx = ARENA_R - ((py - PAD) / span) * (ARENA_R * 2)
    onAddPoint(Math.max(-4.1, Math.min(4.1, Number(wx.toFixed(2)))), Math.max(-4.1, Math.min(4.1, Number(wz.toFixed(2)))))
  }

  const home = toSvg(0, 0)
  const drone = toSvg(s.x, s.z)
  const hdgDeg = (-s.yaw * 180) / Math.PI
  const pathPts = s.waypoints.map((w) => {
    const p = toSvg(w.x, w.z)
    return `${p.sx},${p.sy}`
  })
  if (pathPts.length > 1) pathPts.push(pathPts[0])

  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mission-map" onClick={handleClick} role="button" aria-label="Click to place a custom GPS waypoint">
      <rect x="0" y="0" width={SIZE} height={SIZE} rx="8" fill="#020c14" />
      {/* Radar grid */}
      {[0.25, 0.5, 0.75].map((k) => (
        <g key={k} stroke="rgba(63,224,255,.12)" strokeWidth="1">
          <line x1={PAD + span * k} y1={PAD} x2={PAD + span * k} y2={SIZE - PAD} />
          <line x1={PAD} y1={PAD + span * k} x2={SIZE - PAD} y2={PAD + span * k} />
        </g>
      ))}
      <rect x={PAD} y={PAD} width={span} height={span} fill="none" stroke="rgba(63,224,255,.28)" strokeDasharray="4 4" />
      <text x={SIZE / 2} y="12" textAnchor="middle" fontSize="8" fill="#5d87a3" fontFamily="JetBrains Mono, monospace">
        N · CLICK TO ADD WAYPOINT
      </text>

      {/* Wind vector indicator when wind > 0 */}
      {s.env.windSpeed > 0.1 && (
        <g transform={`translate(${SIZE - 26} 28) rotate(${s.env.windDirDeg})`}>
          <line x1="0" y1="8" x2="0" y2="-8" stroke="#3fe0ff" strokeWidth="1.5" />
          <polygon points="0,-10 -3.5,-4 3.5,-4" fill="#3fe0ff" />
        </g>
      )}

      {/* Home pad */}
      <circle cx={home.sx} cy={home.sy} r="8" fill="rgba(63,224,255,.14)" stroke="#3fe0ff" strokeWidth="1" />
      <text x={home.sx} y={home.sy + 3} textAnchor="middle" fontSize="8" fill="#3fe0ff" fontFamily="JetBrains Mono, monospace">
        H
      </text>

      {/* Waypoint path */}
      {pathPts.length > 1 && <polyline points={pathPts.join(' ')} fill="none" stroke="#3fe0ff" strokeWidth="1.4" strokeDasharray="4 3" opacity="0.7" />}

      {/* Waypoint markers */}
      {s.waypoints.map((w, i) => {
        const p = toSvg(w.x, w.z)
        const active = s.mode === 'auto' && i === s.wpIndex % s.waypoints.length
        return (
          <g key={w.id} transform={`translate(${p.sx} ${p.sy})`}>
            <circle r={active ? 9 : 7} fill={active ? '#3dffa8' : '#ffb547'} fillOpacity="0.22" stroke={active ? '#3dffa8' : '#ffb547'} strokeWidth="1.5" />
            <text y="3" textAnchor="middle" fontSize="8" fill="#e6f8ff" fontFamily="JetBrains Mono, monospace">
              {i + 1}
            </text>
          </g>
        )
      })}

      {/* Live drone icon */}
      <g transform={`translate(${drone.sx} ${drone.sy}) rotate(${hdgDeg})`}>
        <polygon points="0,-9 6,7 0,3 -6,7" fill="#3dffa8" stroke="#02101a" strokeWidth="1" />
      </g>
    </svg>
  )
}

export function F450Hud({ stateRef, inputRef, onMissionSync }: Props) {
  const [snap, setSnap] = useState<F450State>(() => ({ ...stateRef.current }))
  const [tab, setTab] = useState<GcsTab>('flight')
  const [throttleUi, setThrottleUi] = useState(0.5)
  const [newWpAlt, setNewWpAlt] = useState(2.2)
  const keys = useRef(new Set<string>())
  const padInput = useRef({ pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 })
  const lastSyncedWp = useRef(-1)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const id = setInterval(() => {
      const s = stateRef.current
      setSnap({
        ...s,
        motors: [...s.motors] as [number, number, number, number],
        waypoints: [...s.waypoints],
        params: { ...s.params },
        env: { ...s.env },
        mavLog: [...s.mavLog],
      })
      if (s.wpIndex !== lastSyncedWp.current) {
        lastSyncedWp.current = s.wpIndex
        onMissionSync(s.wpIndex, [...s.waypoints])
      }
    }, 66)
    return () => clearInterval(id)
  }, [stateRef, onMissionSync])

  useEffect(() => {
    if (tab === 'mavlink' && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight
    }
  }, [tab, snap.mavLog.length])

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
        pushMav(stateRef.current, 'STATUSTEXT', stateRef.current.armed ? 'Motors ARMED' : 'Motors DISARMED')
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
    if (s.env.gpsLost && m !== 'stabilize') {
      pushMav(s, 'WARN', `Mode ${m.toUpperCase()} rejected: no GPS fix`)
      sfx.denied()
      return
    }
    s.mode = m
    pushMav(s, 'STATUSTEXT', `Flight mode → ${m.toUpperCase()}`)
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
    const nextWps = m.waypoints.map((w) => ({ ...w }))
    stateRef.current.missionName = key
    stateRef.current.waypoints = nextWps
    stateRef.current.wpIndex = 0
    pushMav(stateRef.current, 'STATUSTEXT', `Loaded mission: ${m.label} (${nextWps.length} WPs)`)
    onMissionSync(0, nextWps)
  }

  const clearWaypoints = () => {
    sfx.click()
    stateRef.current.missionName = 'custom'
    stateRef.current.waypoints = []
    stateRef.current.wpIndex = 0
    if (stateRef.current.mode === 'auto') setMode('loiter')
    pushMav(stateRef.current, 'STATUSTEXT', 'Mission cleared — click map to add waypoints')
    onMissionSync(0, [])
  }

  const addCustomWaypoint = (x: number, z: number) => {
    sfx.confirm()
    const s = stateRef.current
    const n = s.waypoints.length + 1
    const wp: Waypoint = { id: `c${Date.now().toString(36)}`, label: `WP${n}`, x, y: newWpAlt, z }
    s.missionName = 'custom'
    s.waypoints = [...s.waypoints, wp]
    pushMav(s, 'STATUSTEXT', `Added ${wp.label} (${x.toFixed(1)}, ${z.toFixed(1)}, ${newWpAlt.toFixed(1)}m)`)
    onMissionSync(s.wpIndex, [...s.waypoints])
  }

  const removeWaypoint = (id: string) => {
    sfx.click()
    const s = stateRef.current
    const next = s.waypoints.filter((w) => w.id !== id).map((w, i) => ({ ...w, label: `WP${i + 1}` }))
    s.missionName = 'custom'
    s.waypoints = next
    s.wpIndex = next.length ? s.wpIndex % next.length : 0
    onMissionSync(s.wpIndex, next)
  }

  const takeoff = () => {
    const s = stateRef.current
    s.armed = true
    s.mode = s.env.gpsLost ? 'stabilize' : 'loiter'
    s.targetX = s.x
    s.targetZ = s.z
    s.targetY = 2.0
    inputRef.current.throttle = s.env.gpsLost ? 0.56 : 0.5
    setThrottleUi(inputRef.current.throttle)
    pushMav(s, 'STATUSTEXT', 'Takeoff initiated → hover 2.0m')
    sfx.confirm()
  }

  const runMission = () => {
    const s = stateRef.current
    if (s.env.gpsLost) {
      pushMav(s, 'WARN', 'Cannot start AUTO mission: GPS NO FIX')
      sfx.denied()
      return
    }
    if (!s.waypoints.length) {
      pushMav(s, 'WARN', 'No waypoints — add waypoints in MISSION tab')
      sfx.denied()
      return
    }
    s.armed = true
    s.mode = 'auto'
    pushMav(s, 'STATUSTEXT', `AUTO mission started (${s.waypoints.length} WPs)`)
    sfx.confirm()
  }

  const triggerRtl = () => {
    const s = stateRef.current
    if (!s.armed) return
    if (s.env.gpsLost) {
      pushMav(s, 'WARN', 'RTL unavailable: GPS NO FIX')
      sfx.denied()
      return
    }
    s.mode = 'rtl'
    s.rtlPhase = 'climb'
    pushMav(s, 'STATUSTEXT', `RTL engaged → climb to ${s.params.RTL_ALT.toFixed(1)}m`)
    sfx.confirm()
  }

  const reset = () => {
    const fresh = createF450State()
    fresh.missionName = stateRef.current.missionName
    fresh.waypoints = stateRef.current.waypoints.map((w) => ({ ...w }))
    fresh.params = { ...stateRef.current.params }
    Object.assign(stateRef.current, fresh)
    inputRef.current = { throttle: 0.5, pitch: 0, roll: 0, yaw: 0 }
    setThrottleUi(0.5)
    onMissionSync(0, [...fresh.waypoints])
    sfx.scan()
  }

  const setParam = <K extends keyof F450Params>(key: K, val: F450Params[K]) => {
    stateRef.current.params[key] = val
    pushMav(stateRef.current, 'STATUSTEXT', `PARAM_SET ${key} = ${val.toFixed(1)}`)
  }

  const testLowBatt = () => {
    const s = stateRef.current
    s.batteryPct = 14
    s.voltage = s.params.BATT_LOW_VOLT - 0.15
    s.battFailsafeTripped = false
    if (!s.armed) {
      s.armed = true
      s.y = Math.max(s.y, 1.5)
      s.targetY = 1.5
    }
    sfx.denied()
  }

  const holdPad = (patch: Partial<typeof padInput.current>) => ({
    onPointerDown: (e: React.PointerEvent) => {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      if (stateRef.current.mode === 'auto' || stateRef.current.mode === 'rtl') setMode('loiter')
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
        <span className={`dot ${snap.env.gpsLost ? 'red' : snap.armed ? 'green' : 'amber'}`} />
        <span className={`mono ${snap.env.gpsLost ? 'red' : 'c'}`}>
          {snap.env.gpsLost ? 'GPS LOST · 0 SAT' : `MAVLINK · SAT ${snap.sats}`}
        </span>
        <span className="mono dim" style={{ marginLeft: 'auto' }}>
          <b className={snap.voltage <= snap.params.BATT_LOW_VOLT ? 'red' : 'green'}>{snap.voltage.toFixed(1)}V</b> · {snap.currentA.toFixed(1)}A
        </span>
      </div>

      {snap.failsafeActive && (
        <div className="failsafe-banner mono">
          ⚠ FAILSAFE: {snap.failsafeActive}
        </div>
      )}

      <GcsHorizon s={snap} />

      <div className="seg drone-modes" role="radiogroup" aria-label="Autopilot flight mode">
        {(['loiter', 'auto', 'rtl', 'stabilize'] as F450Mode[]).map((m) => (
          <button key={m} role="radio" aria-checked={snap.mode === m} className={snap.mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {m.toUpperCase()}
          </button>
        ))}
      </div>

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

      {/* GCS Sub-tabs */}
      <div className="tabs gcs-tabs" role="tablist">
        {(
          [
            ['flight', 'FLIGHT'],
            ['mission', `MISSION (${snap.waypoints.length})`],
            ['params', 'PARAMS'],
            ['mavlink', 'MAVLINK'],
          ] as [GcsTab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'flight' && (
        <>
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

          {/* Wind & Failsafe Simulator */}
          <div className="pid-box">
            <span className="label" style={{ margin: 0 }}>Wind &amp; Failsafe Tests</span>
            <label className="sim-slider">
              <span>
                WIND GUSTS <b>{snap.env.windSpeed.toFixed(1)} m/s</b>
              </span>
              <input
                type="range"
                min={0}
                max={4.5}
                step={0.3}
                value={snap.env.windSpeed}
                onChange={(e) => {
                  stateRef.current.env.windSpeed = Number(e.target.value)
                }}
              />
            </label>
            <div className="row-btns" style={{ marginTop: 2 }}>
              <button
                className={`icon-btn ${snap.env.gpsLost ? 'on' : ''}`}
                style={snap.env.gpsLost ? { color: 'var(--red)', borderColor: 'var(--red)' } : undefined}
                onClick={() => {
                  stateRef.current.env.gpsLost = !stateRef.current.env.gpsLost
                  sfx.denied()
                }}
              >
                {snap.env.gpsLost ? '✕ GPS LOST (RESTORE)' : '⚡ SIM GPS LOSS'}
              </button>
              <button className="icon-btn" onClick={testLowBatt}>
                🪫 TEST LOW-BATT RTL
              </button>
            </div>
          </div>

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
        </>
      )}

      {tab === 'mission' && (
        <div className="pid-box" style={{ borderTop: 'none', paddingTop: 0 }}>
          <div className="seg drone-modes">
            {Object.entries(MISSIONS).map(([key, m]) => (
              <button key={key} className={snap.missionName === key ? 'on' : ''} onClick={() => pickMission(key)}>
                {m.label}
              </button>
            ))}
            <button onClick={clearWaypoints}>CLEAR</button>
          </div>

          <MissionMap s={snap} onAddPoint={addCustomWaypoint} />

          <label className="sim-slider">
            <span>
              NEW WAYPOINT ALTITUDE <b>{newWpAlt.toFixed(1)} m</b>
            </span>
            <input type="range" min={1.0} max={4.0} step={0.2} value={newWpAlt} onChange={(e) => setNewWpAlt(Number(e.target.value))} />
          </label>

          <div className="mono dim" style={{ fontSize: 10, display: 'flex', justifyContent: 'space-between' }}>
            <span>LAT {lat}° N</span>
            <span>LON {lon}° E</span>
          </div>

          <div className="wp-list">
            {snap.waypoints.length === 0 ? (
              <div className="mono dim" style={{ fontSize: 11, textAlign: 'center', padding: '10px 0' }}>
                Click anywhere on the radar map to place waypoints.
              </div>
            ) : (
              snap.waypoints.map((w, i) => (
                <div key={w.id} className={`wp-row mono ${snap.mode === 'auto' && i === snap.wpIndex % snap.waypoints.length ? 'on' : ''}`}>
                  <span className="c">{w.label}</span>
                  <span className="dim">
                    ({w.x.toFixed(1)}, {w.z.toFixed(1)}) · {w.y.toFixed(1)}m
                  </span>
                  <button className="del" onClick={() => removeWaypoint(w.id)} aria-label={`Remove ${w.label}`}>
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'params' && (
        <div className="pid-box" style={{ borderTop: 'none', paddingTop: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="label" style={{ margin: 0 }}>ArduPilot Parameter Table</span>
            <button
              className="icon-btn"
              onClick={() => {
                stateRef.current.params = { ...DEFAULT_F450_PARAMS }
                pushMav(stateRef.current, 'STATUSTEXT', 'Parameters reset to defaults')
                sfx.click()
              }}
            >
              RESET
            </button>
          </div>
          <label className="sim-slider">
            <span>
              WPNAV_SPEED <b>{snap.params.WPNAV_SPEED.toFixed(1)} m/s</b>
            </span>
            <input type="range" min={0.8} max={5.0} step={0.1} value={snap.params.WPNAV_SPEED} onChange={(e) => setParam('WPNAV_SPEED', Number(e.target.value))} />
          </label>
          <label className="sim-slider">
            <span>
              RTL_ALT <b>{snap.params.RTL_ALT.toFixed(1)} m</b>
            </span>
            <input type="range" min={1.2} max={4.0} step={0.2} value={snap.params.RTL_ALT} onChange={(e) => setParam('RTL_ALT', Number(e.target.value))} />
          </label>
          <label className="sim-slider">
            <span>
              ATC_ANG_RLL_P <b>{snap.params.ATC_ANG_RLL_P.toFixed(1)}</b>
            </span>
            <input type="range" min={3.0} max={12.0} step={0.2} value={snap.params.ATC_ANG_RLL_P} onChange={(e) => setParam('ATC_ANG_RLL_P', Number(e.target.value))} />
          </label>
          <label className="sim-slider">
            <span>
              ATC_RAT_D <b>{snap.params.ATC_RAT_D.toFixed(1)}</b>
            </span>
            <input type="range" min={0.6} max={3.5} step={0.1} value={snap.params.ATC_RAT_D} onChange={(e) => setParam('ATC_RAT_D', Number(e.target.value))} />
          </label>
          <label className="sim-slider">
            <span>
              BATT_LOW_VOLT <b>{snap.params.BATT_LOW_VOLT.toFixed(1)} V</b>
            </span>
            <input type="range" min={10.6} max={12.2} step={0.1} value={snap.params.BATT_LOW_VOLT} onChange={(e) => setParam('BATT_LOW_VOLT', Number(e.target.value))} />
          </label>
          <p className="golive-note">Changes apply live to the in-browser flight controller and log PARAM_SET messages to the MAVLink console.</p>
        </div>
      )}

      {tab === 'mavlink' && (
        <div className="pid-box" style={{ borderTop: 'none', paddingTop: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="label" style={{ margin: 0 }}>MAVLink Telemetry Stream</span>
            <button
              className="icon-btn"
              onClick={() => {
                stateRef.current.mavLog = []
                sfx.click()
              }}
            >
              CLEAR
            </button>
          </div>
          <div className="mav-console mono" ref={logRef}>
            {snap.mavLog.length === 0 ? (
              <div className="dim">Waiting for HEARTBEAT…</div>
            ) : (
              snap.mavLog.map((m) => (
                <div key={m.id} className={`mav-line ${m.type.toLowerCase()}`}>
                  <span className="dim">{m.time}</span> <b>[{m.type}]</b> {m.text}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
