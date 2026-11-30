import { useCallback, useEffect, useRef, useState } from 'react'
import type { Project } from '../bench/types'
import type { Part } from '../types'
import { FREQ, Uno } from './avr'
import { compileInBrowser, prewarmCompiler } from './browserCompiler'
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
  /** progress text while compiling (e.g. "Loading compiler … 42 %") */
  compileMsg: string
  /** where it compiled and how much of the Uno's memory it uses */
  buildInfo: { where: 'mac' | 'browser'; flash: number | null; max: number } | null
  prewarm: () => void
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
const UNO_FLASH = 32256

/** Program size from the .hex itself (data records), for when the compiler didn't report it. */
const hexBytes = (hex: string) =>
  hex.split('\n').reduce((n, l) => (l.startsWith(':') && l.substr(7, 2) === '00' ? n + parseInt(l.substr(1, 2), 16) : n), 0)

/** "Sketch uses 3550 bytes" from arduino-cli's output */
const flashFrom = (out: string) => {
  const m = out.match(/Sketch uses (\d+) bytes/)
  return m ? Number(m[1]) : null
}

/**
 * Turn "program too big" compiler output into a plain-English explanation (original output kept below).
 * Browser compiler (ld.lld): "section '.text' will not fit in region 'text': overflowed by 64 bytes"
 * Mac compiler (arduino-cli): "Sketch uses 33000 bytes (102%) … Maximum is 32256 bytes." + "Sketch too big"
 */
function explainTooBig(output: string, where: 'mac' | 'browser') {
  let over: number | null = null
  const lld = output.match(/will not fit in region 'text': overflowed by (\d+) bytes/)
  if (lld) over = Number(lld[1])
  const cli = output.match(/Sketch uses (\d+) bytes[\s\S]*?Maximum is (\d+) bytes/)
  if (!lld && cli && /too big/i.test(output)) over = Number(cli[1]) - Number(cli[2])
  if (over === null) return output
  const kb = (over / 1024).toFixed(1)
  const tips = [
    `✕ PROGRAM TOO BIG: it's ${over.toLocaleString()} bytes (${kb} KB) over the Arduino Uno's 32 KB of program memory.`,
    'That limit is the real chip, so this program would not fit on a real Uno either.',
    'Ways to make it fit:',
    '  · Shorten long text in Serial.print(), or wrap it as Serial.print(F("…")) so it stays in flash',
    '  · Remove libraries or features you are not using',
    '  · Shrink big arrays or lookup tables',
    where === 'browser'
      ? '  · Compile it in the local lab: the official compiler (arduino-cli) makes programs 30–90% smaller'
      : '  · If it still will not fit, the project needs a bigger board (e.g. Arduino Mega or ESP32)',
    '',
    'Compiler details:',
  ]
  return `${tips.join('\n')}\n${output}`
}

export function useSim(project: Project | undefined, partsById: Map<string, Part>): SimApi {
  const [status, setStatus] = useState<SimStatus>('idle')
  const [serial, setSerial] = useState('')
  const [errors, setErrors] = useState('')
  const [speed, setSpeed] = useState(1)
  const [muted, setMuted] = useState(false)
  const mutedRef = useRef(false)
  mutedRef.current = muted
  const [runningCode, setRunningCode] = useState<string | null>(null)
  const [compileMsg, setCompileMsg] = useState('')
  const [buildInfo, setBuildInfo] = useState<SimApi['buildInfo']>(null)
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
  const runSeq = useRef(0)

  const stop = useCallback(() => {
    runSeq.current += 1
    const l = live.current
    if (!l) {
      setStatus((s) => (s === 'compiling' ? 'idle' : s))
      setCompileMsg('')
      return
    }
    cancelAnimationFrame(l.raf)
    l.cleanup?.()
    l.devices.forEach((d) => d.dispose?.())
    void l.audio?.close()
    live.current = null
    setRunningCode(null)
    setCompileMsg('')
    setStatus((s) => (s === 'running' || s === 'compiling' ? 'idle' : s))
  }, [])

  const run = useCallback(async () => {
    if (!project) return
    stop()
    const seq = ++runSeq.current
    // create audio inside the click so the browser allows sound
    let audio: AudioContext | null = null
    try {
      audio = new AudioContext()
    } catch {
      audio = null
    }
    setStatus('compiling')
    setErrors('')
    setCompileMsg('Compiling …')
    let res: { ok: boolean; hex?: string; output?: string; error?: string; flash?: number }
    let where: 'mac' | 'browser' = 'browser'

    // 1) Local lab: the official compiler on this Mac (arduino-cli via the dev server)
    let serverRes: typeof res | null = null
    if (import.meta.env.DEV) {
      try {
        const r = await fetch('/api/sim/compile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: project.code }),
        })
        // 503 = arduino-cli missing; anything that isn't JSON = no dev server → use the browser compiler
        if (r.ok && r.headers.get('content-type')?.includes('application/json')) serverRes = await r.json()
      } catch {
        serverRes = null
      }
    }

    if (serverRes) {
      where = 'mac'
      res = { ...serverRes, flash: flashFrom(serverRes.output ?? '') ?? undefined }
    } else {
      // 2) Live site (or no arduino-cli): compile right here in the browser
      const b = await compileInBrowser(project.code, (t) => {
        if (runSeq.current === seq) setCompileMsg(t)
      })
      res = { ok: b.ok, hex: b.hex, output: b.log, flash: b.flash }
      if (runSeq.current !== seq) {
        void audio?.close()
        return
      }
      if (!b.ok && /could not be loaded|crashed|Compiler error/i.test(b.log)) {
        void audio?.close()
        setStatus('offline')
        setCompileMsg('')
        setErrors(`${b.log}\nThe in-browser compiler couldn't start. Check your connection and press RUN again, or use the WOKWI tab.`)
        return
      }
    }
    if (runSeq.current !== seq) {
      void audio?.close()
      return
    }
    setCompileMsg('')
    if (!res.ok || !res.hex) {
      void audio?.close()
      setStatus('error')
      setErrors(explainTooBig(res.output || res.error || 'Compile failed', where))
      return
    }
    setBuildInfo({ where, flash: res.flash ?? hexBytes(res.hex), max: UNO_FLASH })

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

  // stop when switching projects or leaving the Workbench (also cancels any in-flight compile)
  useEffect(() => {
    if ((live.current && live.current.projectId !== project?.id) || status === 'compiling') stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    compileMsg,
    buildInfo,
    prewarm: () => {
      if (!import.meta.env.DEV) void prewarmCompiler()
    },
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
