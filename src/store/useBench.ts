import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { STARTERS } from '../bench/starters'
import { STAGES, uid, type LogEntry, type PinRef, type Project, type Stage } from '../bench/types'

const sameRef = (a: PinRef, b: PinRef) => a.node === b.node && a.pin === b.pin

interface BenchState {
  projects: Project[]
  activeId: string | null
  setActive: (id: string) => void
  createProject: () => string
  deleteProject: (id: string) => void
  patch: (id: string, p: Partial<Pick<Project, 'name' | 'idea' | 'code' | 'wokwiUrl'>>) => void
  setStage: (id: string, stage: Stage) => void
  addPart: (id: string, partId: string, x: number, y: number) => void
  movePart: (id: string, placedUid: string, x: number, y: number) => void
  removePlaced: (id: string, placedUid: string) => void
  addWire: (id: string, from: PinRef, to: PinRef) => boolean
  removeWire: (id: string, wireId: string) => void
  clearWires: (id: string) => void
  replaceProjects: (projects: Project[]) => void
  addLog: (id: string, text: string, photos: string[]) => void
  removeLog: (id: string, logId: string) => void
}

export const useBench = create<BenchState>()(
  persist(
    (set, get) => {
      // apply a change to one project and stamp it as updated
      const edit = (id: string, fn: (p: Project) => Project) =>
        set((s) => ({
          projects: s.projects.map((p) => (p.id === id ? { ...fn(p), updated: new Date().toISOString() } : p)),
        }))

      return {
        projects: STARTERS,
        activeId: STARTERS[0].id,
        setActive: (id) => set({ activeId: id }),
        createProject: () => {
          const t = new Date().toISOString()
          const p: Project = {
            id: uid('p'),
            name: 'New project',
            idea: '',
            stage: 'idea',
            placed: [],
            wires: [],
            code: 'void setup() {\n  \n}\n\nvoid loop() {\n  \n}\n',
            wokwiUrl: '',
            created: t,
            updated: t,
          }
          set((s) => ({ projects: [p, ...s.projects], activeId: p.id }))
          return p.id
        },
        deleteProject: (id) =>
          set((s) => {
            const projects = s.projects.filter((p) => p.id !== id)
            return { projects, activeId: s.activeId === id ? (projects[0]?.id ?? null) : s.activeId }
          }),
        patch: (id, p) => edit(id, (x) => ({ ...x, ...p })),
        setStage: (id, stage) =>
          edit(id, (x) =>
            x.stage === stage
              ? x
              : {
                  ...x,
                  stage,
                  log: [
                    ...(x.log ?? []),
                    { id: uid('l'), date: new Date().toISOString(), stage, text: `Moved to ${STAGES.find((s) => s.id === stage)?.label}`, photos: [], auto: true },
                  ],
                },
          ),
        addLog: (id, text, photos) =>
          edit(id, (x) => ({
            ...x,
            log: [...(x.log ?? []), { id: uid('l'), date: new Date().toISOString(), stage: x.stage, text, photos } satisfies LogEntry],
          })),
        removeLog: (id, logId) => edit(id, (x) => ({ ...x, log: (x.log ?? []).filter((l) => l.id !== logId) })),
        addPart: (id, partId, x, y) => edit(id, (p) => ({ ...p, placed: [...p.placed, { uid: uid('n'), partId, x, y }] })),
        movePart: (id, placedUid, x, y) =>
          edit(id, (p) => ({ ...p, placed: p.placed.map((n) => (n.uid === placedUid ? { ...n, x, y } : n)) })),
        removePlaced: (id, placedUid) =>
          edit(id, (p) => ({
            ...p,
            placed: p.placed.filter((n) => n.uid !== placedUid),
            wires: p.wires.filter((w) => w.from.node !== placedUid && w.to.node !== placedUid),
          })),
        addWire: (id, from, to) => {
          const p = get().projects.find((x) => x.id === id)
          if (!p || sameRef(from, to)) return false
          const dup = p.wires.some((w) => (sameRef(w.from, from) && sameRef(w.to, to)) || (sameRef(w.from, to) && sameRef(w.to, from)))
          if (dup) return false
          edit(id, (x) => ({ ...x, wires: [...x.wires, { id: uid('w'), from, to }] }))
          return true
        },
        removeWire: (id, wireId) => edit(id, (p) => ({ ...p, wires: p.wires.filter((w) => w.id !== wireId) })),
        clearWires: (id) => edit(id, (p) => ({ ...p, wires: [] })),
        replaceProjects: (projects) => set({ projects, activeId: projects[0]?.id ?? null }),
      }
    },
    {
      name: 'workshop-01-bench',
      version: 3,
      // v2 made the bench narrower and moved the board 160px left: move parts with it
      migrate: (state, from) => {
        const s = state as { projects: Project[] }
        if (from < 2)
          s.projects = s.projects.map((p) => ({ ...p, placed: p.placed.map((n) => ({ ...n, x: Math.max(0, n.x - 160) })) }))
        if (from < 3) s.projects = s.projects.map((p) => ({ ...p, log: p.log ?? [] }))
        return s as unknown as BenchState
      },
    },
  ),
)
