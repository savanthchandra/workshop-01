// Behaviour models for parts on the bench while Holo-Sim runs.
import type { Project } from '../bench/types'
import type { Part } from '../types'
import { FREQ, type Uno } from './avr'
import { Dht, IrReceiver, SdCard } from './protocols'

export interface SimSlider {
  key: string
  label: string
  min: number
  max: number
  step: number
  value: number
  unit: string
}

export interface SimButton {
  key: string
  label: string
  pressed: boolean
}

/** What the bench draws on top of a part while running. */
export interface DeviceView {
  glow?: { color: string; level: number }
  tone?: number
  text?: string
  angle?: number
  sliders?: SimSlider[]
  buttons?: SimButton[]
  keys?: { key: string; label: string }[]
  files?: { name: string; size: number }[]
  filesNote?: string
  unsupported?: string
}

export interface SimDevice {
  uid: string
  frame(uno: Uno, simSeconds: number, audio: AudioContext | null): void
  view(): DeviceView
  setSlider?(key: string, v: number): void
  setButton?(key: string, down: boolean, uno: Uno): void
  pressKey?(key: string, uno: Uno): void
  readFile?(name: string): Uint8Array | null
  dispose?(): void
}

type PinMap = Record<string, string> // part pin name → Arduino pin ("9", "A0")

const isSignal = (boardPin: string) => /^(\d+|A[0-5])$/.test(boardPin)

// ---------------------------------------------------------------- outputs

class Led implements SimDevice {
  private levels: Record<string, number> = {}
  private t = 0
  constructor(
    public uid: string,
    private pins: PinMap,
    private part: Part,
    uno: Uno,
  ) {
    for (const p of Object.values(pins)) uno.watch(p)
  }
  frame(uno: Uno, dt: number) {
    this.t += dt
    for (const [name, pin] of Object.entries(this.pins)) this.levels[name] = uno.takeStats(pin).duty
  }
  view(): DeviceView {
    const l = this.levels
    const n = this.part.name.toLowerCase()
    if ('R' in this.pins || 'G' in this.pins || 'B' in this.pins) {
      const r = l.R ?? 0
      const g = l.G ?? 0
      const b = l.B ?? 0
      const level = Math.max(r, g, b)
      // normalise so the brightest channel is full (hue), brightness goes in `level`
      const c = (x: number) => (level > 0 ? Math.round((x / level) * 255) : 0)
      return { glow: { color: `rgb(${c(r)},${c(g)},${c(b)})`, level } }
    }
    const level = Math.max(0, ...Object.values(l))
    if (n.includes('7-colour')) return { glow: { color: `hsl(${(this.t * 120) % 360} 100% 60%)`, level } }
    if (n.includes('laser')) return { glow: { color: '#ff3355', level } }
    if (n.includes('ir transmitter')) return { glow: { color: '#b46bff', level }, text: level ? 'IR' : undefined }
    return { glow: { color: '#3fe0ff', level } }
  }
}

class Buzzer implements SimDevice {
  private freq = 0
  private osc: OscillatorNode | null = null
  private gain: GainNode | null = null
  private lastEdge = -1
  private halfSum = 0
  private halfCount = 0
  constructor(
    public uid: string,
    private pin: string,
    private active: boolean,
    uno: Uno,
  ) {
    uno.watch(pin)
    // frequency from the time between pin flips: exact even if a beep starts mid-frame
    uno.onEdge((p, _high, cycles) => {
      if (p !== pin) return
      if (this.lastEdge >= 0) {
        const half = cycles - this.lastEdge
        if (half < FREQ / 40) {
          this.halfSum += half
          this.halfCount++
        }
      }
      this.lastEdge = cycles
    })
  }
  frame(uno: Uno, _dt: number, audio: AudioContext | null) {
    const { duty } = uno.takeStats(this.pin)
    let f = this.halfCount >= 2 ? FREQ / (2 * (this.halfSum / this.halfCount)) : 0
    this.halfSum = this.halfCount = 0
    if (f < 30) f = this.active && duty > 0.5 ? 2300 : 0
    this.freq = f
    if (!audio) {
      this.gain?.gain.setValueAtTime(0, this.gain.context.currentTime)
      return
    }
    if (!this.osc) {
      this.osc = audio.createOscillator()
      this.gain = audio.createGain()
      this.osc.type = 'square'
      this.gain.gain.value = 0
      this.osc.connect(this.gain).connect(audio.destination)
      this.osc.start()
    }
    const t = audio.currentTime
    if (f > 0) this.osc.frequency.setTargetAtTime(Math.min(f, 12000), t, 0.005)
    this.gain!.gain.setTargetAtTime(f > 0 ? 0.035 : 0, t, 0.008)
  }
  view(): DeviceView {
    return { tone: this.freq }
  }
  dispose() {
    try {
      this.osc?.stop()
    } catch {
      /* already stopped */
    }
    this.osc?.disconnect()
  }
}

