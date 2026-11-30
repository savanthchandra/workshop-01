// Holo-Sim parts that speak real protocols: DHT11/22 (one-wire), SD card (SPI + FAT16), IR receiver (NEC).
import { FREQ, PinState, type Uno } from './avr'
import type { DeviceView, SimDevice } from './devices'

// ============================================================ DHT11 / DHT22

/**
 * The MCU pulls the line LOW (20 ms for DHT11, ~1 ms for DHT22) and releases it.
 * The sensor answers: 80 µs LOW, 80 µs HIGH, then 40 bits (50 µs LOW + 27 µs HIGH = 0, 70 µs HIGH = 1).
 */
export class Dht implements SimDevice {
  private temp = 26
  private hum = 55
  private lowStart = -1
  private reads = 0
  private flash = 0

  constructor(
    public uid: string,
    private pin: string,
    uno: Uno,
  ) {
    uno.setInput(pin, true) // line idles high (pull-up)
    uno.onState(pin, (state, cycles) => {
      if (state === PinState.Low) {
        this.lowStart = cycles
        return
      }
      if (this.lowStart < 0) return
      const lowUs = ((cycles - this.lowStart) / FREQ) * 1e6
      this.lowStart = -1
      if (lowUs > 400) this.respond(uno, lowUs > 10_000)
    })
  }

  private respond(uno: Uno, dht11: boolean) {
    let bytes: number[]
    const neg = this.temp < 0
    if (dht11) {
      const t = Math.abs(this.temp)
      bytes = [Math.round(this.hum), 0, Math.floor(t), Math.round((t % 1) * 10) | (neg ? 0x80 : 0)]
    } else {
      const h = Math.round(this.hum * 10)
      const t = Math.round(Math.abs(this.temp) * 10) | (neg ? 0x8000 : 0)
      bytes = [h >> 8, h & 0xff, t >> 8, t & 0xff]
    }
    bytes.push(bytes.reduce((a, b) => a + b, 0) & 0xff)

    const wave: [number, boolean][] = [
      [30, true],
      [80, false],
      [80, true],
    ]
    for (const b of bytes)
      for (let i = 7; i >= 0; i--) {
        wave.push([50, false], [(b >> i) & 1 ? 70 : 27, true])
      }
    wave.push([50, false])
    uno.playWave(this.pin, wave, true)
    this.reads++
  }

  frame() {
    if (this.reads) {
      this.flash = 12
      this.reads = 0
    } else if (this.flash) this.flash--
  }
  view(): DeviceView {
    return {
      sliders: [
        { key: 't', label: 'TEMP', min: -10, max: 50, step: 0.5, value: this.temp, unit: '°C' },
        { key: 'h', label: 'HUMIDITY', min: 5, max: 95, step: 1, value: this.hum, unit: '%' },
      ],
      text: this.flash ? 'READ' : undefined,
      glow: this.flash ? { color: '#3fe0ff', level: 0.35 } : undefined,
    }
  }
  setSlider(k: string, v: number) {
    if (k === 't') this.temp = v
    else this.hum = v
  }
}

// ============================================================ SD card

// 8 MB FAT16 "superfloppy": 1 reserved sector, 2 FATs × 32 sectors, 512 root entries, 2 sectors per cluster.
const SECTORS = 16384
const FAT_SECTORS = 32
const ROOT_SECTOR = 1 + 2 * FAT_SECTORS // 65
const ROOT_SECTORS = 32
const DATA_SECTOR = ROOT_SECTOR + ROOT_SECTORS // 97
const SPC = 2

type Blocks = Map<number, Uint8Array>
// cards keep their files between runs (until the page reloads), keyed by project + part
const cards = new Map<string, Blocks>()

function formatCard(): Blocks {
  const blocks: Blocks = new Map()
  const boot = new Uint8Array(512)
  const dv = new DataView(boot.buffer)
  boot.set([0xeb, 0x3c, 0x90], 0)
  boot.set([...'WKSHOP01'].map((c) => c.charCodeAt(0)), 3)
  dv.setUint16(11, 512, true) // bytes per sector
  boot[13] = SPC
  dv.setUint16(14, 1, true) // reserved sectors
  boot[16] = 2 // FATs
  dv.setUint16(17, 512, true) // root entries
  dv.setUint16(19, SECTORS, true)
  boot[21] = 0xf8
  dv.setUint16(22, FAT_SECTORS, true)
  dv.setUint16(24, 32, true)
  dv.setUint16(26, 64, true)
  boot[36] = 0x80
  boot[38] = 0x29
  dv.setUint32(39, 0x0b01d001, true)
  boot.set([...'WORKSHOP01 '].map((c) => c.charCodeAt(0)), 43)
  boot.set([...'FAT16   '].map((c) => c.charCodeAt(0)), 54)
  boot[510] = 0x55
  boot[511] = 0xaa
  blocks.set(0, boot)
  for (const first of [1, 1 + FAT_SECTORS]) {
    const fat = new Uint8Array(512)
    fat.set([0xf8, 0xff, 0xff, 0xff])
    blocks.set(first, fat)
  }
  return blocks
}

