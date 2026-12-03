// Lets the assistant drive the site: zone navigation here, Project Bay controls through the bay's own bridge.
import { DEFAULT_FILTERS, useLab } from '../../store/useLab'
import { zoneById } from '../../zones'

export type ActionType = 'nav' | 'subject' | 'mode' | 'explode' | 'step' | 'select' | 'fullscreen' | 'wires' | 'armory'
export interface Action {
  type: ActionType
  value: string
}

export interface BayBridge {
  /** what's on the turntable right now, for the AI */
  context(): Record<string, unknown>
  /** false = couldn't do it (unknown part, project, …) */
  run(a: Action): boolean | void
}

let bay: BayBridge | null = null
let queue: Action[] = []
let queueDone: ((failed: Action[]) => void)[] = []

/** Project Bay calls this while it's open. Actions that arrived before it loaded run now. */
export function registerBay(b: BayBridge) {
  bay = b
  const q = queue
  const done = queueDone
  queue = []
  queueDone = []
  if (q.length) void runSequence(q, 350).then((f) => done.forEach((d) => d(f)))
  return () => {
    if (bay === b) bay = null
  }
}

export const bayContext = () => bay?.context() ?? null

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Runs actions one after another, giving React a moment to re-render between them. */
async function runSequence(actions: Action[], firstDelay = 0): Promise<Action[]> {
  if (firstDelay) await wait(firstDelay)
  const failed: Action[] = []
  for (const a of actions) {
    if (bay?.run(a) === false) failed.push(a)
    await wait(90)
  }
  return failed
}

/** loose match: same letters and digits, ignoring case, spaces and punctuation */
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
export function findByName<T extends { id: string; name: string }>(list: T[], q: string): T | undefined {
  const n = norm(q)
  if (!n) return undefined
  return list.find((x) => x.id === q) ?? list.find((x) => norm(x.name) === n) ?? list.find((x) => norm(x.name).includes(n) || n.includes(norm(x.name)))
}

/** Opens a part's card in the Armory (by id or name). */
function openArmoryPart(q: string): boolean {
  const lab = useLab.getState()
  const part = findByName(lab.parts, q)
  if (!part) return false
  useLab.setState({ filters: DEFAULT_FILTERS })
  lab.select(part.id)
  location.hash = 'armory'
  return true
}

/** Runs the actions; returns the ones that couldn't be done. */
export async function runActions(actions: Action[]): Promise<Action[]> {
  // tidy what the AI sent: "escs: 4× ESCs" -> "escs"; a part view wins over a build-step jump
  actions = actions.map((x) => ({ ...x, value: /^[\w-]+: /.test(x.value) ? x.value.split(':')[0] : x.value }))
  if (actions.some((x) => x.type === 'select')) actions = actions.filter((x) => x.type !== 'step')
  const bayActs: Action[] = []
  const failed: Action[] = []
  for (const a of actions) {
    if (a.type === 'nav') {
      if (zoneById(a.value)) location.hash = a.value
      else failed.push(a)
    } else if (a.type === 'armory') {
      if (!openArmoryPart(a.value)) failed.push(a)
    } else bayActs.push(a)
  }
  if (!bayActs.length) return failed
  if (bay && location.hash === '#bay') return [...failed, ...(await runSequence(bayActs))]
  else {
    // the bay loads on demand: queue the actions until it registers
    queue.push(...bayActs)
    const later = new Promise<Action[]>((res) => queueDone.push(res))
    if (location.hash !== '#bay') location.hash = 'bay'
    return [...failed, ...(await later)]
  }
}
