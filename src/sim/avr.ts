// Holo-Sim core: an ATmega328P (Arduino Uno) running real compiled sketches via avr8js.
import {
  AVRADC,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRUSART,
  CPU,
  PinState,
  adcConfig,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
} from 'avr8js'

export const FREQ = 16_000_000
type PortName = 'B' | 'C' | 'D'

/** Arduino pin name ("13", "A0") → AVR port + bit. */
export function pinToPort(pin: string): { port: PortName; bit: number } | null {
  if (/^A[0-5]$/.test(pin)) return { port: 'C', bit: Number(pin[1]) }
  if (/^\d+$/.test(pin)) {
    const n = Number(pin)
    if (n <= 7) return { port: 'D', bit: n }
    if (n <= 13) return { port: 'B', bit: n - 8 }
  }
  return null
}

function portBitToPin(port: PortName, bit: number): string | null {
  if (port === 'D') return String(bit)
  if (port === 'B') return bit <= 5 ? String(bit + 8) : null
  return bit <= 5 ? `A${bit}` : null
}

/** Parse Intel HEX into flash memory. */
function loadHex(hex: string, flash: Uint8Array) {
  for (const raw of hex.split('\n')) {
    const line = raw.trim()
    if (line[0] !== ':') continue
    const count = parseInt(line.substr(1, 2), 16)
    const addr = parseInt(line.substr(3, 4), 16)
    const type = parseInt(line.substr(7, 2), 16)
    if (type !== 0) continue
    for (let i = 0; i < count; i++) flash[addr + i] = parseInt(line.substr(9 + i * 2, 2), 16)
  }
}

interface PinStats {
  high: number
  total: number
  edges: number
}

export type EdgeListener = (pin: string, high: boolean, cycles: number) => void
export type StateListener = (state: PinState, cycles: number) => void
/** An SPI device: return the byte to send back, or null if not selected (CS high). */
export type SpiDevice = (byteFromMcu: number) => number | null
export { PinState }

export class Uno {
  readonly cpu: CPU
  readonly ports: Record<PortName, AVRIOPort>
  readonly usart: AVRUSART
  readonly adc: AVRADC
  readonly spi: AVRSPI
  readonly timers: AVRTimer[]
  private watched = new Map<string, PinStats>()
  private edgeListeners: EdgeListener[] = []
  private stateWatch = new Map<string, { last: PinState; cbs: StateListener[] }>()
  private spiDevices: SpiDevice[] = []
  private nextSample = 0
  private static SAMPLE = 160 // sample watched pins every 10 µs (for PWM duty)

  constructor(hex: string) {
    const flash = new Uint8Array(0x8000)
    loadHex(hex, flash)
    this.cpu = new CPU(new Uint16Array(flash.buffer))
    this.timers = [timer0Config, timer1Config, timer2Config].map((c) => new AVRTimer(this.cpu, c))
    this.ports = {
      B: new AVRIOPort(this.cpu, portBConfig),
      C: new AVRIOPort(this.cpu, portCConfig),
      D: new AVRIOPort(this.cpu, portDConfig),
    }
    this.usart = new AVRUSART(this.cpu, usart0Config, FREQ)
    this.adc = new AVRADC(this.cpu, adcConfig)
    // SPI bus with nothing attached yet: every transfer reads back 0xFF (like an empty socket),
    // so libraries such as SD fail cleanly instead of waiting forever.
    this.spi = new AVRSPI(this.cpu, spiConfig, FREQ)
    this.spi.onByte = (b) => {
      let reply = 0xff
      for (const dev of this.spiDevices) {
        const r = dev(b)
        if (r !== null) reply = r & 0xff
      }
      this.cpu.addClockEvent(() => this.spi.completeTransfer(reply), this.spi.transferCycles)
    }

    for (const name of ['B', 'C', 'D'] as PortName[]) {
      this.ports[name].addListener((value, old) => {
        // direction / pull-up changes (pinMode) also land here
        for (const [pin, w] of this.stateWatch) {
          const p = pinToPort(pin)
          if (!p || p.port !== name) continue
          const st = this.ports[name].pinState(p.bit)
          if (st !== w.last) {
            w.last = st
            for (const cb of w.cbs) cb(st, this.cpu.cycles)
          }
        }
        const diff = value ^ old
        if (!diff) return
        for (let bit = 0; bit < 8; bit++) {
          if (!(diff & (1 << bit))) continue
          const pin = portBitToPin(name, bit)
          if (!pin) continue
          const high = (value & (1 << bit)) !== 0
          const s = this.watched.get(pin)
          if (s) s.edges++
          for (const l of this.edgeListeners) l(pin, high, this.cpu.cycles)
        }
      })
    }
  }

  onEdge(l: EdgeListener) {
    this.edgeListeners.push(l)
  }

  /** Called when a pin switches between output-low/high and input/pull-up. */
  onState(pin: string, cb: StateListener) {
    const p = pinToPort(pin)
    if (!p) return
    const w = this.stateWatch.get(pin) ?? { last: this.ports[p.port].pinState(p.bit), cbs: [] }
    w.cbs.push(cb)
    this.stateWatch.set(pin, w)
  }

  addSpiDevice(dev: SpiDevice) {
    this.spiDevices.push(dev)
  }

  /** Play a waveform on an input pin: [microseconds, level] segments, then rest at `idle`. */
  playWave(pin: string, segments: [number, boolean][], idle: boolean, startDelayUs = 0) {
    let t = startDelayUs
    for (const [us, level] of segments) {
      const at = Math.round((t / 1e6) * FREQ)
      if (at <= 0) this.setInput(pin, level)
      else this.cpu.addClockEvent(() => this.setInput(pin, level), at)
      t += us
    }
    this.cpu.addClockEvent(() => this.setInput(pin, idle), Math.round((t / 1e6) * FREQ))
    return Math.round((t / 1e6) * FREQ) // total length in cycles
  }

  isHigh(pin: string) {
    const p = pinToPort(pin)
    return p ? this.ports[p.port].pinState(p.bit) === PinState.High : false
  }

  /** Drive an input pin from outside (a button, a sensor's digital output…). */
  setInput(pin: string, high: boolean) {
    const p = pinToPort(pin)
    if (p) this.ports[p.port].setPin(p.bit, high)
  }

  /** Analog voltage (0–5 V) on A0–A5. */
  setAnalog(pin: string, volts: number) {
    if (/^A[0-5]$/.test(pin)) this.adc.channelValues[Number(pin[1])] = Math.max(0, Math.min(5, volts))
  }

  watch(pin: string) {
    if (!this.watched.has(pin)) this.watched.set(pin, { high: 0, total: 0, edges: 0 })
  }

  /** Duty cycle (0–1) and edge count since the last call. */
  takeStats(pin: string) {
    const s = this.watched.get(pin)
    if (!s) return { duty: this.isHigh(pin) ? 1 : 0, edges: 0 }
    const duty = s.total ? s.high / s.total : this.isHigh(pin) ? 1 : 0
    const edges = s.edges
    s.high = s.total = s.edges = 0
    return { duty, edges }
  }

  /** Execute `cycles` CPU cycles. */
  run(cycles: number) {
    const cpu = this.cpu
    const end = cpu.cycles + cycles
    while (cpu.cycles < end) {
      avrInstruction(cpu)
      cpu.tick()
      if (cpu.cycles >= this.nextSample) {
        this.nextSample = cpu.cycles + Uno.SAMPLE
        for (const [pin, s] of this.watched) {
          s.total++
          if (this.isHigh(pin)) s.high++
        }
      }
    }
  }
}
