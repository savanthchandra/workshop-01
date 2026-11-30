// Synthesized sound effects (Web Audio). No audio files needed.
import { useLab } from '../store/useLab'

let ctx: AudioContext | null = null
let humNodes: { osc: OscillatorNode; gain: GainNode } | null = null

function ac(): AudioContext | null {
  if (!useLab.getState().soundOn) return null
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.06, slideTo?: number) {
  const a = ac()
  if (!a) return
  const t = a.currentTime
  const osc = a.createOscillator()
  const g = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(g).connect(a.destination)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

export const sfx = {
  click: () => tone(1400, 0.05, 'square', 0.025),
  hover: () => tone(2200, 0.03, 'sine', 0.015),
  beep: () => tone(880, 0.12, 'sine', 0.05),
  denied: () => {
    tone(220, 0.12, 'square', 0.04)
    setTimeout(() => tone(160, 0.18, 'square', 0.04), 120)
  },
  scan: () => tone(400, 0.45, 'sawtooth', 0.025, 1800),
  confirm: () => {
    tone(660, 0.08, 'sine', 0.05)
    setTimeout(() => tone(990, 0.12, 'sine', 0.05), 80)
  },
  rumble: (dur = 2.2) => {
    const a = ac()
    if (!a) return
    const len = Math.floor(a.sampleRate * dur)
    const buf = a.createBuffer(1, len, a.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      // rattling shutter: noise modulated by a slat "clack" rhythm
      const clack = Math.sin(i / a.sampleRate * Math.PI * 2 * 9) > 0.6 ? 1 : 0.45
      d[i] = (Math.random() * 2 - 1) * clack
    }
    const src = a.createBufferSource()
    src.buffer = buf
    const lp = a.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 420
    const g = a.createGain()
    const t = a.currentTime
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.16, t + 0.2)
    g.gain.linearRampToValueAtTime(0.12, t + dur - 0.3)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(lp).connect(g).connect(a.destination)
    src.start()
    // final thunk when the shutter locks open
    setTimeout(() => tone(70, 0.35, 'sine', 0.12, 40), dur * 1000)
  },
  flicker: () => tone(120 + Math.random() * 60, 0.06, 'square', 0.03),
  humOn: () => {
    const a = ac()
    if (!a || humNodes) return
    const osc = a.createOscillator()
    const gain = a.createGain()
    osc.type = 'sine'
    osc.frequency.value = 55
    gain.gain.value = 0
    gain.gain.linearRampToValueAtTime(0.018, a.currentTime + 1.5)
    osc.connect(gain).connect(a.destination)
    osc.start()
    humNodes = { osc, gain }
  },
  humOff: () => {
    if (!humNodes || !ctx) return
    const { osc, gain } = humNodes
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4)
    osc.stop(ctx.currentTime + 0.45)
    humNodes = null
  },
}
