import { useCallback, useEffect, useRef, useState } from 'react'
import { askBrain, getBackend, pingBrain, setBackend, type Turn } from '../lib/assistant/brain'
import { bayContext, runActions, type Action } from '../lib/assistant/bridge'
import { parseCommand } from '../lib/assistant/commands'
import { canListen, listen, speak, stopSpeaking } from '../lib/assistant/speech'
import { sfx } from '../lib/sfx'
import { useBench } from '../store/useBench'
import { useLab } from '../store/useLab'
import { DRONE_WIRING, F450_WIRING, ROVER_WIRING } from '../bay/wiring'
import { ROVER_PARTS } from '../bay/rover'
import { DRONE_PARTS } from '../bay/drone'
import { F450_PARTS } from '../bay/f450'

type Status = 'idle' | 'listening' | 'thinking' | 'speaking'

interface Line {
  who: 'you' | 'bot' | 'err'
  text: string
}

const VOICE_KEY = 'workshop-01-assistant-voice'

/** Everything the AI should know about the site right now. */
function buildContext() {
  const zone = location.hash.slice(1) || 'hub'
  const parts = useLab.getState().parts.map((p) => `${p.id}: ${p.name} [${p.category}, ${p.status}${p.kit ? `, kit ${p.kit}` : ''}]`)
  const projects = useBench.getState().projects.map((p) => ({ id: p.id, name: p.name, idea: p.idea, stage: p.stage, parts: p.placed.length }))
  // the 3D models and their wiring steps, so the AI can jump to the right one from anywhere
  const steps = (w: typeof ROVER_WIRING) => w.map((x) => `${x.id}: ${x.name}`)
  const models = {
    rover: { name: 'PiCar-B rover', partIds: ROVER_PARTS.map((p) => `${p.id}: ${p.name}`), wiringSteps: steps(ROVER_WIRING) },
    drone: { name: 'ESP32 mini drone', partIds: DRONE_PARTS.map((p) => `${p.id}: ${p.name}`), wiringSteps: steps(DRONE_WIRING) },
    f450: { name: 'F450 autonomous GPS drone', partIds: F450_PARTS.map((p) => `${p.id}: ${p.name}`), wiringSteps: steps(F450_WIRING) },
  }
  return { zone, projectBay: zone === 'bay' ? bayContext() : null, models3d: models, armoryParts: parts, workbenchProjects: projects }
}

