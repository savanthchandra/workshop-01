import { useCallback, useMemo, useState } from 'react'
import { filterParts, useLab } from '../../store/useLab'
import type { Part } from '../../types'
import { FilterRail } from './FilterRail'
import { PartCard } from './PartCard'
import { PartDetail } from './PartDetail'
import { PartForm } from './PartForm'

export function Armory() {
  const parts = useLab((s) => s.parts)
  const filters = useLab((s) => s.filters)
  const selectedId = useLab((s) => s.selectedId)
  const select = useLab((s) => s.select)

  const [railOpen, setRailOpen] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [editing, setEditing] = useState<Part | null | 'new'>(null)

  const shown = useMemo(() => filterParts(parts, filters), [parts, filters])
  const selected = parts.find((p) => p.id === selectedId)
  // re-key the grid when filters change so cards "re-hang" with the entrance animation
  const gridKey = `${filters.kit}|${filters.status}|${filters.category}`

  const onSelect = useCallback(
    (id: string) => {
      select(id)
      setDetailOpen(true)
    },
    [select],
  )

  return (
    <>
      <div className="peg-bg" />
      <div className="armory">
        <FilterRail open={railOpen} onAdd={() => setEditing('new')} />

        <section className="wall">
          <div className="wall-head">
            <div>
              <h1>
                ARMORY <span className="dim" style={{ fontSize: 14 }}>/ PARTS WALL</span>
              </h1>
              <div className="label" style={{ marginTop: 4 }}>
                {shown.length} of {parts.length} parts shown
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn mobile-only" onClick={() => setRailOpen((o) => !o)} aria-expanded={railOpen}>
                ☰ FILTERS
              </button>
              <button className="btn solid mobile-only" onClick={() => setEditing('new')}>
                + ADD
              </button>
            </div>
          </div>

          <div className="wall-scroll" onClick={() => railOpen && setRailOpen(false)}>
            {shown.length === 0 ? (
              <div className="empty">NO PARTS MATCH · CLEAR A FILTER</div>
            ) : (
              <div className="cards" key={gridKey}>
                {shown.map((p, i) => (
                  <PartCard key={p.id} part={p} index={i} selected={p.id === selectedId} onSelect={onSelect} />
                ))}
              </div>
            )}
          </div>
        </section>

        <PartDetail part={selected} open={detailOpen} onClose={() => setDetailOpen(false)} onEdit={(p) => setEditing(p)} />
      </div>

      {editing && <PartForm part={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}
