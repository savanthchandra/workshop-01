// Converts a Workbench project into Wokwi's diagram.json format.
// Part types and pin names checked against docs.wokwi.com/parts (Nov 2026).
import type { Part } from '../types'
import { BOARD } from './layout'
import type { PinRef, Project } from './types'
import { wireKind } from './layout'

interface Mapping {
  match: RegExp
  type: string
  pins: Record<string, string>
  attrs?: Record<string, string>
  note?: string
}

const MAPPINGS: Mapping[] = [
  { match: /ultrasonic/i, type: 'wokwi-hc-sr04', pins: { VCC: 'VCC', TRIG: 'TRIG', ECHO: 'ECHO', GND: 'GND' } },
  // Wokwi buzzer: pin 1 = negative, pin 2 = positive
  { match: /buzzer/i, type: 'wokwi-buzzer', pins: { S: '2', '-': '1' } },
  { match: /rgb led/i, type: 'wokwi-rgb-led', pins: { R: 'R', G: 'G', B: 'B', '-': 'COM', GND: 'COM' }, attrs: { common: 'cathode' } },
  { match: /push button/i, type: 'wokwi-pushbutton', pins: { S: '1.l', '-': '2.l' } },
  { match: /dht11/i, type: 'wokwi-dht22', pins: { S: 'SDA', '+': 'VCC', '-': 'GND' }, note: 'Wokwi has no DHT11, so it is simulated as a DHT22.' },
  { match: /ir receiver/i, type: 'wokwi-ir-receiver', pins: { S: 'DAT', '+': 'VCC', '-': 'GND' } },
  { match: /sd card/i, type: 'wokwi-microsd-card', pins: { CS: 'CS', SCK: 'SCK', MOSI: 'DI', MISO: 'DO', VCC: 'VCC', GND: 'GND' } },
  { match: /photoresistor/i, type: 'wokwi-photoresistor-sensor', pins: { S: 'AO', '+': 'VCC', '-': 'GND' } },
  { match: /joystick/i, type: 'wokwi-analog-joystick', pins: { '+5V': 'VCC', GND: 'GND', VRx: 'HORZ', VRy: 'VERT', SW: 'SEL' } },
  { match: /servo/i, type: 'wokwi-servo', pins: { Signal: 'PWM', VCC: 'V+', GND: 'GND' } },
  { match: /mpu6050/i, type: 'wokwi-mpu6050', pins: { VCC: 'VCC', GND: 'GND', SCL: 'SCL', SDA: 'SDA', INT: 'INT' } },
  { match: /relay/i, type: 'wokwi-relay-module', pins: { S: 'IN', '+': 'VCC', '-': 'GND' } },
  { match: /rotary encoder/i, type: 'wokwi-ky-040', pins: { CLK: 'CLK', DT: 'DT', SW: 'SW', '+': 'VCC', GND: 'GND' } },
  { match: /pir/i, type: 'wokwi-pir-motion-sensor', pins: { DO: 'OUT', VCC: 'VCC', GND: 'GND' } },
  { match: /ds18b20/i, type: 'wokwi-ds18b20', pins: { S: 'DQ', '+': 'VCC', '-': 'GND' } },
  { match: /analog temperature/i, type: 'wokwi-ntc-temperature-sensor', pins: { S: 'OUT', '+': 'VCC', '-': 'GND' } },
  { match: /gas sensor/i, type: 'wokwi-gas-sensor', pins: { AO: 'AOUT', DO: 'DOUT', '+': 'VCC', GND: 'GND' } },
  { match: /ws2812/i, type: 'wokwi-neopixel', pins: { DIN: 'DIN', VCC: 'VDD', GND: 'VSS', DOUT: 'DOUT' } },
]

const findMapping = (part: Part) => MAPPINGS.find((m) => m.match.test(part.name))

export const wokwiSupported = (part: Part) => !!findMapping(part)

export interface WokwiExport {
  diagram: string
  sketch: string
  libraries: string
  warnings: string[]
}

export function toWokwi(project: Project, partsById: Map<string, Part>): WokwiExport {
  const warnings: string[] = []
  const parts: object[] = [{ type: 'wokwi-arduino-uno', id: 'uno', top: 0, left: 0, attrs: {} }]
  const ids = new Map<string, { id: string; m: Mapping }>()
  const usedIds = new Set<string>()
  let needsRemote = false

  for (const pl of project.placed) {
    const part = partsById.get(pl.partId)
    if (!part) {
      warnings.push('A placed part was deleted from the Armory, so it was skipped.')
      continue
    }
    const m = findMapping(part)
    if (!m) {
      warnings.push(`${part.name}: Wokwi has no matching part, so it was left out. Test it on real hardware.`)
      continue
    }
    const base = m.type.replace('wokwi-', '').replace(/[^a-z0-9]/g, '')
    let n = 1
    while (usedIds.has(`${base}${n}`)) n++
    const id = `${base}${n}`
    usedIds.add(id)
    ids.set(pl.uid, { id, m })
    parts.push({
      type: m.type,
      id,
      // bench coordinates → Wokwi pixels, Uno at the origin
      top: Math.round((pl.y - BOARD.y) * 0.75),
      left: Math.round((pl.x - BOARD.x) * 0.75),
      attrs: m.attrs ?? {},
    })
    if (m.note && !warnings.includes(m.note)) warnings.push(m.note)
    if (m.type === 'wokwi-ir-receiver') needsRemote = true
  }
  if (needsRemote) parts.push({ type: 'wokwi-ir-remote', id: 'remote1', top: 300, left: -260, attrs: {} })

  const end = (ref: PinRef): string | null => {
    if (ref.node === 'board') {
      if (ref.pin === '3.3V') warnings.push('Wokwi does not simulate the 3.3V pin. Use 5V there in the simulation.')
      return `uno:${ref.pin}`
    }
    const e = ids.get(ref.node)
    if (!e) return null
    const p = e.m.pins[ref.pin]
    if (!p) {
      warnings.push(`Pin "${ref.pin}" has no Wokwi equivalent on ${e.m.type}, so that wire was skipped.`)
      return null
    }
    return `${e.id}:${p}`
  }

  const color = { power: 'red', ground: 'black', signal: 'green' } as const
  const connections: [string, string, string, string[]][] = []
  for (const w of project.wires) {
    const a = end(w.from)
    const b = end(w.to)
    if (a && b) connections.push([a, b, color[wireKind(w.from, w.to)], []])
  }

  const diagram = JSON.stringify(
    { version: 1, author: 'Workshop 01', editor: 'wokwi', parts, connections, dependencies: {} },
    null,
    2,
  )

  let sketch = project.code
  if (/DHTTYPE\s+DHT11/.test(sketch) && project.placed.some((p) => /dht11/i.test(partsById.get(p.partId)?.name ?? ''))) {
    sketch = sketch.replace(/#define\s+DHTTYPE\s+DHT11/, '#define DHTTYPE DHT22  // Wokwi simulates DHT22; use DHT11 on the real sensor')
  }

  const libs: string[] = []
  if (/#include\s*<DHT\.h>/.test(sketch)) libs.push('DHT sensor library')
  if (/#include\s*<IRremote/.test(sketch)) libs.push('IRremote')
  if (/#include\s*<Adafruit_NeoPixel/.test(sketch)) libs.push('Adafruit NeoPixel')
  if (/#include\s*<MPU6050/.test(sketch)) libs.push('MPU6050')
  const libraries = libs.length ? `# Wokwi Library List\n${libs.join('\n')}\n` : ''

  return { diagram, sketch, libraries, warnings: [...new Set(warnings)] }
}