export function Assistant() {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [interim, setInterim] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [input, setInput] = useState('')
  const [voiceOn, setVoiceOn] = useState(() => {
    try {
      return localStorage.getItem(VOICE_KEY) !== 'off'
    } catch {
      return true
    }
  })
  const [settings, setSettings] = useState(false)
  const [url, setUrl] = useState(getBackend)
  const [ping, setPing] = useState('')
  const history = useRef<Turn[]>([])
  const stopRef = useRef<(() => void) | null>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const voiceRef = useRef(voiceOn)
  voiceRef.current = voiceOn

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [lines, interim, status])

  const reply = useCallback((text: string, who: Line['who'] = 'bot') => {
    setLines((l) => [...l.slice(-30), { who, text }])
    if (voiceRef.current && text) {
      setStatus('speaking')
      speak(text, () => setStatus((s) => (s === 'speaking' ? 'idle' : s)))
    } else setStatus('idle')
  }, [])

  // say so when an action couldn't be done (e.g. a part that doesn't exist), instead of pretending
  const reportFailed = useCallback((failed: Action[]) => {
    if (!failed.length) return
    const what = failed.map((a) => `${a.type} "${a.value}"`).join(', ')
    setLines((l) => [...l.slice(-30), { who: 'err', text: `I couldn't do that part: ${what} wasn't found.` }])
  }, [])

  const handle = useCallback(
    async (text: string) => {
      const said = text.trim()
      if (!said) return
      setLines((l) => [...l.slice(-30), { who: 'you', text: said }])
      const local = parseCommand(said)
      if (local?.stop) {
        stopSpeaking()
        setStatus('idle')
        return
      }
      if (local) {
        sfx.confirm()
        void runActions(local.actions).then(reportFailed)
        history.current.push({ role: 'user', text: said }, { role: 'model', text: local.say })
        reply(local.say)
        return
      }
      setStatus('thinking')
      history.current.push({ role: 'user', text: said })
      try {
        const r = await askBrain(history.current, buildContext())
        history.current.push({ role: 'model', text: r.say })
        if (r.actions.length) void runActions(r.actions).then(reportFailed)
        reply(r.say || 'Done.')
      } catch (e) {
        history.current.pop()
        sfx.denied()
        reply((e as Error).message, 'err')
      }
    },
    [reply, reportFailed],
  )

  const startListening = useCallback(() => {
    if (!canListen()) {
      setOpen(true)
      setTimeout(() => inputRef.current?.focus(), 50)
      return
    }
    stopSpeaking()
    stopRef.current?.()
    setOpen(true)
    setInterim('')
    setStatus('listening')
    sfx.scan()
    stopRef.current = listen({
      onInterim: setInterim,
      onFinal: (t) => {
        setInterim('')
        void handle(t)
      },
      onEnd: () => {
        stopRef.current = null
        setInterim('')
        setStatus((s) => (s === 'listening' ? 'idle' : s))
      },
      onError: (m) => reply(m, 'err'),
    })
  }, [handle, reply])

  const stopListening = useCallback(() => {
    stopRef.current?.()
  }, [])

  // V = talk (when not typing somewhere), Esc = close
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable
      if ((e.key === 'v' || e.key === 'V') && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        if (status === 'listening') stopListening()
        else startListening()
      } else if (e.key === 'Escape' && open) {
        stopListening()
        stopSpeaking()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open, status, startListening, stopListening])

  const toggleVoice = () => {
    const v = !voiceOn
    setVoiceOn(v)
    if (!v) stopSpeaking()
    try {
      localStorage.setItem(VOICE_KEY, v ? 'on' : 'off')
    } catch {
      /* private mode */
    }
  }

  const statusText = status === 'listening' ? 'LISTENING…' : status === 'thinking' ? 'THINKING…' : status === 'speaking' ? 'SPEAKING' : 'READY'

  return (
    <>
      <button
        className={`asst-fab ${status !== 'idle' ? status : ''} ${open ? 'open' : ''}`}
        onClick={() => (open ? setOpen(false) : startListening())}
        title="HOLO voice assistant (V to talk)"
        aria-label="Open HOLO voice assistant"
      >
        <span className="asst-orb" />
        <span className="mono">HOLO</span>
      </button>

      {open && (
        <div className="asst-panel panel" role="dialog" aria-label="HOLO voice assistant">
          <div className="asst-head">
            <span className={`asst-dot ${status}`} />
            <b>HOLO</b>
            <span className="mono dim">{statusText}</span>
            <span style={{ flex: 1 }} />
            <button className="asst-ic" onClick={toggleVoice} title={voiceOn ? 'Mute spoken replies' : 'Speak replies'} aria-pressed={voiceOn}>
              {voiceOn ? '🔊' : '🔇'}
            </button>
            <button className="asst-ic" onClick={() => setSettings((s) => !s)} title="Settings" aria-pressed={settings}>
              ⚙
            </button>
            <button className="asst-ic" onClick={() => setOpen(false)} title="Close (Esc)">
              ✕
            </button>
          </div>

          {settings && (
            <div className="asst-settings">
              <div className="label" style={{ marginTop: 0 }}>AI backend address</div>
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://workshop-01-assistant.<you>.workers.dev" spellCheck={false} />
              <div className="row-btns">
                <button
                  className="btn"
                  onClick={() => {
                    setBackend(url)
                    setUrl(getBackend())
                    setPing('Saved in this browser.')
                  }}
                >
                  SAVE
                </button>
                <button
                  className="btn"
                  onClick={async () => {
                    setPing('Checking…')
                    setPing(await pingBrain(url || getBackend()))
                  }}
                >
                  TEST
                </button>
              </div>
              {ping && <p className="mono dim asst-ping">{ping}</p>}
            </div>
          )}

          <div className="asst-log" ref={logRef}>
            {lines.length === 0 && (
              <div className="asst-hint">
                <p>
                  Press <b className="c">V</b> or the mic and talk. Try:
                </p>
                <p className="mono dim">“explode the rover” · “next step” · “show the F450 wiring” · “go to armory” · “what does the MPU6050 do?”</p>
              </div>
            )}
            {lines.map((l, i) => (
              <div key={i} className={`asst-line ${l.who}`}>
                {l.text}
              </div>
            ))}
            {interim && <div className="asst-line you interim">{interim}</div>}
            {status === 'thinking' && <div className="asst-line bot thinking">…</div>}
          </div>

          <form
            className="asst-input"
            onSubmit={(e) => {
              e.preventDefault()
              const t = input
              setInput('')
              void handle(t)
            }}
          >
            <button
              type="button"
              className={`asst-mic ${status === 'listening' ? 'on' : ''}`}
              onClick={() => (status === 'listening' ? stopListening() : startListening())}
              disabled={!canListen()}
              title={canListen() ? 'Talk (V)' : 'Voice input needs Chrome, Edge or Safari'}
            >
              🎙
            </button>
            <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder={status === 'listening' ? 'Listening…' : 'Type or press V to talk'} />
            <button type="submit" className="btn solid" disabled={!input.trim() || status === 'thinking'}>
              ›
            </button>
          </form>
        </div>
      )}
    </>
  )
}
