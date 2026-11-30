import { useMemo, useRef, useState } from 'react'
import { STAGES, type Project } from '../../bench/types'
import { wokwiSupported } from '../../bench/wokwi'
import { VIEW, nodeWidth } from '../../bench/layout'
import { sfx } from '../../lib/sfx'
import { toast } from '../../lib/toast'
import { useBench } from '../../store/useBench'
import { useLab } from '../../store/useLab'
import { PartImage } from '../PartImage'

export function BenchRail({ open, project }: { open: boolean; project: Project | undefined }) {
  const projects = useBench((s) => s.projects)
  const activeId = useBench((s) => s.activeId)
  const { setActive, createProject, addPart, replaceProjects } = useBench.getState()
  const parts = useLab((s) => s.parts)
  const [q, setQ] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return parts.filter((p) => p.pins.length > 0 && (!t || p.name.toLowerCase().includes(t) || p.kit.toLowerCase().includes(t)))
  }, [parts, q])

  const place = (partId: string) => {
    if (!project) return
    const n = project.placed.length
    const w = nodeWidth(parts.find((p) => p.id === partId))
    // drop new parts in a loose row below the board
    const x = Math.min(VIEW.w - w - 20, 40 + (n % 4) * 225)
    const y = 420 + (Math.floor(n / 4) % 2) * 200
    addPart(project.id, partId, x, y)
    sfx.confirm()
  }

  const exportAll = () => {
    const blob = new Blob([JSON.stringify({ app: 'workshop-01-bench', exported: new Date().toISOString(), projects }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `workshop-01-projects-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    sfx.confirm()
    toast('PROJECTS EXPORTED')
  }

  const importAll = async (file: File) => {
    try {
      const data = JSON.parse(await file.text())
      const list = Array.isArray(data) ? data : data?.projects
      if (!Array.isArray(list) || !list.every((p) => typeof p?.id === 'string' && Array.isArray(p?.placed) && Array.isArray(p?.wires)))
        throw new Error('not a projects file')
      if (!confirm(`Replace your ${projects.length} projects with ${list.length} from "${file.name}"?`)) return
      replaceProjects(list)
      toast(`IMPORTED ${list.length} PROJECTS`)
    } catch (e) {
      sfx.denied()
      toast(`IMPORT FAILED · ${(e as Error).message.toUpperCase()}`)
    }
  }

  return (
    <aside className={`panel rail bench-rail ${open ? 'open' : ''}`} aria-label="Projects and parts">
      <div className="label" style={{ marginTop: 0 }}>Projects</div>
      <div className="proj-list">
        {projects.map((p) => (
          <button
            key={p.id}
            className={`rail-opt ${p.id === activeId ? 'on' : ''}`}
            onClick={() => {
              sfx.click()
              setActive(p.id)
            }}
          >
            <span className="proj-name">{p.name}</span>
            <span className={`stage-dot ${p.stage}`} title={STAGES.find((s) => s.id === p.stage)?.label} />
          </button>
        ))}
      </div>
      <button
        className="btn solid"
        style={{ marginTop: 8 }}
        onClick={() => {
          createProject()
          sfx.confirm()
          toast('NEW PROJECT ON THE BENCH')
        }}
      >
        + NEW PROJECT
      </button>

      <div className="label">Parts · drag or tap +</div>
      <input className="search" placeholder="⌕ find a part…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search parts" />
      <div className="drawer">
        {shown.map((p) => (
          <div
            key={p.id}
            className="drawer-item"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('text/workshop-part', p.id)
              e.dataTransfer.effectAllowed = 'copy'
            }}
            title={wokwiSupported(p) ? 'Exports to Wokwi' : 'Not available in Wokwi'}
          >
            <div className="drawer-thumb">
              <PartImage part={p} />
            </div>
            <div className="drawer-name">
              {p.name}
              <span className="mono dim" style={{ fontSize: 9, display: 'block' }}>
                {p.kit} {wokwiSupported(p) ? '· WOKWI' : ''}
              </span>
            </div>
            <button className="icon-btn" onClick={() => place(p.id)} aria-label={`Add ${p.name} to bench`} disabled={!project}>
              +
            </button>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
        <button className="btn" onClick={exportAll}>⇩ EXPORT</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>⇧ IMPORT</button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void importAll(f)
          e.target.value = ''
        }}
      />
    </aside>
  )
}
