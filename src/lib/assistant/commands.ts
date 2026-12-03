// Instant commands that don't need the AI: short phrases like "explode", "next step", "go to armory".
// Anything longer, or any question, goes to the AI brain instead.
import type { Action } from './bridge'

export interface LocalResult {
  say: string
  actions: Action[]
  /** "stop" / "be quiet": just stop talking */
  stop?: boolean
}

const QUESTION = /^(what|why|how|which|who|where|when|can|could|does|do|is|are|should|would|will|explain|tell|describe|help)\b/

export function parseCommand(raw: string): LocalResult | null {
  const t = raw.toLowerCase().replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return null
  if (/^(stop|quiet|be quiet|shut up|cancel|never mind|nevermind|silence)$/.test(t)) return { say: '', actions: [], stop: true }
  const words = t.split(' ').length
  if (words > 7 || QUESTION.test(t)) return null

  const acts: Action[] = []
  const says: string[] = []

  // zones
  const zone = t.match(/\b(?:go to|open|show|take me to|switch to|jump to)\s+(?:the\s+)?(hub|home|armou?ry|workbench|bench|project bay|bay|mission(?: control)?|mission ctrl)\b/)
  if (zone) {
    const z = zone[1]
    const id = /hub|home/.test(z) ? 'hub' : /armou?ry/.test(z) ? 'armory' : /bench/.test(z) ? 'workbench' : /mission/.test(z) ? 'mission' : 'bay'
    acts.push({ type: 'nav', value: id })
    says.push(`Opening the ${id === 'bay' ? 'Project Bay' : id === 'mission' ? 'Mission Control' : id}.`)
  }

  // models on the turntable
  const subj = t.match(/\b(f ?450|f four fifty|gps drone|big drone|mini drone|esp ?32 drone|small drone|drone|rover|picar|pi car|car)\b/)
  if (subj && !zone) {
    const s = subj[1]
    const id = /450|four fifty|gps|big/.test(s) ? 'f450' : /drone/.test(s) ? 'drone' : 'rover'
    acts.push({ type: 'subject', value: id })
    says.push(id === 'f450' ? 'Loading the F450 GPS drone.' : id === 'drone' ? 'Loading the ESP32 mini drone.' : 'Loading the PiCar-B rover.')
  }

  // Project Bay mode (before explode/assemble, so "assembly mode" isn't read as "assemble it")
  let modeSet = false
  if (/\b(assembl(?:e|y) mode|build steps|step by step|start (?:the )?build|build it|show (?:me )?how to build)\b/.test(t)) {
    acts.push({ type: 'mode', value: 'assemble' })
    says.push('Assembly mode. Say next step to continue.')
    modeSet = true
  } else if (/\binspect(?: mode)?\b/.test(t)) {
    acts.push({ type: 'mode', value: 'inspect' })
    says.push('Inspect mode.')
    modeSet = true
  } else if (/\b(go live|fly live|live mode|fly it|drive it|let'?s fly|let'?s drive)\b/.test(t)) {
    acts.push({ type: 'mode', value: 'live' })
    says.push('Going live.')
    modeSet = true
  }

  // explode / assemble
  if (!modeSet) {
    if (/\b(explode|blow (?:it )?apart|pull (?:it )?apart|take (?:it )?apart|break (?:it )?apart|open (?:it )?up|expand)\b/.test(t)) {
      const half = /\bhalf|halfway|a bit|little|slightly\b/.test(t)
      acts.push({ type: 'explode', value: half ? '0.5' : '1' })
      says.push(half ? 'Halfway apart.' : 'Exploding.')
    } else if (/\b(assemble|reassemble|put (?:it )?(?:back )?together|close (?:it )?up|collapse|un ?explode|combine)\b/.test(t)) {
      acts.push({ type: 'explode', value: '0' })
      says.push('Putting it back together.')
    }
  }

  // steps
  const stepN = t.match(/\bstep (\d{1,2})\b/)
  if (stepN) {
    acts.push({ type: 'step', value: stepN[1] })
    says.push(`Step ${stepN[1]}.`)
  } else if (/\b(next|next step|forward|continue|go on)\b/.test(t) && !zone) {
    acts.push({ type: 'step', value: 'next' })
    says.push('Next step.')
  } else if (/\b(previous|prev|back|go back|last step|step back)\b/.test(t) && !zone) {
    acts.push({ type: 'step', value: 'prev' })
    says.push('Going back.')
  }

  // full screen / wires
  if (/\b(full ?screen|hologram mode|big screen)\b/.test(t)) {
    const off = /\b(exit|leave|close|off|stop|end|quit)\b/.test(t)
    acts.push({ type: 'fullscreen', value: off ? 'off' : 'on' })
    says.push(off ? 'Leaving full screen.' : 'Full-screen hologram.')
  }
  if (/\b(wires|wiring|cables)\b/.test(t)) {
    const off = /\b(hide|off|remove|no)\b/.test(t)
    acts.push({ type: 'wires', value: off ? 'off' : 'on' })
    says.push(off ? 'Hiding the wires.' : 'Showing the wires.')
  }

  return acts.length ? { say: says.join(' '), actions: acts } : null
}
