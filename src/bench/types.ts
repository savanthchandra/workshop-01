export type Stage = 'idea' | 'simulated' | 'built'

/** A pin on the Arduino ("board") or on a placed part (its uid). */
export interface PinRef {
  node: string
  pin: string
}

export interface Placed {
  uid: string
  partId: string
  x: number
  y: number
}

export interface Wire {
  id: string
  from: PinRef
  to: PinRef
}

export interface LogEntry {
  id: string
  date: string
  /** project stage when the entry was written */
  stage: Stage
  text: string
  photos: string[]
  /** written automatically (stage changes) */
  auto?: boolean
}

export interface Project {
  id: string
  name: string
  idea: string
  stage: Stage
  placed: Placed[]
  wires: Wire[]
  code: string
  wokwiUrl: string
  log?: LogEntry[]
  created: string
  updated: string
}

export const STAGES: { id: Stage; label: string }[] = [
  { id: 'idea', label: 'IDEA' },
  { id: 'simulated', label: 'SIMULATED' },
  { id: 'built', label: 'BUILT' },
]

export const uid = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