class Relay implements SimDevice {
  private on = false
  constructor(
    public uid: string,
    private pin: string,
  ) {}
  frame(uno: Uno) {
    this.on = uno.isHigh(this.pin)
  }
  view(): DeviceView {
    return { glow: { color: '#3dffa8', level: this.on ? 0.7 : 0 }, text: this.on ? 'CLICK · ON' : 'OFF' }
  }
}

/** Hobby servo: angle from the pulse width (544–2400 µs, Servo library defaults). */
class Servo implements SimDevice {
  private angle = 90
  private riseAt = -1
  constructor(
    public uid: string,
    pin: string,
    uno: Uno,
  ) {
    uno.onEdge((p, high, cycles) => {
      if (p !== pin) return
      if (high) this.riseAt = cycles
      else if (this.riseAt >= 0) {
        const us = ((cycles - this.riseAt) / FREQ) * 1e6
        if (us > 400 && us < 2700) this.angle = Math.round(((us - 544) / (2400 - 544)) * 180)
        this.riseAt = -1
      }
    })
  }
  frame() {}
  view(): DeviceView {
    return { angle: Math.max(0, Math.min(180, this.angle)), text: `${Math.max(0, Math.min(180, this.angle))}°` }
  }
}

// ---------------------------------------------------------------- inputs

class Ultrasonic implements SimDevice {
  // start far away (beyond typical alarm ranges) so sketches begin quiet
  private cm = 200
  private pings = 0
  private shown = 0
  constructor(
    public uid: string,
    pins: PinMap,
    uno: Uno,
  ) {
    const trig = pins.TRIG
    const echo = pins.ECHO
    if (!trig || !echo) return
    uno.setInput(echo, false)
    uno.onEdge((p, high) => {
      if (p !== trig || high) return // act on the falling edge of the trigger pulse
      this.pings++
      const startDelay = 0.0002 * FREQ // sensor fires its burst ~200 µs later
      const width = this.cm * 58e-6 * FREQ // echo high for 58 µs per cm
      uno.cpu.addClockEvent(() => uno.setInput(echo, true), startDelay)
      uno.cpu.addClockEvent(() => uno.setInput(echo, false), startDelay + width)
    })
  }
  frame() {
    this.shown = this.pings
    this.pings = 0
  }
  view(): DeviceView {
    return {
      sliders: [{ key: 'cm', label: 'DISTANCE', min: 2, max: 400, step: 1, value: this.cm, unit: 'cm' }],
      text: this.shown ? 'PING' : undefined,
    }
  }
  setSlider(_k: string, v: number) {
    this.cm = v
  }
}

/** Analog-style sensor: a slider drives AO (voltage) and DO (threshold). */
class AnalogSensor implements SimDevice {
  private v = 50
  constructor(
    public uid: string,
    private pins: PinMap,
    private label: string,
    private uno: Uno,
  ) {
    this.apply()
  }
  private apply() {
    for (const [name, pin] of Object.entries(this.pins)) {
      if (!isSignal(pin)) continue
      if (/^A[0-5]$/.test(pin) && name !== 'DO') this.uno.setAnalog(pin, (this.v / 100) * 5)
      else this.uno.setInput(pin, this.v > 50)
    }
  }
  frame() {}
  view(): DeviceView {
    return { sliders: [{ key: 'v', label: this.label, min: 0, max: 100, step: 1, value: this.v, unit: '%' }] }
  }
  setSlider(_k: string, v: number) {
    this.v = v
    this.apply()
  }
}

class Joystick implements SimDevice {
  private x = 50
  private y = 50
  private pressed = false
  constructor(
    public uid: string,
    private pins: PinMap,
    private uno: Uno,
  ) {
    this.apply()
  }
  private apply() {
    if (this.pins.VRx) this.uno.setAnalog(this.pins.VRx, (this.x / 100) * 5)
    if (this.pins.VRy) this.uno.setAnalog(this.pins.VRy, (this.y / 100) * 5)
    if (this.pins.SW) this.uno.setInput(this.pins.SW, !this.pressed)
  }
  frame() {}
  view(): DeviceView {
    return {
      sliders: [
        { key: 'x', label: 'X', min: 0, max: 100, step: 1, value: this.x, unit: '' },
        { key: 'y', label: 'Y', min: 0, max: 100, step: 1, value: this.y, unit: '' },
      ],
      buttons: this.pins.SW ? [{ key: 'sw', label: 'CLICK', pressed: this.pressed }] : [],
    }
  }
  setSlider(k: string, v: number) {
    if (k === 'x') this.x = v
    else this.y = v
    this.apply()
  }
  setButton(_k: string, down: boolean) {
    this.pressed = down
    this.apply()
  }
}

