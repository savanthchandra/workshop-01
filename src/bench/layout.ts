import type { Part } from '../types'
import type { PinRef, Placed } from './types'

export const VIEW = { w: 960, h: 900 }

// Holographic Arduino Uno. Pin ids match Wokwi's names ("13", "GND.1", "5V", "A0"…).
export const BOARD = { x: 220, y: 40, w: 520, h: 250 }
export const TOP_PINS = ['GND.1', '13', '12', '11', '10', '9', '8', '7', '6', '5', '4', '3', '2', '1', '0']
export const BOTTOM_PINS = ['3.3V', '5V', 'GND.2', 'GND.3', 'VIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5']
export const PWM = new Set(['3', '5', '6', '9', '10', '11'])

export const boardPinLabel = (p: string) => (p.startsWith('GND') ? 'GND' : /^\d+$/.test(p) ? `D${p}` : p)

export interface PinPos {
  x: number
  y: number
  /** direction a wire leaves the pin: -1 up, +1 down */
  dir: -1 | 1
}

export function boardPinPos(pin: string): PinPos | null {
  const t = TOP_PINS.indexOf(pin)
  if (t >= 0) return { x: BOARD.x + 70 + t * 28, y: BOARD.y + 16, dir: -1 }
  const b = BOTTOM_PINS.indexOf(pin)
  if (b >= 0) return { x: BOARD.x + 120 + b * 30, y: BOARD.y + BOARD.h - 16, dir: 1 }
  return null
}

// Part nodes: pins along the top edge so wires rise toward the board.
export const NODE_H = 156
export const nodeWidth = (part: Part | undefined) => Math.max(150, (part?.pins.length ?? 0) * 36 + 24)

export function partPinPos(pl: Placed, part: Part | undefined, pin: string): PinPos | null {
  if (!part) return null
  const i = part.pins.findIndex((p) => p.name === pin)
  if (i < 0) return null
  const w = nodeWidth(part)
  const n = part.pins.length
  const gap = w / (n + 1)
  return { x: pl.x + gap * (i + 1), y: pl.y, dir: -1 }
}

export function pinPos(ref: PinRef, placed: Placed[], partsById: Map<string, Part>): PinPos | null {
  if (ref.node === 'board') return boardPinPos(ref.pin)
  const pl = placed.find((p) => p.uid === ref.node)
  return pl ? partPinPos(pl, partsById.get(pl.partId), ref.pin) : null
}

export function wirePath(a: PinPos, b: PinPos) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y)
  const k = 50 + dist * 0.18
  return `M${a.x},${a.y} C${a.x},${a.y + a.dir * k} ${b.x},${b.y + b.dir * k} ${b.x},${b.y}`
}

export type WireKind = 'power' | 'ground' | 'signal'

const kindOf = (pin: string): WireKind | null => {
  const p = pin.toUpperCase()
  if (p.startsWith('GND') || p === '-' || p === 'M-') return 'ground'
  if (['VCC', '+', '5V', '3.3V', 'VIN', '+5V', 'V+', 'M+'].includes(p)) return 'power'
  return null
}

export const wireKind = (a: PinRef, b: PinRef): WireKind => kindOf(a.pin) ?? kindOf(b.pin) ?? 'signal'

export const WIRE_COLOR: Record<WireKind, string> = {
  power: '#ff5470',
  ground: '#7f97ad',
  signal: '#3fe0ff',
}
