import { useCallback, useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { sfx } from '../lib/sfx'
import { useLab } from '../store/useLab'

type Line = { label: string; value: string; cls: string; shown: string; done: boolean }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const WIDTH = 36

export function BootSequence({ onDone }: { onDone: () => void }) {
  const partCount = useLab((s) => s.parts.length)
  const soundOn = useLab((s) => s.soundOn)
  const toggleSound = useLab((s) => s.toggleSound)
  const [phase, setPhase] = useState<'idle' | 'running'>('idle')
  const [lines, setLines] = useState<Line[]>([])
  const [welcome, setWelcome] = useState('')
  const [lightsOn, setLightsOn] = useState([false, false, false])
  const [pct, setPct] = useState(0)

  const root = useRef<HTMLDivElement>(null)
  const shutter = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLDivElement>(null)
  const cancelled = useRef(false)
  const finished = useRef(false)

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    cancelled.current = true
    gsap.killTweensOf([shutter.current, room.current, title.current])
    gsap.to(root.current, {
      opacity: 0,
      scale: 1.04,
      filter: 'blur(8px)',
      duration: 0.7,
      ease: 'power2.in',
      onComplete: onDone,
    })
  }, [onDone])

  const run = useCallback(async () => {
    setPhase('running')
    sfx.rumble(2.4)

    gsap.to(shutter.current, { yPercent: -100, duration: 2.4, ease: 'power2.inOut' })
    gsap.to(room.current, { opacity: 1, duration: 1.4, delay: 0.5 })

    // ceiling lights stutter on, one by one
    const flick = async (i: number, pattern: number[]) => {
      for (let k = 0; k < pattern.length; k++) {
        if (cancelled.current) return
        setLightsOn((l) => l.map((v, j) => (j === i ? k % 2 === 0 : v)))
        sfx.flicker()
        await sleep(pattern[k])
      }
      setLightsOn((l) => l.map((v, j) => (j === i ? true : v)))
    }
    void (async () => {
      await sleep(900)
      await flick(0, [60, 90, 40, 220, 50])
      await flick(1, [40, 160, 60, 60, 40])
      await flick(2, [80, 50, 120, 40])
    })()

    gsap.fromTo(
      title.current,
      { opacity: 0, letterSpacing: '0.6em', filter: 'blur(10px)' },
      { opacity: 1, letterSpacing: '0.12em', filter: 'blur(0px)', duration: 1.4, delay: 1.6, ease: 'expo.out' },
    )

    await sleep(2300)
    const entries: [string, string, string][] = [
      ['POWER BUS', 'ONLINE', 'green'],
      ['LOADING PARTS REGISTRY', `${partCount} ITEMS`, 'green'],
      ['HOLO-BENCH CALIBRATION', 'OK', 'green'],
      ['ROVER LINK (PI 3B+)', 'STANDBY', 'amber'],
      ['MISSION LOG', 'SYNCED', 'green'],
    ]
    for (let i = 0; i < entries.length; i++) {
      if (cancelled.current) return
      const [label, value, cls] = entries[i]
      const full = `${label} ${'.'.repeat(Math.max(3, WIDTH - label.length))} `
      setLines((ls) => [...ls, { label, value, cls, shown: '', done: false }])
      for (let c = 1; c <= full.length; c += 2) {
        if (cancelled.current) return
        setLines((ls) => ls.map((l, j) => (j === i ? { ...l, shown: full.slice(0, c) } : l)))
        await sleep(9)
      }
      setLines((ls) => ls.map((l, j) => (j === i ? { ...l, shown: full, done: true } : l)))
      setPct(Math.round(((i + 1) / entries.length) * 100))
      sfx.beep()
      await sleep(140)
    }
    const msg = '> WELCOME BACK, ENGINEER'
    for (let c = 1; c <= msg.length; c++) {
      if (cancelled.current) return
      setWelcome(msg.slice(0, c))
      await sleep(28)
    }
    sfx.confirm()
    await sleep(1000)
    if (!cancelled.current) finish()
  }, [finish, partCount])

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      onDone()
      return
    }
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault()
        finish()
      } else if (e.code === 'Enter' && phase === 'idle') {
        void run()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [finish, run, phase, onDone])

  useEffect(() => {
    // reset on (re)mount: React dev mode mounts twice, so the first cleanup must not stick
    cancelled.current = false
    return () => {
      cancelled.current = true
    }
  }, [])

  return (
    <div className="boot" ref={root} role="dialog" aria-label="Workshop 01 boot sequence">
      <div className="boot-room" ref={room}>
        <div className="boot-spill" />
        <div className="grid-bg" />
        <div className="boot-lights">
          {lightsOn.map((on, i) => (
            <div key={i} className={`boot-light ${on ? 'on' : ''}`} />
          ))}
        </div>
      </div>

      <div className="boot-center" style={{ zIndex: 2 }}>
        <div className="boot-title" ref={title} style={{ opacity: 0 }}>
          WORKSHOP 01
        </div>
        <div className="boot-sub">PROTOTYPE · SIMULATE · BUILD</div>
        <div className="panel boot-log" aria-live="polite">
          {lines.map((l, i) => (
            <div key={i}>
              <span className="dim">[00.{String(12 + i * 183).padStart(3, '0')}] </span>
              {l.shown}
              {l.done && <span className={l.cls}>{l.value}</span>}
            </div>
          ))}
          {welcome && (
            <div className="c">
              {welcome}
              <span className="cursor-blink">_</span>
            </div>
          )}
        </div>
        <div className="boot-bar">
          <div style={{ width: `${pct}%`, transition: 'width .3s' }} />
        </div>
        <div className="boot-foot">
          <span>SYSTEM BOOT {pct}%</span>
          <span>SPACE TO SKIP</span>
        </div>
      </div>

      <div className="boot-shutter" ref={shutter}>
        {Array.from({ length: 24 }, (_, i) => (
          <div key={i} className="slat" />
        ))}
        <div className="bottom-bar" />
        <div className="handle" />
        {phase === 'idle' && (
          <div className="boot-center" style={{ gap: 18 }}>
            <div className="boot-sub" style={{ color: 'var(--text)' }}>WORKSHOP 01 · BAY DOOR LOCKED</div>
            <button className="btn solid" style={{ height: 52, padding: '0 34px', fontSize: 14 }} onClick={() => void run()} autoFocus>
              ⏻ POWER ON
            </button>
            <button className={`icon-btn ${soundOn ? 'on' : ''}`} onClick={toggleSound} aria-pressed={soundOn}>
              {soundOn ? '🔊 SOUND ON' : '🔈 SOUND OFF'}
            </button>
            <div className="boot-sub" style={{ fontSize: 11, letterSpacing: '0.3em' }}>ENTER TO OPEN · SPACE TO SKIP</div>
          </div>
        )}
      </div>

      <button className="btn boot-skip" onClick={finish}>
        SKIP ›
      </button>
    </div>
  )
}
