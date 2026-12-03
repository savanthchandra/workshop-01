import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { benchSteps } from '../../bay/benchSteps'
import { DRONE_PARTS, type DronePartDef } from '../../bay/drone'
import { createDroneState, DEFAULT_PID, type DroneInput, type DroneState, type PidConfig } from '../../bay/dronePhysics'
import { F450_PARTS, type F450PartDef } from '../../bay/f450'
import { createF450State, MISSIONS, type F450Input, type F450State, type Waypoint } from '../../bay/f450Physics'
import { ROVER_PARTS } from '../../bay/rover'
import { DRONE_WIRING, F450_WIRING, ROVER_WIRING } from '../../bay/wiring'
import { sfx } from '../../lib/sfx'
import { useBench } from '../../store/useBench'
import { useLab } from '../../store/useLab'
import { STATUS_LABEL, type Part, type Status } from '../../types'
import { PartImage } from '../PartImage'
import { BayScene } from './BayScene'
import type { WiringView } from './Cables'
import { findByName, registerBay, type Action, type BayBridge } from '../../lib/assistant/bridge'
import type { Cable } from '../../bay/wiring'
import { DroneHud } from './DroneHud'
import { F450Hud } from './F450Hud'
import { GoLive } from './GoLive'
import { HandControl, type HandCam } from './HandControl'
import type { LiveControls } from './RoverModel'

type Mode = 'inspect' | 'assemble' | 'live'
const ALL_ROVER = new Set(ROVER_PARTS.map((p) => p.id))
const ALL_DRONE = new Set(DRONE_PARTS.map((p) => p.id))
const ALL_F450 = new Set(F450_PARTS.map((p) => p.id))

// remember which project was on the turntable
const SUBJECT_KEY = 'workshop-01-bay-subject'
const loadSubject = () => {
  try {
    return localStorage.getItem(SUBJECT_KEY) ?? 'rover'
  } catch {
    return 'rover'
  }
}

