// Lets the assistant drive the site: zone navigation here, Project Bay controls through the bay's own bridge.
import { zoneById } from '../../zones'

export type ActionType = 'nav' | 'subject' | 'mode' | 'explode' | 'step' | 'select' | 'fullscreen' | 'wires'
export interface Action {
  type: ActionType
  value: string
}

export interface BayBridge {
  /** what's on the turntable right now, for the AI */
  context(): Record<string, unknown>
  run(a: Action): void
}

let bay: BayBridge | null = null
let queue: Action[] = []

/** Project Bay calls this while it's open. Actions that arrived before it loaded run now. */
export function registerBay(b: BayBridge) {
  bay = b
  const q = queue
  queue = []
  if (q.length) void runSequence(q, 350)
  return () => {
    if (bay === b) bay = null
  }
}

export const bayContext = () => bay?.context() ?? null

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Runs actions one after another, giving React a moment to re-render between them. */
async function runSequence(actions: Action[], firstDelay = 0) {
  if (firstDelay) await wait(firstDelay)
  for (const a of actions) {
    bay?.run(a)
    await wait(90)
  }
}

export async function runActions(actions: Action[]) {
  const bayActs: Action[] = []
  for (const a of actions) {
    if (a.type === 'nav') {
      if (zoneById(a.value)) location.hash = a.value
    } else bayActs.push(a)
  }
  if (!bayActs.length) return
  if (bay && location.hash === '#bay') await runSequence(bayActs)
  else {
    // the bay loads on demand: queue the actions until it registers
    queue.push(...bayActs)
    if (location.hash !== '#bay') location.hash = 'bay'
  }
}