/** Momentary digital input: buttons, tilt/reed/knock switches, PIR, IR obstacle… */
class Switch implements SimDevice {
  private pressed = false
  constructor(
    public uid: string,
    private pin: string,
    private label: string,
    private activeLow: boolean,
    uno: Uno,
  ) {
    uno.setInput(pin, activeLow) // idle level
  }
  frame() {}
  view(): DeviceView {
    return { buttons: [{ key: 'b', label: this.label, pressed: this.pressed }], glow: this.pressed ? { color: '#ffb547', level: 0.5 } : undefined }
  }
  setButton(_k: string, down: boolean, uno: Uno) {
    this.pressed = down
    uno.setInput(this.pin, this.activeLow ? !down : down)
  }
}

class Unsupported implements SimDevice {
  constructor(
    public uid: string,
    private why: string,
  ) {}
  frame() {}
  view(): DeviceView {
    return { unsupported: this.why }
  }
}

// ---------------------------------------------------------------- factory

const SWITCHES: [RegExp, string, boolean][] = [
  [/push button/i, 'PRESS', true],
  [/tilt|magic light cup/i, 'TILT', true],
  [/reed/i, 'MAGNET', true],
  [/knock/i, 'KNOCK', true],
  [/vibration|shock/i, 'SHAKE', true],
  [/hall magnetic/i, 'MAGNET', true],
  [/pir/i, 'MOTION', false],
  [/obstacle/i, 'OBSTACLE', true],
  [/line track/i, 'BLACK LINE', false],
  [/light-blocking/i, 'BLOCK', false],
]

const ANALOG: [RegExp, string][] = [
  [/photoresistor/i, 'LIGHT'],
  [/sound/i, 'SOUND'],
  [/gas/i, 'GAS'],
  [/flame/i, 'FLAME'],
  [/water level/i, 'WATER'],
  [/soil/i, 'MOISTURE'],
  [/rain/i, 'RAIN'],
  [/linear hall|analog hall/i, 'MAGNET'],
  [/analog temperature|digital temperature/i, 'HEAT'],
  [/touch/i, 'TOUCH'],
  [/heartbeat/i, 'PULSE'],
]

export function buildDevices(project: Project, partsById: Map<string, Part>, uno: Uno): SimDevice[] {
  const out: SimDevice[] = []
  for (const pl of project.placed) {
    const part = partsById.get(pl.partId)
    if (!part) continue
    // which Arduino pin each of this part's pins is wired to
    const pins: PinMap = {}
    for (const w of project.wires) {
      const [mine, other] = w.from.node === pl.uid ? [w.from, w.to] : w.to.node === pl.uid ? [w.to, w.from] : [null, null]
      if (mine && other?.node === 'board') pins[mine.pin] = other.pin
    }
    const signal: PinMap = Object.fromEntries(Object.entries(pins).filter(([, b]) => isSignal(b)))
    const first = Object.values(signal)[0]
    const n = part.name.toLowerCase()

    if (n.includes('dht')) signal.S ? out.push(new Dht(pl.uid, signal.S, uno)) : out.push(new Unsupported(pl.uid, 'WIRE S TO A PIN'))
    else if (n.includes('sd card')) signal.CS ? out.push(new SdCard(pl.uid, `${project.id}:${pl.uid}`, signal.CS, uno)) : out.push(new Unsupported(pl.uid, 'WIRE CS TO A PIN'))
    else if (n.includes('ir receiver')) signal.S ? out.push(new IrReceiver(pl.uid, signal.S, uno)) : out.push(new Unsupported(pl.uid, 'WIRE S TO A PIN'))
    else if (n.includes('ultrasonic')) out.push(new Ultrasonic(pl.uid, signal, uno))
    else if (n.includes('buzzer')) first ? out.push(new Buzzer(pl.uid, first, n.includes('active'), uno)) : out.push(new Unsupported(pl.uid, 'NOT WIRED'))
    else if (n.includes('joystick')) out.push(new Joystick(pl.uid, signal, uno))
    else if (n.includes('servo')) first ? out.push(new Servo(pl.uid, first, uno)) : out.push(new Unsupported(pl.uid, 'NOT WIRED'))
    else if (n.includes('relay')) first ? out.push(new Relay(pl.uid, first)) : out.push(new Unsupported(pl.uid, 'NOT WIRED'))
    else if (/led|laser|ir transmitter/.test(n) && !n.includes('ws2812')) out.push(new Led(pl.uid, signal, part, uno))
    else {
      const sw = SWITCHES.find(([re]) => re.test(n))
      const an = ANALOG.find(([re]) => re.test(n))
      if (sw && first) out.push(new Switch(pl.uid, first, sw[1], sw[2], uno))
      else if (an && first) out.push(new AnalogSensor(pl.uid, signal, an[1], uno))
      else if (!first && (sw || an)) out.push(new Unsupported(pl.uid, 'NOT WIRED'))
      else out.push(new Unsupported(pl.uid, 'NOT SIMULATED YET · USE WOKWI'))
    }
  }
  return out
}
