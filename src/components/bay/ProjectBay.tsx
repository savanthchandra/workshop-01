import { useEffect, useMemo, useState } from 'react'
import { ROVER_PARTS } from '../../bay/rover'
import { sfx } from '../../lib/sfx'
import { useLab } from '../../store/useLab'
import { STATUS_LABEL, type Status } from '../../types'
import { PartImage } from '../PartImage'
import { BayScene } from './BayScene'
import { GoLive } from './GoLive'
import type { LiveControls } from './RoverModel'

type Mode = 'inspect' | 'assemble' | 'live'
const ALL = new Set(ROVER_PARTS.map((p) => p.id))

export default function ProjectBay() {
  const [mode, setMode] = useState<Mode>('inspect')
  const [explode, setExplode] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [step, setStep] = useState(0)
  const [live, setLiveState] = useState<LiveControls>({ speed: 0, steer: 0, pan: 0, tilt: 0, led: '#ff3355' })
  const [maxSpeed, setMaxSpeed] = useState(0.6)
  const [battery, setBattery] = useState(86)
  const [detailed, setDetailed] = useState(true)
  const [look, setLook] = useState<'holo' | 'real'>('holo')
  const parts = useLab((s) => s.parts)
  const setStatus = useLab((s) => s.setStatus)
  const selectInArmory = useLab((s) => s.select)

  // stable setter (useState's) so the drive controls don't reset on every re-render
  const setLive = setLiveState

  // battery drains while driving
  useEffect(() => {
    if (mode !== 'live') return
    const t = setInterval(() => setBattery((b) => Math.max(0, b - Math.abs(live.speed) * 0.4)), 500)
    return () => clearInterval(t)
  }, [mode, live.speed])

  const visible = useMemo(() => (mode === 'assemble' ? new Set(ROVER_PARTS.slice(0, step + 1).map((p) => p.id)) : ALL), [mode, step])
  const incoming = mode === 'assemble' ? ROVER_PARTS[step].id : null
  const focusId = mode === 'assemble' ? ROVER_PARTS[step].id : selected
  const def = ROVER_PARTS.find((p) => p.id === focusId)
  const armoryPart = def ? parts.find((p) => p.id === def.armoryId) : undefined

  const pick = (id: string | null) => {
    if (mode === 'live') return
    if (id) sfx.scan()
    setSelected(id)
  }

  const go = (m: Mode) => {
    sfx.click()
    setMode(m)
    if (m === 'assemble') {
      setStep(0)
      setExplode(0)
    }
    if (m === 'live') setExplode(0)
  }

  return (
    <>
      <div className="grid-bg" />
      <div className="bay">
        <aside className="panel rail bay-rail">
          <div className="mode-tabs" role="tablist">
            {(['inspect', 'assemble', 'live'] as Mode[]).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => go(m)}>
                {m === 'inspect' ? '◎ INSPECT' : m === 'assemble' ? '⚙ ASSEMBLE' : '◉ GO LIVE'}
              </button>
            ))}
          </div>

          {mode !== 'live' && (
            <>
              <div className="label">{mode === 'assemble' ? `Build steps · ${step + 1}/${ROVER_PARTS.length}` : 'Rover parts · tap to scan'}</div>
              <div className="bay-list">
                {ROVER_PARTS.map((p, i) => {
                  const st = parts.find((x) => x.id === p.armoryId)?.status
                  const done = mode === 'assemble' && i < step
                  const cur = mode === 'assemble' ? i === step : selected === p.id
                  return (
                    <button
                      key={p.id}
                      className={`rail-opt ${cur ? 'on' : ''} ${done ? 'done' : ''}`}
                      onClick={() => (mode === 'assemble' ? setStep(i) : pick(p.id))}
                      onMouseEnter={() => setHovered(p.id)}
                      onMouseLeave={() => setHovered(null)}
                    >
                      <span>
                        <span className="mono dim" style={{ fontSize: 10, marginRight: 6 }}>
                          {done ? '✓' : String(i + 1).padStart(2, '0')}
                        </span>
                        {p.name}
                      </span>
                      {mode === 'inspect' && st && <span className={`dot ${st === 'working' ? 'green' : st === 'dead' ? 'red' : 'amber'}`} />}
                    </button>
                  )
                })}
              </div>
            </>
          )}
          {mode === 'live' && (
            <div className="live-hint">
              <div className="label">Go live</div>
              <p>Drive the hologram with the pad or W A S D. Wheels spin, front wheels steer and the camera head pans and tilts.</p>
              <p className="dim">The real connection comes once the Raspberry Pi 3B+ is installed: the rover will run its own control server on your Wi-Fi.</p>
            </div>
          )}
        </aside>

        <section className="bay-stage">
          <div className="wall-head">
            <div>
              <h1>
                PROJECT BAY <span className="dim" style={{ fontSize: 14 }}>/ PICAR-B ROVER</span>
              </h1>
              <div className="label" style={{ marginTop: 4 }}>
                {mode === 'live' ? 'Simulated drive · hologram responds to the controls' : 'Drag to orbit · scroll to zoom · tap a part'}
              </div>
            </div>
          </div>
          <div className="bay-canvas panel">
            <BayScene
              explode={explode}
              visible={visible}
              incoming={incoming}
              selected={focusId}
              hovered={hovered}
              onHover={setHovered}
              onSelect={pick}
              live={mode === 'live' ? live : null}
              autoRotate={mode === 'inspect' && !selected && !hovered}
              detailed={detailed}
              look={look}
            />
            <div className="view-toggles">
              <div className="seg">
                <button className={detailed ? 'on' : ''} onClick={() => setDetailed(true)}>DETAILED</button>
                <button className={!detailed ? 'on' : ''} onClick={() => setDetailed(false)}>SIMPLE</button>
              </div>
              <div className="seg">
                <button className={look === 'holo' ? 'on' : ''} onClick={() => setLook('holo')} disabled={!detailed}>HOLO</button>
                <button className={look === 'real' ? 'on' : ''} onClick={() => setLook('real')} disabled={!detailed}>REAL</button>
              </div>
            </div>
            {hovered && <div className="bay-tip mono">{ROVER_PARTS.find((p) => p.id === hovered)?.name}</div>}
            {mode !== 'live' && (
              <div className="explode-bar">
                <span className="label" style={{ margin: 0 }}>Assemble</span>
                <input type="range" min={0} max={1} step={0.01} value={explode} onChange={(e) => setExplode(Number(e.target.value))} aria-label="Explode view" />
                <span className="label" style={{ margin: 0 }}>Explode</span>
              </div>
            )}
          </div>
        </section>

        <aside className="panel corners detail bay-side">
          <span className="cnr" />
          {mode === 'live' ? (
            <GoLive live={live} setLive={setLive} maxSpeed={maxSpeed} setMaxSpeed={setMaxSpeed} battery={battery} />
          ) : def ? (
            <div key={def.id}>
              <div className="label c">{mode === 'assemble' ? `◉ STEP ${step + 1} OF ${ROVER_PARTS.length}` : `◉ SCANNING · ${def.armoryId.toUpperCase()}`}</div>
              <h2>{def.name.toUpperCase()}</h2>
              {mode === 'assemble' && (
                <>
                  <p className="step-text">{def.step}</p>
                  <div className="row-btns">
                    <button className="btn" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
                      ‹ BACK
                    </button>
                    <button
                      className="btn solid"
                      onClick={() => {
                        sfx.confirm()
                        setStep((s) => Math.min(ROVER_PARTS.length - 1, s + 1))
                      }}
                      disabled={step === ROVER_PARTS.length - 1}
                    >
                      {step === ROVER_PARTS.length - 1 ? 'ROVER COMPLETE ✓' : 'NEXT STEP ›'}
                    </button>
                  </div>
                  <p className="mono dim" style={{ fontSize: 10, marginTop: 10 }}>
                    Suggested order. Follow the official Adeept PiCar-B (Motor HAT V2.0) manual for exact screws and cables.
                  </p>
                </>
              )}
              {armoryPart && (
                <>
                  <div className="art">
                    <PartImage part={armoryPart} large />
                  </div>
                  <p className="notes">{armoryPart.description}</p>
                  {armoryPart.pins.length > 0 && (
                    <div className="sec">
                      <div className="label">Pinout</div>
                      <div className="pinout">
                        {armoryPart.pins.map((pin) => (
                          <span key={pin.name} style={{ display: 'contents' }}>
                            <span className="pn">{pin.name}</span>
                            <span>{pin.desc}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="sec">
                    <div className="label">Status in Armory</div>
                    <div className="status-toggle">
                      {(['untested', 'working', 'dead'] as Status[]).map((s) => (
                        <button key={s} className={`${s} ${armoryPart.status === s ? 'on' : ''}`} onClick={() => setStatus(armoryPart.id, s)}>
                          {STATUS_LABEL[s].toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    className="btn"
                    style={{ marginTop: 14 }}
                    onClick={() => {
                      selectInArmory(armoryPart.id)
                      location.hash = 'armory'
                    }}
                  >
                    OPEN IN ARMORY ›
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="idle">
              <div className="label">TAP A PART OR PICK ONE FROM THE LIST</div>
              <p className="dim" style={{ maxWidth: 260 }}>
                Slide <b className="c">Explode</b> to pull the rover apart, or switch to <b className="c">Assemble</b> for a step-by-step build.
              </p>
            </div>
          )}
        </aside>
      </div>
    </>
  )
}