const readBlock = (b: Blocks, n: number) => b.get(n) ?? new Uint8Array(512)

export interface SdFile {
  name: string
  size: number
  cluster: number
}

export function listFiles(b: Blocks): SdFile[] {
  const out: SdFile[] = []
  for (let s = 0; s < ROOT_SECTORS; s++) {
    const sec = readBlock(b, ROOT_SECTOR + s)
    for (let e = 0; e < 16; e++) {
      const d = sec.subarray(e * 32, e * 32 + 32)
      if (d[0] === 0) return out
      if (d[0] === 0xe5 || d[11] === 0x0f || d[11] & 0x18) continue
      const str = (a: Uint8Array) => String.fromCharCode(...a).trim()
      const base = str(d.subarray(0, 8))
      const ext = str(d.subarray(8, 11))
      const dv = new DataView(d.buffer, d.byteOffset, 32)
      out.push({ name: (ext ? `${base}.${ext}` : base).toLowerCase(), size: dv.getUint32(28, true), cluster: dv.getUint16(26, true) })
    }
  }
  return out
}

export function readFileBytes(b: Blocks, f: SdFile): Uint8Array {
  const out = new Uint8Array(f.size)
  let pos = 0
  let cl = f.cluster
  let guard = 0
  while (cl >= 2 && cl < 0xfff8 && pos < f.size && guard++ < 20000) {
    for (let i = 0; i < SPC && pos < f.size; i++) {
      const sec = readBlock(b, DATA_SECTOR + (cl - 2) * SPC + i)
      const n = Math.min(512, f.size - pos)
      out.set(sec.subarray(0, n), pos)
      pos += n
    }
    const fatSec = readBlock(b, 1 + Math.floor((cl * 2) / 512))
    cl = fatSec[(cl * 2) % 512] | (fatSec[((cl * 2) % 512) + 1] << 8)
  }
  return out
}

/** SD card in SPI mode (standard capacity, byte addressing). */
export class SdCard implements SimDevice {
  private blocks: Blocks
  private out: number[] = []
  private cmd: number[] = []
  private appCmd = false
  private ready = false
  private writing: { addr: number; phase: 'token' | 'data'; buf: number[] } | null = null
  private activity = 0
  private files: SdFile[] = []

  constructor(
    public uid: string,
    cardKey: string,
    cs: string,
    uno: Uno,
  ) {
    this.blocks = cards.get(cardKey) ?? formatCard()
    cards.set(cardKey, this.blocks)
    uno.addSpiDevice((b) => {
      if (uno.isHigh(cs)) {
        this.cmd = []
        return null // not selected
      }
      const reply = this.out.length ? this.out.shift()! : 0xff
      this.receive(b)
      return reply
    })
    this.files = listFiles(this.blocks)
  }

