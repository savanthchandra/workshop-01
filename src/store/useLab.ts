import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { SEED_PARTS, SEED_VERSION } from '../data/parts'
import type { Category, Part, Status } from '../types'

export interface Filters {
  q: string
  kit: string | 'all'
  status: Status | 'all'
  category: Category | 'all'
}

interface LabState {
  parts: Part[]
  seedVersion: number
  selectedId: string | null
  filters: Filters
  soundOn: boolean
  bootSeen: boolean
  select: (id: string | null) => void
  setFilter: <K extends keyof Filters>(key: K, value: Filters[K]) => void
  setStatus: (id: string, status: Status) => void
  upsertPart: (part: Part) => void
  deletePart: (id: string) => void
  replaceParts: (parts: Part[]) => void
  resetToSeed: () => void
  toggleSound: () => void
  setBootSeen: (seen: boolean) => void
}

export const DEFAULT_FILTERS: Filters = { q: '', kit: 'all', status: 'all', category: 'all' }

export const useLab = create<LabState>()(
  persist(
    (set) => ({
      parts: SEED_PARTS,
      seedVersion: SEED_VERSION,
      selectedId: null,
      filters: DEFAULT_FILTERS,
      soundOn: false,
      bootSeen: false,
      select: (id) => set({ selectedId: id }),
      setFilter: (key, value) => set((s) => ({ filters: { ...s.filters, [key]: value } })),
      setStatus: (id, status) =>
        set((s) => ({ parts: s.parts.map((p) => (p.id === id ? { ...p, status } : p)) })),
      upsertPart: (part) =>
        set((s) => {
          const exists = s.parts.some((p) => p.id === part.id)
          return {
            parts: exists ? s.parts.map((p) => (p.id === part.id ? part : p)) : [...s.parts, part],
            selectedId: part.id,
          }
        }),
      deletePart: (id) =>
        set((s) => ({
          parts: s.parts.filter((p) => p.id !== id),
          selectedId: s.selectedId === id ? null : s.selectedId,
        })),
      replaceParts: (parts) => set({ parts, selectedId: null }),
      resetToSeed: () => set({ parts: SEED_PARTS, selectedId: null, seedVersion: SEED_VERSION }),
      toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
      setBootSeen: (seen) => set({ bootSeen: seen }),
    }),
    {
      name: 'workshop-01',
      version: 1,
      partialize: (s) => ({
        parts: s.parts,
        seedVersion: s.seedVersion,
        soundOn: s.soundOn,
        bootSeen: s.bootSeen,
      }),
    },
  ),
)

export function filterParts(parts: Part[], f: Filters): Part[] {
  const q = f.q.trim().toLowerCase()
  return parts.filter(
    (p) =>
      (f.kit === 'all' || p.kit === f.kit) &&
      (f.status === 'all' || p.status === f.status) &&
      (f.category === 'all' || p.category === f.category) &&
      (!q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.pins.some((pin) => pin.name.toLowerCase() === q)),
  )
}

export function stats(parts: Part[]) {
  const c = { total: parts.length, working: 0, untested: 0, dead: 0 }
  for (const p of parts) c[p.status]++
  return c
}

/** Validates an imported JSON payload. Throws with a readable message if it isn't a parts list. */
export function parseImport(text: string): Part[] {
  const data = JSON.parse(text)
  const arr = Array.isArray(data) ? data : data?.parts
  if (!Array.isArray(arr)) throw new Error('File has no parts list')
  for (const p of arr) {
    if (typeof p?.id !== 'string' || typeof p?.name !== 'string')
      throw new Error('Every part needs an id and a name')
    if (!['untested', 'working', 'dead'].includes(p.status)) p.status = 'untested'
    p.pins ??= []
    p.usedIn ??= []
    p.notes ??= ''
    p.description ??= ''
  }
  return arr as Part[]
}

export function exportParts(parts: Part[]) {
  const blob = new Blob([JSON.stringify({ app: 'workshop-01', exported: new Date().toISOString(), parts }, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `workshop-01-parts-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}