/** Armory card shown in the side panel for any part. */
function PartCard({ part }: { part: Part }) {
  const setStatus = useLab((s) => s.setStatus)
  const selectInArmory = useLab((s) => s.select)
  return (
    <>
      <div className="art">
        <PartImage part={part} large />
      </div>
      <p className="notes">{part.description}</p>
      {part.pins.length > 0 && (
        <div className="sec">
          <div className="label">Pinout</div>
          <div className="pinout">
            {part.pins.map((pin) => (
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
            <button key={s} className={`${s} ${part.status === s ? 'on' : ''}`} onClick={() => setStatus(part.id, s)}>
              {STATUS_LABEL[s].toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <button
        className="btn"
        style={{ marginTop: 14 }}
        onClick={() => {
          selectInArmory(part.id)
          location.hash = 'armory'
        }}
      >
        OPEN IN ARMORY ›
      </button>
    </>
  )
}

/** Spec & pinout card for ESP32 Mini Drone & F450 Autonomous Drone parts. */
function DronePartCard({ part, badge }: { part: DronePartDef | F450PartDef; badge: string }) {
  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, marginBottom: 10 }}>
        <span className="tag">{part.voltage}</span>
        <span className="tag">{badge}</span>
      </div>
      <p className="notes">{part.description}</p>
      {part.pins.length > 0 && (
        <div className="sec">
          <div className="label">Wiring / Pinout</div>
          <div className="pinout">
            {part.pins.map((pin) => (
              <span key={pin.name} style={{ display: 'contents' }}>
                <span className="pn">{pin.name}</span>
                <span>{pin.desc}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

/** Cables that touch one part, with their wire colours. */
function PartWires({ cables }: { cables: Cable[] }) {
  if (!cables.length) return null
  return (
    <div className="sec">
      <div className="label">Connections</div>
      <div className="wire-list">
        {cables.map((c, i) => (
          <div key={i} className="wire-row">
            <span className="wire-sw">
              {c.colors.map((col, j) => (
                <i key={j} style={{ background: col }} />
              ))}
            </span>
            <span>{c.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ProjectBay() {
  const [subject, setSubjectState] = useState(loadSubject)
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
  const [handOn, setHandOn] = useState(false)
  const [wiresOn, setWiresOn] = useState(true)
  // full-screen hologram: the 3D view (with its overlays) fills the whole screen
  const stageRef = useRef<HTMLDivElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  // when the browser refuses real full screen (e.g. asked by voice, not a click), fill the window instead
  const [pseudoFs, setPseudoFs] = useState(false)
  const toggleFullscreen = useCallback(() => {
    sfx.click()
    if (pseudoFs) {
      setPseudoFs(false)
      return
    }
    const el = stageRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null
    const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void }
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      if (document.exitFullscreen) void document.exitFullscreen()
      else doc.webkitExitFullscreen?.()
    } else if (el) {
      if (el.requestFullscreen) void el.requestFullscreen().catch(() => setPseudoFs(true))
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen()
      else setPseudoFs(true)
    }
  }, [pseudoFs])
  useEffect(() => {
    const sync = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element }
      setFullscreen(!!stageRef.current && (document.fullscreenElement ?? doc.webkitFullscreenElement) === stageRef.current)
    }
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === 'Escape') setPseudoFs(false)
      if ((e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) toggleFullscreen()
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    window.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
      window.removeEventListener('keydown', key)
    }
  }, [toggleFullscreen])
  // window-filling hologram: lift the whole zone above the top bar while it's on
  useEffect(() => {
    document.body.classList.toggle('pseudo-fs-on', pseudoFs)
    return () => document.body.classList.remove('pseudo-fs-on')
  }, [pseudoFs])
  const handCam = useRef<HandCam>({ active: false, yaw: 0, resetBase: false, zoomLog: 0 })
  const [dronePid, setDronePid] = useState<PidConfig>(DEFAULT_PID)
  const droneStateRef = useRef<DroneState>(createDroneState())
  const droneInputRef = useRef<DroneInput>({ throttle: 0.5, pitch: 0, roll: 0, yaw: 0 })
  const dronePidRef = useRef<PidConfig>(dronePid)
  dronePidRef.current = dronePid
  const droneLive = useMemo(() => ({ stateRef: droneStateRef, inputRef: droneInputRef, pidRef: dronePidRef }), [])

  const f450StateRef = useRef<F450State>(createF450State())
  const f450InputRef = useRef<F450Input>({ throttle: 0.5, pitch: 0, roll: 0, yaw: 0 })
  const [f450Waypoints, setF450Waypoints] = useState<Waypoint[]>(() => MISSIONS.square.waypoints.map((w) => ({ ...w })))
  const [f450WpIdx, setF450WpIdx] = useState(0)
  const onF450MissionSync = useCallback((wpIndex: number, waypoints: Waypoint[]) => {
    setF450WpIdx(wpIndex)
    setF450Waypoints(waypoints)
  }, [])
  const f450Live = useMemo(
    () => ({
      stateRef: f450StateRef,
      inputRef: f450InputRef,
      waypoints: f450Waypoints,
      activeWpIndex: f450WpIdx,
    }),
    [f450Waypoints, f450WpIdx],
  )

  const parts = useLab((s) => s.parts)
  const projects = useBench((s) => s.projects)
  const partsById = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts])

  // stable setter (useState's) so the drive controls don't reset on every re-render
  const setLive = setLiveState

  const isDrone = subject === 'drone'
  const isF450 = subject === 'f450'
  const project = subject === 'rover' || isDrone || isF450 ? undefined : projects.find((p) => p.id === subject)
  const isRover = !isDrone && !isF450 && !project

  const setSubject = (id: string) => {
    setSubjectState(id)
    try {
      localStorage.setItem(SUBJECT_KEY, id)
    } catch {
      /* private mode */
    }
    setSelected(null)
    setStep(0)
    setExplode(0)
    if (id !== 'rover' && id !== 'drone' && id !== 'f450' && mode === 'live') setMode('inspect')
    sfx.scan()
  }

  // if the chosen project was deleted, fall back to the rover
  useEffect(() => {
    if (subject !== 'rover' && subject !== 'drone' && subject !== 'f450' && !project) setSubject('rover')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, project])

  // battery drains while driving
  useEffect(() => {
    if (mode !== 'live' || !isRover) return
    const t = setInterval(() => setBattery((b) => Math.max(0, b - Math.abs(live.speed) * 0.4)), 500)
    return () => clearInterval(t)
  }, [mode, isRover, live.speed])

  // ---- steps for the current subject
  const bSteps = useMemo(() => (project ? benchSteps(project, partsById) : []), [project, partsById])
  // rover / drones: one step per part, then the wiring steps
  const wiringSteps = isRover ? ROVER_WIRING : isDrone ? DRONE_WIRING : isF450 ? F450_WIRING : []
  const partCount = isRover ? ROVER_PARTS.length : isDrone ? DRONE_PARTS.length : isF450 ? F450_PARTS.length : bSteps.length
  const stepCount = partCount + wiringSteps.length
  const curStep = Math.min(step, stepCount - 1)
  const wireIdx = mode === 'assemble' && curStep >= partCount ? curStep - partCount : -1
  const wireStep = wireIdx >= 0 ? wiringSteps[wireIdx] : undefined
  const wiringView = useMemo<WiringView>(
    () =>
      mode === 'assemble'
        ? { steps: wiringSteps, shown: wireIdx + 1, active: wireIdx }
        : { steps: wiringSteps, shown: wiresOn ? wiringSteps.length : 0, active: -1, focus: selected },
    [mode, wiringSteps, wireIdx, wiresOn, selected],
  )

  // ---- what's visible
  const roverVisible = useMemo(() => (mode === 'assemble' ? new Set(ROVER_PARTS.slice(0, curStep + 1).map((p) => p.id)) : ALL_ROVER), [mode, curStep])
  const droneVisible = useMemo(() => (mode === 'assemble' ? new Set(DRONE_PARTS.slice(0, curStep + 1).map((p) => p.id)) : ALL_DRONE), [mode, curStep])
  const f450Visible = useMemo(() => (mode === 'assemble' ? new Set(F450_PARTS.slice(0, curStep + 1).map((p) => p.id)) : ALL_F450), [mode, curStep])
  const benchVisible = useMemo(() => {
    if (mode !== 'assemble' || !project) return null
    const s = new Set<string>()
    bSteps.slice(0, curStep + 1).forEach((st) => (st.kind === 'board' || st.kind === 'part') && s.add(st.uid))
    // once wiring starts every part is on the bench
    if (bSteps[curStep]?.kind === 'wires') bSteps.forEach((st) => st.kind !== 'wires' && s.add(st.uid))
    return s
  }, [mode, project, bSteps, curStep])
  const benchWired = useMemo(() => {
    if (mode !== 'assemble' || !project) return null
    const s = new Set<string>()
    bSteps.slice(0, curStep + 1).forEach((st) => st.kind === 'wires' && s.add(st.uid))
    if (bSteps[curStep]?.uid === '__done') project.placed.forEach((p) => s.add(p.uid))
    return s
  }, [mode, project, bSteps, curStep])

  const focusId =
    mode === 'assemble'
      ? isRover
        ? ROVER_PARTS[curStep]?.id ?? null
        : isDrone
          ? DRONE_PARTS[curStep]?.id ?? null
          : isF450
            ? F450_PARTS[curStep]?.id ?? null
            : bSteps[curStep]?.uid ?? null
      : selected

  // ---- side panel data
  const roverDef = isRover ? ROVER_PARTS.find((p) => p.id === focusId) : undefined
  const droneDef = isDrone ? DRONE_PARTS.find((p) => p.id === focusId) : undefined
  const f450Def = isF450 ? F450_PARTS.find((p) => p.id === focusId) : undefined
  const focusPart: Part | undefined = isRover
    ? roverDef && partsById.get(roverDef.armoryId)
    : !isDrone && !isF450 && focusId && focusId !== 'board'
      ? partsById.get(project!.placed.find((p) => p.uid === focusId)?.partId ?? '')
      : undefined
  const focusCables = mode === 'inspect' && focusId ? wiringSteps.flatMap((w) => w.cables).filter((c) => c.from === focusId || c.to === focusId) : []
  const stepTitle = wireStep ? wireStep.name : isRover ? roverDef?.name : isDrone ? droneDef?.name : isF450 ? f450Def?.name : bSteps[curStep]?.title
  const stepText = wireStep ? wireStep.step : isRover ? roverDef?.step : isDrone ? droneDef?.step : isF450 ? f450Def?.step : bSteps[curStep]?.text

  const onHandSwipe = (dir: 1 | -1) => {
    if (dir > 0) sfx.confirm()
    else sfx.click()
    setStep((s) => Math.max(0, Math.min(stepCount - 1, s + dir)))
  }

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

  // left list items
  const listItems: { id: string; name: string; armoryId?: string }[] = isRover
    ? ROVER_PARTS.map((p) => ({ id: p.id, name: p.name, armoryId: p.armoryId }))
    : isDrone
      ? DRONE_PARTS.map((p) => ({ id: p.id, name: p.name }))
      : isF450
        ? F450_PARTS.map((p) => ({ id: p.id, name: p.name }))
        : [{ id: 'board', name: 'Arduino Uno' }, ...project!.placed.map((pl) => ({ id: pl.uid, name: partsById.get(pl.partId)?.name ?? 'Missing part', armoryId: pl.partId }))]

  const titleName = isRover ? 'PICAR-B ROVER' : isDrone ? 'ESP32 MINI DRONE' : isF450 ? 'F450 AUTONOMOUS GPS DRONE' : project!.name.toUpperCase()

  // ---- voice assistant bridge: lets HOLO read and drive the bay (always uses the latest render's state)
  const bridge = useRef<BayBridge | null>(null)
  bridge.current = {
    context: () => ({
      onTurntable: titleName,
      subject,
      mode,
      explode: Math.round(explode * 100) / 100,
      fullscreen: fullscreen || pseudoFs,
      wiresShown: wiresOn,
      selectedPart: selected,
      buildStep: mode === 'assemble' ? { number: curStep + 1, of: stepCount, title: stepTitle, text: stepText } : null,
      parts: isRover
        ? ROVER_PARTS.map((p) => ({ id: p.id, name: p.name, buildStep: p.step, pins: partsById.get(p.armoryId)?.pins.map((x) => `${x.name}: ${x.desc}`) }))
        : isDrone || isF450
          ? (isDrone ? DRONE_PARTS : F450_PARTS).map((p) => ({ id: p.id, name: p.name, voltage: p.voltage, description: p.description, pins: p.pins.map((x) => `${x.name}: ${x.desc}`) }))
          : listItems.map((p) => ({ id: p.id, name: p.name })),
      wiringSteps: wiringSteps.map((w, i) => ({ id: w.id, stepNumber: partCount + i + 1, name: w.name, cables: w.cables.map((c) => c.label) })),
      otherModels: ['rover', 'drone', 'f450'].filter((x) => x !== subject),
    }),
    run: (a: Action) => {
      const v = a.value.trim().toLowerCase()
      switch (a.type) {
        case 'subject': {
          if (['rover', 'drone', 'f450'].includes(v)) {
            if (v !== subject) setSubject(v)
            break
          }
          // a Workbench project, by id or name
          const pr = findByName(projects, a.value)
          if (!pr) return false
          if (pr.id !== subject) setSubject(pr.id)
          break
        }
        case 'mode':
          if (v === 'inspect' || v === 'assemble' || (v === 'live' && (isRover || isDrone || isF450 || project))) go(v as Mode)
          break
        case 'explode': {
          const n = Number(v)
          if (Number.isFinite(n)) setExplode(Math.max(0, Math.min(1, n)))
          break
        }
        case 'step': {
          if (mode !== 'assemble') {
            setMode('assemble')
            setExplode(0)
          }
          const wi = wiringSteps.findIndex((w) => w.id === v)
          if (v === 'next') setStep((s) => Math.min(stepCount - 1, s + 1))
          else if (v === 'prev' || v === 'previous' || v === 'back') setStep((s) => Math.max(0, s - 1))
          else if (wi >= 0) setStep(partCount + wi)
          else if (Number.isFinite(Number(v))) setStep(Math.max(0, Math.min(stepCount - 1, Number(v) - 1)))
          sfx.confirm()
          break
        }
        case 'select': {
          // part id or name, or (rover) its Armory id like r04
          const it = findByName(listItems, a.value) ?? listItems.find((p) => p.armoryId === a.value)
          if (!it) return false
          if (mode !== 'inspect') setMode('inspect')
          setExplode(0)
          setWiresOn(true)
          pick(it.id)
          break
        }
        case 'fullscreen':
          if ((v === 'on') !== (fullscreen || pseudoFs)) toggleFullscreen()
          break
        case 'wires':
          setWiresOn(v !== 'off')
          if (v !== 'off' && mode === 'assemble') setMode('inspect')
          break
      }
    },
  }
  useEffect(() => registerBay({ context: () => bridge.current!.context(), run: (a) => bridge.current!.run(a) }), [])

  return (
    <>
      <div className="grid-bg" />
      <div className="bay">
        <aside className="panel rail bay-rail">
          <div className="label" style={{ marginTop: 0 }}>On the turntable</div>
          <select className="subject" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Project to show">
            <option value="rover">◈ PiCar-B Rover (3D model)</option>
            <option value="drone">✦ ESP32 Mini Drone (3D + Flight Sim)</option>
            <option value="f450">❖ F450 Autonomous GPS Drone (ArduPilot/PX4 Sim)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div className="mode-tabs" role="tablist" style={{ marginTop: 10 }}>
            {(['inspect', 'assemble', 'live'] as Mode[]).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => go(m)}>
                {m === 'inspect' ? '◎ INSPECT' : m === 'assemble' ? '⚙ ASSEMBLE' : isRover ? '◉ GO LIVE' : isDrone || isF450 ? '◉ FLY LIVE' : '▶ SIMULATE'}
              </button>
            ))}
          </div>

          {mode !== 'live' && (
            <>
              <div className="label">
                {mode === 'assemble'
                  ? `Build steps · ${curStep + 1}/${stepCount}`
                  : isRover
                    ? 'Rover parts · tap to scan'
                    : isDrone
                      ? 'Drone parts · tap to scan'
                      : isF450
                        ? 'F450 parts · tap to scan'
                        : 'Parts on this project · tap to scan'}
              </div>
              <div className="bay-list">
                {mode === 'assemble'
                  ? [...(isRover ? ROVER_PARTS.map((p) => p.name) : isDrone ? DRONE_PARTS.map((p) => p.name) : isF450 ? F450_PARTS.map((p) => p.name) : bSteps.map((s) => s.title)), ...wiringSteps.map((w) => `⚡ ${w.name}`)].map((name, i) => (
                      <button key={i} className={`rail-opt ${i === curStep ? 'on' : ''} ${i < curStep ? 'done' : ''}`} onClick={() => setStep(i)}>
                        <span>
                          <span className="mono dim" style={{ fontSize: 10, marginRight: 6 }}>
                            {i < curStep ? '✓' : String(i + 1).padStart(2, '0')}
                          </span>
                          {name}
                        </span>
                      </button>
                    ))
                  : listItems.map((p, i) => {
                      const st = p.armoryId ? partsById.get(p.armoryId)?.status : undefined
                      return (
                        <button
                          key={p.id}
                          className={`rail-opt ${selected === p.id ? 'on' : ''}`}
                          onClick={() => pick(p.id)}
                          onMouseEnter={() => setHovered(p.id)}
                          onMouseLeave={() => setHovered(null)}
                        >
                          <span>
                            <span className="mono dim" style={{ fontSize: 10, marginRight: 6 }}>
                              {String(i + 1).padStart(2, '0')}
                            </span>
                            {p.name}
                          </span>
                          {st && <span className={`dot ${st === 'working' ? 'green' : st === 'dead' ? 'red' : 'amber'}`} />}
                        </button>
                      )
                    })}
              </div>
            </>
          )}
          {mode === 'live' && (
            <div className="live-hint">
              <div className="label">{isRover ? 'Go live' : isDrone || isF450 ? 'Fly live' : 'Simulate'}</div>
              {isRover ? (
                <>
                  <p>Drive the hologram with the pad or W A S D. Wheels spin, front wheels steer and the camera head pans and tilts.</p>
                  <p className="dim">The real connection comes once the Raspberry Pi 3B+ is installed: the rover will run its own control server on your Wi-Fi.</p>
                </>
              ) : isDrone ? (
                <>
                  <p>Browser quadcopter flight physics with PID attitude control, 4-motor mixing, and an ArduPilot-style artificial horizon.</p>
                  <p className="dim">Press ▲ TAKEOFF to hover at 1.6 m, then fly with Arrows (pitch/roll) + W/S (altitude) + A/D (yaw). Tune P/D gains live.</p>
                </>
              ) : isF450 ? (
                <>
                  <p>Full-size Pixhawk F450 autonomous GPS simulator with 3D Gazebo-style waypoint missions, LOITER hold, and Return-to-Launch (RTL).</p>
                  <p className="dim">Pick a mission (Square Survey, Orbit Scan, Altitude Test) and press ▶ AUTO to watch it fly the 3D waypoints autonomously, or ⌂ RTL to return home and land.</p>
                </>
              ) : (
                <p>Run this project's real code on the Workbench with Holo-Sim.</p>
              )}
            </div>
          )}
        </aside>

        <section className="bay-stage">
          <div className="wall-head">
            <div>
              <h1>
                PROJECT BAY <span className="dim" style={{ fontSize: 14 }}>/ {titleName}</span>
              </h1>
              <div className="label" style={{ marginTop: 4 }}>
                {mode === 'live' && isRover
                  ? 'Simulated drive · hologram responds to the controls'
                  : mode === 'live' && isDrone
                    ? 'Browser flight physics · press TAKEOFF or SPACE to arm · W/S altitude · A/D yaw · Arrows pitch/roll'
                    : mode === 'live' && isF450
                      ? 'Autonomous GPS Flight Sim · press ▶ AUTO to fly 3D waypoints · ⌂ RTL to return home · Arrows override in LOITER'
                      : 'Drag to orbit · scroll to zoom · tap a part'}
              </div>
            </div>
          </div>
          <div className={`bay-canvas panel ${fullscreen || pseudoFs ? 'holo-fs' : ''} ${pseudoFs ? 'pseudo-fs' : ''}`} ref={stageRef}>
            <BayScene
              key={subject} // fresh camera framing for each project
              explode={explode}
              visible={roverVisible}
              incoming={mode === 'assemble' && isRover ? ROVER_PARTS[curStep]?.id ?? null : null}
              selected={focusId}
              hovered={hovered}
              onHover={setHovered}
              onSelect={pick}
              live={mode === 'live' && isRover ? live : null}
              autoRotate={mode === 'inspect' && !selected && !hovered && !handOn}
              detailed={detailed}
              look={look}
              bench={project ? { project, partsById, visible: benchVisible, wired: benchWired } : undefined}
              drone={
                isDrone
                  ? {
                      visible: droneVisible,
                      incoming: mode === 'assemble' ? DRONE_PARTS[curStep]?.id ?? null : null,
                      live: mode === 'live' ? droneLive : null,
                    }
                  : undefined
              }
              f450={
                isF450
                  ? {
                      visible: f450Visible,
                      incoming: mode === 'assemble' ? F450_PARTS[curStep]?.id ?? null : null,
                      live: mode === 'live' ? f450Live : null,
                    }
                  : undefined
              }
              handCam={handCam}
              wiring={wiringSteps.length ? wiringView : undefined}
            />
            {(isRover || isDrone || isF450) && (
              <div className="view-toggles">
                {isRover && (
                  <>
                    <div className="seg">
                      <button className={detailed ? 'on' : ''} onClick={() => setDetailed(true)}>DETAILED</button>
                      <button className={!detailed ? 'on' : ''} onClick={() => setDetailed(false)}>SIMPLE</button>
                    </div>
                    <div className="seg">
                      <button className={look === 'holo' ? 'on' : ''} onClick={() => setLook('holo')} disabled={!detailed}>HOLO</button>
                      <button className={look === 'real' ? 'on' : ''} onClick={() => setLook('real')} disabled={!detailed}>REAL</button>
                    </div>
                  </>
                )}
                <div className="seg">
                  <button
                    className={wiresOn ? 'on' : ''}
                    onClick={() => setWiresOn((w) => !w)}
                    disabled={mode === 'assemble'}
                    title={mode === 'assemble' ? 'Wires appear in the wiring steps at the end of the build' : 'Show or hide the cables'}
                    aria-pressed={wiresOn}
                  >
                    ⚡ WIRES {wiresOn ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}
            {(fullscreen || pseudoFs) && (
              <div className="holo-hud" aria-hidden>
                <span className="holo-corner tl" />
                <span className="holo-corner tr" />
                <span className="holo-corner bl" />
                <span className="holo-corner br" />
                <div className="holo-title">
                  <span className="mono">WORKSHOP 01 · HOLOGRAM</span>
                  <b>{titleName}</b>
                </div>
              </div>
            )}
            <button className="btn fs-btn" onClick={toggleFullscreen} title="Full-screen hologram (F)" aria-pressed={fullscreen || pseudoFs}>
              {fullscreen || pseudoFs ? '✕ EXIT FULL SCREEN' : '⛶ FULL SCREEN'}
            </button>
            {hovered && <div className="bay-tip mono">{listItems.find((p) => p.id === hovered)?.name}</div>}
            {project && project.placed.length === 0 && (
              <div className="empty" style={{ position: 'absolute', inset: 0, paddingTop: '30%' }}>
                THIS PROJECT HAS NO PARTS YET · ADD SOME ON THE WORKBENCH
              </div>
            )}
            {mode !== 'live' && (
              <HandControl
                explode={explode}
                onExplode={setExplode}
                cam={handCam}
                allowSwipe={mode === 'assemble'}
                onSwipe={onHandSwipe}
                onActiveChange={setHandOn}
              />
            )}
            {!(mode === 'live' && (isRover || isDrone || isF450)) && (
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
          {mode === 'live' && isRover ? (
            <GoLive live={live} setLive={setLive} maxSpeed={maxSpeed} setMaxSpeed={setMaxSpeed} battery={battery} />
          ) : mode === 'live' && isDrone ? (
            <DroneHud stateRef={droneStateRef} inputRef={droneInputRef} pid={dronePid} setPid={setDronePid} />
          ) : mode === 'live' && isF450 ? (
            <F450Hud stateRef={f450StateRef} inputRef={f450InputRef} onMissionSync={onF450MissionSync} />
          ) : mode === 'live' && project ? (
            <div className="idle">
              <div className="label c">▶ HOLO-SIM</div>
              <h2>{project.name.toUpperCase()}</h2>
              <p className="dim" style={{ maxWidth: 280 }}>
                Run the real Arduino code for this project on the Workbench: LEDs glow, buzzers beep and sensors get sliders.
              </p>
              <button
                className="btn solid"
                onClick={() => {
                  useBench.getState().setActive(project.id)
                  location.hash = 'workbench'
                }}
              >
                ▶ RUN IN HOLO-SIM
              </button>
            </div>
          ) : mode === 'assemble' && stepTitle ? (
            <div key={`${subject}-${curStep}`}>
              <div className="label c">◉ STEP {curStep + 1} OF {stepCount}</div>
              <h2>{stepTitle.toUpperCase()}</h2>
              <p className="step-text">{stepText}</p>
              <div className="row-btns">
                <button className="btn" disabled={curStep === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
                  ‹ BACK
                </button>
                <button
                  className="btn solid"
                  onClick={() => {
                    sfx.confirm()
                    setStep((s) => Math.min(stepCount - 1, s + 1))
                  }}
                  disabled={curStep === stepCount - 1}
                >
                  {curStep === stepCount - 1 ? 'COMPLETE ✓' : 'NEXT STEP ›'}
                </button>
              </div>
              {isRover && (
                <p className="mono dim" style={{ fontSize: 10, marginTop: 10 }}>
                  Suggested order. Follow the official Adeept PiCar-B (Motor HAT V2.0) manual for exact screws and cables.
                </p>
              )}
              {wireStep && (
                <div className="sec">
                  <div className="label">Cables in this step</div>
                  <div className="wire-list">
                    {wireStep.cables.map((c, i) => (
                      <div key={i} className="wire-row">
                        <span className="wire-sw">
                          {c.colors.map((col, j) => (
                            <i key={j} style={{ background: col }} />
                          ))}
                        </span>
                        <span>{c.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {focusPart && !wireStep && <PartCard part={focusPart} />}
              {isDrone && droneDef && <DronePartCard part={droneDef} badge="ESP32 DRONE" />}
              {isF450 && f450Def && <DronePartCard part={f450Def} badge="F450 GPS" />}
            </div>
          ) : focusId === 'board' ? (
            <div key="board">
              <div className="label c">◉ SCANNING · BOARD</div>
              <h2>ARDUINO UNO</h2>
              <p className="notes">The brain of this project. Lit pins are the ones this project uses; the code runs on it in Holo-Sim and on the real board.</p>
            </div>
          ) : isDrone && droneDef ? (
            <div key={focusId}>
              <div className="label c">◉ SCANNING · {droneDef.id.toUpperCase()}</div>
              <h2>{droneDef.name.toUpperCase()}</h2>
              <DronePartCard part={droneDef} badge="ESP32 DRONE" />
              <PartWires cables={focusCables} />
            </div>
          ) : isF450 && f450Def ? (
            <div key={focusId}>
              <div className="label c">◉ SCANNING · {f450Def.id.toUpperCase()}</div>
              <h2>{f450Def.name.toUpperCase()}</h2>
              <DronePartCard part={f450Def} badge="F450 GPS" />
              <PartWires cables={focusCables} />
            </div>
          ) : focusPart ? (
            <div key={focusId}>
              <div className="label c">◉ SCANNING · {focusPart.id.toUpperCase()}</div>
              <h2>{(isRover ? roverDef?.name : focusPart.name)?.toUpperCase()}</h2>
              <PartWires cables={focusCables} />
              <PartCard part={focusPart} />
            </div>
          ) : (
            <div className="idle">
              <div className="label">TAP A PART OR PICK ONE FROM THE LIST</div>
              <p className="dim" style={{ maxWidth: 260 }}>
                Slide <b className="c">Explode</b> to pull it apart, or switch to <b className="c">Assemble</b> for a step-by-step build. Try <b className="c">✋ Hand control</b> to do it with your webcam.
              </p>
            </div>
          )}
        </aside>
      </div>
    </>
  )
}
