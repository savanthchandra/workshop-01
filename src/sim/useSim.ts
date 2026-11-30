import { useCallback, useEffect, useRef, useState } from 'react'
import type { Project } from '../bench/types'
import type { Part } from '../types'
import { FREQ, Uno } from './avr'
import { buildDevices, type DeviceView, type SimDevice } from './devices'

export type SimStatus = 'idle' | 'compiling' | 'running' | 'error' | 'offline'

export interface SimApi {
  status: SimStatus
  serial: string
  errors: string
  speed: number
  runningCode: string | null
  views: Map<string, DeviceView>
  livePins: Set<string>
  muted: boolean
  run: () => void
  stop: () => void
  clearSerial: () => void
  toggleMute: () => void
  setSlider: (uid: string, key: string, v: number) => void
  setButton: (uid: string, key: string, down: boolean) => void
  pressKey: (uid: string, key: string) => void
  downloadFile: (uid: string, name: string) => void
}

const MAX_SERIAL = 20_000

export function useSim(project: Project | undefined, partsById: Map<string, Part>): SimApi {
  const [status, setStatus] = useState<SimStatus>('idle')
  const [serial, setSerial] = useState('')
  const [errors, setErrors] = useState('')
  const [speed, setSpeed] = useState(1)
  const [muted, setMuted] = useState(false)
  const mutedRef = useRef(false)
  mutedRef.current = muted
  const [runningCode, setRunningCode] = useState<string | null>(null)
  const [, setFrame] = useState(0)

  const live = useRef<{
    uno: Uno
    devices: SimDevice[]
    raf: number
    audio: AudioContext | null
    serialBuf: string
    projectId: string
    cleanup?: () => void
  } | null>(null)

  const stop = useCallback(() => {
    const l = live.current
    if (!l) return
    cancelAnimationFrame(l.raf)
    l.cleanup?.()
    l.devices.forEach((d) => d.dispose?.())
    void l.audio?.close()
    live.current = null
    setRunningCode(null)
    setStatus((s) => (s === 'running' ? 'idle' : s))
  }, [])

  const run = useCallback(async () => {
    if (!project) return
    stop()
    // create audio inside the click so the browser allows sound
    let audio: AudioContext | null = null
    try {
      audio = new AudioContext()
    } catch {
      audio = null
    }
    setStatus('compiling')
    setErrors('')
    let res: { ok: boolean; hex?: string; output?: string; error?: string }
    try {
      const r = await fetch('/api/sim/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: project.code }),
      })
      if (r.status === 404 || r.status === 405 || !r.headers.get('content-type')?.includes('application/json')) {
        throw new Error('offline')
      }
      res = await r.json()
    } catch {
      void audio?.close()
      setStatus('offline')
      setErrors('Holo-Sim compiles locally via arduino-cli (npm run dev), so it is unavailable on static hosting.\nOnline: switch to the WOKWI tab in the right panel to simulate this project in your browser.')
      return
    }
    if (!res.ok || !res.hex) {
      void audio?.close()
      setStatus('error')
      setErrors(res.output || res.error || 'Compile failed')
      return
    }

    const uno = new Uno(res.hex)
    const devices = buildDevices(project, partsById, uno)
    const state: { uno: Uno; devices: SimDevice[]; raf: number; audio: AudioContext | null; serialBuf: string; projectId: string; cleanup?: () => void } = {
      uno,
      devices,
      raf: 0,
      audio,
      serialBuf: '',
      projectId: project.id,
    }
    uno.usart.onByteTransmit = (b) => {
      state.serialBuf += String.fromCharCode(b)
    }
    live.current = state
    setSerial('')
    setRunningCode(project.code)
    setStatus('running')

    // if the page is hidden the frame loop pauses; pause sound too so no tone gets stuck on
    const onVis = () => {
      if (!state.audio) return
      if (document.hidden) void state.audio.suspend()
      else void state.audio.resume()
    }
    document.addEventListener('visibilitychange', onVis)
    state.cleanup = () => document.removeEventListener('visibilitychange', onVis)

    let last = performance.now()
    let simAcc = 0
    let realAcc = 0
    const loop = (now: number) => {
      if (live.current !== state) return
      const dt = Math.min((now - last) / 1000, 0.05) // cap so a slow frame can't stall the page
      last = now
      const cycles = Math.floor(dt * FREQ)
      const t0 = performance.now()
      uno.run(cycles)
      const simDt = cycles / FREQ
      for (const d of devices) d.frame(uno, simDt, mutedRef.current ? null : state.audio)
      if (state.serialBuf) {
        const chunk = state.serialBuf
        state.serialBuf = ''
        setSerial((s) => (s + chunk).slice(-MAX_SERIAL))
      }
      simAcc += simDt
      realAcc += Math.max(dt, (performance.now() - t0) / 1000)
      if (realAcc > 0.5) {
        setSpeed(simAcc / realAcc)
        simAcc = realAcc = 0
      }
      setFrame((f) => f + 1)
      state.raf = requestAnimationFrame(loop)
    }
    state.raf = requestAnimationFrame(loop)
  }, [project, partsById, stop])

  // stop when switching projects or leaving the Workbench
  useEffect(() => {
    if (live.current && live.current.projectId !== project?.id) stop()
  }, [project?.id, stop])
  useEffect(() => stop, [stop])

  // muting silences buzzers immediately
  useEffect(() => {
    if (muted) live.current?.devices.forEach((d) => d.frame(live.current!.uno, 0, null))
  }, [muted])

  const views = new Map<string, DeviceView>()
  const livePins = new Set<string>()
  if (live.current) {
    for (const d of live.current.devices) views.set(d.uid, d.view())
    for (let i = 0; i <= 13; i++) if (live.current.uno.isHigh(String(i))) livePins.add(String(i))
    for (let i = 0; i <= 5; i++) if (live.current.uno.isHigh(`A${i}`)) livePins.add(`A${i}`)
  }

  return {
    status,
    serial,
    errors,
    speed,
    runningCode,
    views,
    livePins,
    muted,
    run: () => void run(),
    stop,
    clearSerial: () => setSerial(''),
    toggleMute: () => setMuted((m) => !m),
    setSlider: (uid, key, v) => live.current?.devices.find((d) => d.uid === uid)?.setSlider?.(key, v),
    pressKey: (uid, key) => {
      const l = live.current
      l?.devices.find((d) => d.uid === uid)?.pressKey?.(key, l.uno)
    },
    downloadFile: (uid, name) => {
      const bytes = live.current?.devices.find((d) => d.uid === uid)?.readFile?.(name)
      if (!bytes) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }))
      a.download = name
      a.click()
      URL.revokeObjectURL(a.href)
    },
    setButton: (uid, key, down) => {
      const l = live.current
      l?.devices.find((d) => d.uid === uid)?.setButton?.(key, down, l.uno)
    },
  }
}
