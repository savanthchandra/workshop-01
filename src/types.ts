export type Status = 'untested' | 'working' | 'dead'

export type Category = 'sensor' | 'output' | 'input' | 'motion' | 'board' | 'mech'

export interface Pin {
  name: string
  desc: string
}

export interface Part {
  id: string
  name: string
  kit: string
  category: Category
  pins: Pin[]
  voltage: string
  description: string
  status: Status
  notes: string
  usedIn: string[]
  /** uploaded picture (small data URL). Files in src/assets/parts/ are picked up automatically by id. */
  image?: string
  /** true for seed entries that still need checking against the physical kit */
  verify?: boolean
}

export const CATEGORY_LABEL: Record<Category, string> = {
  sensor: 'Sensors',
  output: 'Outputs',
  input: 'Input / control',
  motion: 'Motion',
  board: 'Boards & modules',
  mech: 'Mechanical',
}

export const STATUS_LABEL: Record<Status, string> = {
  untested: 'Untested',
  working: 'Working',
  dead: 'Dead',
}
