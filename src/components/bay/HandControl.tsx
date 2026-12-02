import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { DEFAULT_CALIB, GestureEngine, median, openness, palmCenter, type Gesture, type Pt, type Pt3 } from '../../lib/handGestures'
import { loadHandTracker } from '../../lib/handTracker'
import { sfx } from '../../lib/sfx'

/** Hand → camera link, read every frame inside the 3D scene (see HandCamera in BayScene). */
export interface HandCam {
  /** hand control is steering the angle */
  active: boolean
  /** model angle from the starting position (radians) */
  yaw: number
  /** up/down tilt: -1 top view … 0 start … +1 floor level */
  pitch: number
  /** take the current view as the starting position (0°) */
  resetBase: boolean
  /** zoom waiting to be applied (log of the factor, so moves add up) */
  zoomLog: number
}

type Phase = 'off' | 'loading' | 'calib-open' | 'calib-fist' | 'running' | 'error'

interface Props {
  explode: number
  onExplode: (v: number) => void
  cam: MutableRefObject<HandCam>
  /** swipes change build steps (Assemble mode only) */
  allowSwipe: boolean
  onSwipe: (dir: 1 | -1) => void
  onActiveChange: (on: boolean) => void
}

// MediaPipe's hand skeleton: which points are joined by bones
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
]

const READY_MS = 1300 // time to get your hand in position
const SAMPLE_MS = 1400 // then we measure

const GESTURE_LABEL: Record<Gesture, string> = {
  none: 'SHOW YOUR HAND',
  hand: '✋',
  zoom: '🙌 TWO HANDS · ZOOM',
  swipe: '↔ SWIPE · STEP',
  thumb: '👍 HOLD…',
  paused: '⏸ PAUSED · 👍 TO RESUME',
}

