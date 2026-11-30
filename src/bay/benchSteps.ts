// Turns a Workbench project into Project Bay assembly steps.
import { boardPinLabel } from '../bench/layout'
import type { Project } from '../bench/types'
import type { Part } from '../types'

export interface BenchStep {
  /** what becomes visible / highlighted at this step */
  kind: 'board' | 'part' | 'wires'
  uid: string // 'board' or the placed part uid
  title: string
  text: string
}

export function benchSteps(project: Project, partsById: Map<string, Part>): BenchStep[] {
  const steps: BenchStep[] = [
    {
      kind: 'board',
      uid: 'board',
      title: 'Arduino Uno',
      text: 'Put the Arduino Uno (or your board) on the bench. Keep USB unplugged while wiring.',
    },
  ]
  for (const pl of project.placed) {
    const part = partsById.get(pl.partId)
    if (!part) continue
    steps.push({
      kind: 'part',
      uid: pl.uid,
      title: part.name,
      text: `Place the ${part.name} on the breadboard.${part.status === 'untested' ? ' It is still untested in the Armory, so test it alone first if anything misbehaves.' : ''}`,
    })
  }
  for (const pl of project.placed) {
    const part = partsById.get(pl.partId)
    if (!part) continue
    const links = project.wires
      .map((w) => (w.from.node === pl.uid ? [w.from.pin, w.to] : w.to.node === pl.uid ? [w.to.pin, w.from] : null))
      .filter((x): x is [string, { node: string; pin: string }] => !!x)
      .map(([mine, other]) => {
        if (other.node === 'board') return `${mine} → ${boardPinLabel(other.pin)}`
        const op = project.placed.find((p) => p.uid === other.node)
        return `${mine} → ${partsById.get(op?.partId ?? '')?.name ?? 'part'} ${other.pin}`
      })
    if (!links.length) continue
    steps.push({ kind: 'wires', uid: pl.uid, title: `Wire the ${part.name}`, text: links.join('   ·   ') })
  }
  steps.push({
    kind: 'wires',
    uid: '__done',
    title: 'Power up',
    text: 'Double-check power (red) and ground (grey) wires, plug in USB and upload the code from the Workbench.',
  })
  return steps
}