  private receive(b: number) {
    if (this.writing) {
      const w = this.writing
      if (w.phase === 'token') {
        if (b === 0xfe) w.phase = 'data'
        return
      }
      w.buf.push(b)
      if (w.buf.length === 514) {
        this.blocks.set(w.addr >> 9, Uint8Array.from(w.buf.slice(0, 512)))
        this.writing = null
        this.out = [0x05, 0x00, 0x00] // data accepted, then busy
        this.activity++
      }
      return
    }
    if (this.cmd.length === 0 && (b & 0xc0) !== 0x40) return
    this.cmd.push(b)
    if (this.cmd.length < 6) return
    const [c, a0, a1, a2, a3] = this.cmd
    this.cmd = []
    const index = c & 0x3f
    const arg = ((a0 << 24) | (a1 << 16) | (a2 << 8) | a3) >>> 0
    const app = this.appCmd
    this.appCmd = false
    const r1 = () => (this.ready ? 0x00 : 0x01)

    switch (app && index === 41 ? 'A41' : index) {
      case 0:
        this.ready = false
        this.out = [0xff, 0x01]
        break
      case 8:
        this.out = [0xff, 0x01, 0x00, 0x00, (arg >> 8) & 0x0f, arg & 0xff]
        break
      case 55:
        this.appCmd = true
        this.out = [0xff, r1()]
        break
      case 'A41':
        this.ready = true
        this.out = [0xff, 0x00]
        break
      case 58:
        this.out = [0xff, r1(), 0x80, 0xff, 0x80, 0x00] // powered up, standard capacity
        break
      case 17: {
        const data = readBlock(this.blocks, arg >> 9)
        this.out = [0xff, 0x00, 0xff, 0xfe, ...data, 0xff, 0xff]
        this.activity++
        break
      }
      case 24:
        this.writing = { addr: arg, phase: 'token', buf: [] }
        this.out = [0xff, 0x00]
        break
      case 13:
        this.out = [0xff, 0x00, 0x00]
        break
      case 9:
      case 10:
        this.out = [0xff, 0x00, 0xff, 0xfe, ...new Array(16).fill(0), 0xff, 0xff]
        break
      default:
        this.out = [0xff, r1()]
    }
  }

  frame() {
    if (this.activity) {
      this.files = listFiles(this.blocks)
      this.activity = 0
      this.flash = 10
    } else if (this.flash) this.flash--
  }
  private flash = 0

  view(): DeviceView {
    const total = this.files.reduce((a, f) => a + f.size, 0)
    return {
      text: this.flash ? 'R/W' : `${this.files.length} FILE${this.files.length === 1 ? '' : 'S'}`,
      glow: this.flash ? { color: '#3dffa8', level: 0.35 } : undefined,
      files: this.files.map((f) => ({ name: f.name, size: f.size })),
      filesNote: `${(total / 1024).toFixed(1)} KB on 8 MB card`,
    }
  }

  readFile(name: string) {
    const f = this.files.find((x) => x.name === name)
    return f ? readFileBytes(this.blocks, f) : null
  }
}

// ============================================================ IR receiver + NEC remote

// Common 21-key "Car MP3" kit remote (NEC, address 0x00)
export const REMOTE_KEYS: { key: string; label: string; cmd: number }[] = [
  { key: '1', label: '1', cmd: 0x0c },
  { key: '2', label: '2', cmd: 0x18 },
  { key: '3', label: '3', cmd: 0x5e },
  { key: '4', label: '4', cmd: 0x08 },
  { key: '5', label: '5', cmd: 0x1c },
  { key: '6', label: '6', cmd: 0x5a },
  { key: '7', label: '7', cmd: 0x42 },
  { key: '8', label: '8', cmd: 0x52 },
  { key: '9', label: '9', cmd: 0x4a },
  { key: '0', label: '0', cmd: 0x16 },
  { key: 'play', label: '▶❚❚', cmd: 0x43 },
  { key: 'ch', label: 'CH', cmd: 0x46 },
]

export class IrReceiver implements SimDevice {
  private busyUntil = 0
  private last = ''
  private flash = 0

  constructor(
    public uid: string,
    private pin: string,
    uno: Uno,
  ) {
    uno.setInput(pin, true) // receiver output idles HIGH, goes LOW while it sees IR
  }

  pressKey(key: string, uno: Uno) {
    const k = REMOTE_KEYS.find((x) => x.key === key)
    if (!k || uno.cpu.cycles < this.busyUntil) return
    const wave: [number, boolean][] = [
      [9000, false],
      [4500, true],
    ]
    for (const byte of [0x00, 0xff, k.cmd, ~k.cmd & 0xff])
      for (let i = 0; i < 8; i++) wave.push([562, false], [(byte >> i) & 1 ? 1687 : 562, true]) // LSB first
    wave.push([562, false])
    const len = uno.playWave(this.pin, wave, true, 50)
    this.busyUntil = uno.cpu.cycles + len
    this.last = k.label
    this.flash = 15
  }

  frame() {
    if (this.flash) this.flash--
  }
  view(): DeviceView {
    return {
      keys: REMOTE_KEYS.map(({ key, label }) => ({ key, label })),
      text: this.flash ? `RX ${this.last}` : undefined,
      glow: this.flash ? { color: '#b46bff', level: 0.5 } : undefined,
    }
  }
}