export function HandControl({ explode, onExplode, cam, allowSwipe, onSwipe, onActiveChange }: Props) {
  const [phase, setPhaseState] = useState<Phase>('off')
  const [error, setError] = useState('')
  const [gesture, setGesture] = useState<Gesture>('none')
  const [countdown, setCountdown] = useState(0)
  const [flash, setFlash] = useState<string | null>(null)
  const [noHand, setNoHand] = useState(false)
  const [readout, setReadout] = useState('')
  const [paused, setPaused] = useState(false)
  const [thumbHold, setThumbHold] = useState<number | null>(null)
  const holdRef = useRef<number | null>(null)

  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const raf = useRef(0)
  const engine = useRef(new GestureEngine())
  const phaseRef = useRef<Phase>('off')
  const phaseStart = useRef(0)
  const samples = useRef<number[]>([])
  const openSample = useRef(DEFAULT_CALIB.open)
  const heightSamples = useRef<number[]>([])
  const [handY, setHandY] = useState<number | null>(null)
  const handYRef = useRef<number | null>(null)
  const lastSent = useRef(explode)
  const gestureRef = useRef<Gesture>('none')

  // latest props for the animation loop (it is created once per start)
  const live = useRef({ explode, onExplode, allowSwipe, onSwipe })
  live.current = { explode, onExplode, allowSwipe, onSwipe }

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p
    phaseStart.current = performance.now()
    samples.current = []
    setPhaseState(p)
  }, [])

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current)
    stream.current?.getTracks().forEach((tr) => tr.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
    phaseRef.current = 'off'
    cam.current.active = false
    setPhaseState('off')
    setGesture('none')
    gestureRef.current = 'none'
  }, [])

  // camera off when this leaves the screen (other zone, GO LIVE mode)
  useEffect(() => stop, [stop])
  useEffect(() => onActiveChange(phase !== 'off' && phase !== 'error'), [phase, onActiveChange])

  const finishCalib = (open: number, fist: number) => {
    // a sensible gap means it measured a real open hand and a real fist
    if (open - fist > 0.3) engine.current.calib = { open, fist }
    else {
      engine.current.calib = { ...DEFAULT_CALIB }
      setFlash('Couldn’t read the difference, using standard settings. Recalibrate any time.')
      setTimeout(() => setFlash(null), 3500)
    }
    engine.current.setExplode(live.current.explode)
    // the height you held your open hand at during calibration = the starting view
    engine.current.neutralY = heightSamples.current.length ? median(heightSamples.current) : 0.55
    heightSamples.current = []
    setPaused(false)
    // whatever view is on screen now is the starting position: fingers up = this angle
    cam.current.yaw = 0
    cam.current.pitch = 0
    cam.current.resetBase = true
    cam.current.active = true
    sfx.confirm()
    setPhase('running')
  }

  const loop = (tracker: Awaited<ReturnType<typeof loadHandTracker>>) => {
    let lastVideoTime = -1
    const tick = () => {
      raf.current = requestAnimationFrame(tick)
      const v = video.current
      const cv = canvas.current
      if (!v || !cv || v.readyState < 2 || v.currentTime === lastVideoTime) return
      lastVideoTime = v.currentTime
      const now = performance.now()
      let res
      try {
        res = tracker.detectForVideo(v, now)
      } catch {
        return
      }
      const aspect = (v.videoWidth || 4) / (v.videoHeight || 3)
      // mirror so moving your hand right moves it right on screen; scale x for true proportions
      const hands: Pt[][] = (res.landmarks ?? []).map((h) => h.map((p) => ({ x: (1 - p.x) * aspect, y: p.y })))
      // 3D points in metres: hand shape (like 👍) reads the same however the hand faces the camera
      const world: Pt3[][] = (res.worldLandmarks ?? []).map((h) => h.map((p) => ({ x: p.x, y: p.y, z: p.z })))

      // ---- draw the skeleton
      const ctx = cv.getContext('2d')!
      const W = (cv.width = cv.clientWidth * devicePixelRatio)
      const H = (cv.height = cv.clientHeight * devicePixelRatio)
      ctx.clearRect(0, 0, W, H)
      for (const h of hands) {
        const g = gestureRef.current
        ctx.strokeStyle = g === 'zoom' ? '#3dffa8' : g === 'paused' || g === 'thumb' ? '#ffb547' : '#3fe0ff'
        ctx.lineWidth = 2 * devicePixelRatio
        ctx.shadowColor = ctx.strokeStyle
        ctx.shadowBlur = 8
        ctx.beginPath()
        for (const [a, b] of BONES) {
          ctx.moveTo((h[a].x / aspect) * W, h[a].y * H)
          ctx.lineTo((h[b].x / aspect) * W, h[b].y * H)
        }
        ctx.stroke()
        ctx.fillStyle = '#e8fbff'
        for (const p of h) {
          ctx.beginPath()
          ctx.arc((p.x / aspect) * W, p.y * H, 2.4 * devicePixelRatio, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // ---- calibration: measure your open hand, then your fist
      const ph = phaseRef.current
      if (ph === 'calib-open' || ph === 'calib-fist') {
        const el = now - phaseStart.current
        setCountdown(Math.max(0, Math.ceil((READY_MS + SAMPLE_MS - el) / 1000)))
        setNoHand(el > READY_MS && hands.length === 0)
        if (el > READY_MS && hands.length === 1) {
          samples.current.push(openness(hands[0]))
          if (ph === 'calib-open') heightSamples.current.push(palmCenter(hands[0]).y)
        }
        if (el > READY_MS + SAMPLE_MS) {
          if (samples.current.length < 5) {
            // no hand seen: give it more time
            phaseStart.current = now - READY_MS
            return
          }
          const m = median(samples.current)
          if (ph === 'calib-open') {
            openSample.current = m
            sfx.click()
            setPhase('calib-fist')
          } else finishCalib(openSample.current, m)
        }
        return
      }
      if (ph !== 'running') return

      // ---- gestures → Project Bay
      const out = engine.current.update(hands, now, live.current.allowSwipe, world.length === hands.length ? world : undefined)
      const hold = out.thumbHold ?? null
      if (hold !== holdRef.current) {
        holdRef.current = hold
        setThumbHold(hold)
      }
      if (out.toggled) {
        setPaused(out.toggled === 'pause')
        if (out.toggled === 'pause') sfx.click()
        else sfx.confirm()
        setFlash(out.toggled === 'pause' ? '⏸ PAUSED · hand moves are ignored' : '▶ RESUMED')
        setTimeout(() => setFlash(null), 1200)
      }
      if (out.gesture !== gestureRef.current) {
        gestureRef.current = out.gesture
        setGesture(out.gesture)
      }
      if (out.explode !== undefined && Math.abs(out.explode - lastSent.current) > 0.002) {
        lastSent.current = out.explode
        live.current.onExplode(out.explode)
      }
      if (out.twist !== undefined) cam.current.yaw = out.twist
      if (out.tilt !== undefined) cam.current.pitch = out.tilt
      if (out.explode !== undefined && out.twist !== undefined && out.tilt !== undefined) {
        const deg = Math.round((out.twist * 180) / Math.PI / 5) * 5
        const tl = Math.round(out.tilt * 100)
        const tilt = tl === 0 ? '⇅ 0' : tl < 0 ? `▲ ${-tl}%` : `▼ ${tl}%`
        const r = `✋ ${Math.round(out.explode * 100)}% · ↻ ${deg > 0 ? '+' : ''}${deg}° · ${tilt}`
        setReadout(r)
      }
      const hy = out.handY ?? null
      if (hy === null ? handYRef.current !== null : handYRef.current === null || Math.abs(hy - handYRef.current) > 0.01) {
        handYRef.current = hy
        setHandY(hy)
      }
      if (out.zoom) cam.current.zoomLog += Math.log(out.zoom)
      if (out.swipe) {
        live.current.onSwipe(out.swipe)
        setFlash(out.swipe > 0 ? 'NEXT STEP ›' : '‹ PREVIOUS STEP')
        setTimeout(() => setFlash(null), 900)
      }
    }
    tick()
  }

  const start = async () => {
    sfx.click()
    setError('')
    setPhase('loading')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam')
      const [s, tracker] = await Promise.all([
        navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false }),
        loadHandTracker(),
      ])
      if (phaseRef.current !== 'loading') {
        // turned off while loading
        s.getTracks().forEach((tr) => tr.stop())
        return
      }
      stream.current = s
      const v = video.current!
      v.srcObject = s
      await v.play()
      setPhase('calib-open')
      loop(tracker)
    } catch (e) {
      stop()
      const name = (e as Error)?.name
      setError(
        name === 'NotAllowedError'
          ? 'Camera permission was blocked. Allow the camera for this site in the browser’s address bar, then try again.'
          : name === 'NotFoundError' || (e as Error)?.message === 'nocam'
            ? 'No webcam found.'
            : 'Hand tracker couldn’t start. Try reloading the page.',
      )
      phaseRef.current = 'error'
      setPhaseState('error')
    }
  }

  const recalibrate = () => {
    sfx.click()
    setPhase('calib-open')
  }
  const skipCalib = () => finishCalib(DEFAULT_CALIB.open, DEFAULT_CALIB.fist)

  const on = phase !== 'off' && phase !== 'error'

  return (
    <div className={`hand-ctl ${on ? 'on' : ''}`}>
      <button
        className={`btn hand-btn ${on ? 'solid' : ''}`}
        onClick={on ? () => (sfx.click(), stop()) : start}
        aria-pressed={on}
        title="Control the model with your hand through the webcam. Video stays on this computer."
      >
        ✋ {on ? 'HAND CONTROL ON' : 'HAND CONTROL'}
      </button>
      {phase === 'error' && <div className="hand-err">{error}</div>}
      <div className={`hand-cam ${paused ? 'paused' : ''}`} hidden={!on}>
        <video ref={video} playsInline muted />
        <canvas ref={canvas} />
        {phase === 'loading' && <div className="hand-msg">Starting camera + hand tracker…</div>}
        {(phase === 'calib-open' || phase === 'calib-fist') && (
          <div className="hand-msg">
            <b>{phase === 'calib-open' ? 'SHOW AN OPEN HAND ✋' : 'NOW MAKE A FIST ✊'}</b>
            <span className="mono">{noHand ? '…' : countdown}</span>
            <span className="dim">
              {noHand ? 'Can’t see your hand · hold it up, palm to the camera' : `Step ${phase === 'calib-open' ? 1 : 2} of 2 · sets your range`}
            </span>
            <button className="hand-skip" onClick={skipCalib}>skip</button>
          </div>
        )}
        {phase === 'running' && (
          <div className="tilt-gauge" title="Hand height: higher = look from above, lower = from the side">
            <span className="tilt-lbl top">▲ TOP</span>
            <span className="tilt-lbl bot">▼ SIDE</span>
            <span className="tilt-band" style={{ top: `${(engine.current.neutralY - 0.15) * 100}%`, height: '30%' }} />
            <span className="tilt-zero" style={{ top: `${engine.current.neutralY * 100}%` }} />
            {handY !== null && !paused && <span className="tilt-dot" style={{ top: `${Math.min(98, Math.max(2, handY * 100))}%` }} />}
          </div>
        )}
        {phase === 'running' && thumbHold !== null && (
          <div className="thumb-hold">
            <span className="mono">👍 {thumbHold >= 1 ? (paused ? 'PAUSED' : 'RESUMED') : paused ? 'HOLD TO RESUME' : 'HOLD TO PAUSE'}</span>
            <i style={{ width: `${Math.round(thumbHold * 100)}%` }} />
          </div>
        )}
        {phase === 'running' && (
          <div className={`hand-gesture mono ${gesture}`}>{gesture === 'hand' && readout ? readout : GESTURE_LABEL[gesture]}</div>
        )}
        {flash && <div className="hand-flash mono">{flash}</div>}
      </div>
      {phase === 'running' && (
        <div className="hand-help mono">
          <span>✋↔✊ explode</span>
          <span>↺↻ twist · turn</span>
          <span>⇅ hand height · tilt</span>
          <span>🙌 zoom</span>
          <span>👍 hold · pause</span>
          {allowSwipe && <span>↔ swipe · step</span>}
          <button onClick={recalibrate}>recalibrate</button>
        </div>
      )}
    </div>
  )
}
