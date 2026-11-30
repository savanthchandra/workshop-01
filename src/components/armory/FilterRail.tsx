import { useRef } from 'react'
import { sfx } from '../../lib/sfx'
import { toast } from '../../lib/toast'
import { DEFAULT_FILTERS, exportParts, parseImport, useLab } from '../../store/useLab'
import { CATEGORY_LABEL, STATUS_LABEL, type Category, type Status } from '../../types'

export function FilterRail({ open, onAdd }: { open: boolean; onAdd: () => void }) {
  const parts = useLab((s) => s.parts)
  const f = useLab((s) => s.filters)
  const setFilter = useLab((s) => s.setFilter)
  const replaceParts = useLab((s) => s.replaceParts)
  const resetToSeed = useLab((s) => s.resetToSeed)
  const fileRef = useRef<HTMLInputElement>(null)

  const kits = [...new Set(parts.map((p) => p.kit))]
  const count = (pred: (p: (typeof parts)[number]) => boolean) => parts.filter(pred).length
  const pick = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    sfx.click()
    setFilter(k, f[k] === v ? (DEFAULT_FILTERS[k] as (typeof f)[K]) : v)
  }

  const onImport = async (file: File) => {
    try {
      const list = parseImport(await file.text())
      if (!confirm(`Replace your ${parts.length} parts with ${list.length} parts from "${file.name}"?`)) return
      replaceParts(list)
      sfx.confirm()
      toast(`IMPORTED ${list.length} PARTS`)
    } catch (e) {
      sfx.denied()
      toast(`IMPORT FAILED · ${(e as Error).message.toUpperCase()}`)
    }
  }

  return (
    <aside className={`panel rail ${open ? 'open' : ''}`} aria-label="Filters">
      <input
        className="search"
        placeholder="⌕ search parts or pin…"
        value={f.q}
        onChange={(e) => setFilter('q', e.target.value)}
        aria-label="Search parts"
      />

      <div className="label">Kit</div>
      <button className={`rail-opt ${f.kit === 'all' ? 'on' : ''}`} onClick={() => pick('kit', 'all')}>
        All kits <span className="n">{parts.length}</span>
      </button>
      {kits.map((k) => (
        <button key={k} className={`rail-opt ${f.kit === k ? 'on' : ''}`} onClick={() => pick('kit', k)}>
          {k} <span className="n">{count((p) => p.kit === k)}</span>
        </button>
      ))}

      <div className="label">Status</div>
      {(['untested', 'working', 'dead'] as Status[]).map((s) => (
        <button key={s} className={`rail-opt ${f.status === s ? 'on' : ''}`} onClick={() => pick('status', s)}>
          <span>
            <span className={`dot ${s === 'untested' ? 'amber' : s === 'working' ? 'green' : 'red'}`} />
            {STATUS_LABEL[s]}
          </span>
          <span className="n">{count((p) => p.status === s)}</span>
        </button>
      ))}

      <div className="label">Category</div>
      {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
        <button key={c} className={`rail-opt ${f.category === c ? 'on' : ''}`} onClick={() => pick('category', c)}>
          {CATEGORY_LABEL[c]} <span className="n">{count((p) => p.category === c)}</span>
        </button>
      ))}

      <div className="rail-actions">
        <button className="btn solid" onClick={onAdd}>
          + ADD PART
        </button>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            className="btn"
            onClick={() => {
              exportParts(parts)
              sfx.confirm()
              toast('PARTS EXPORTED')
            }}
            title="Download your parts as JSON"
          >
            ⇩ EXPORT
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()} title="Load parts from a JSON export">
            ⇧ IMPORT
          </button>
        </div>
        <button
          className="icon-btn"
          style={{ marginTop: 4 }}
          onClick={() => {
            if (confirm('Reset every part to the original kit list? Your statuses, notes and added parts will be lost. Export first if unsure.')) {
              resetToSeed()
              toast('ARMORY RESET TO KIT LIST')
            }
          }}
        >
          RESET TO KIT LIST
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void onImport(file)
            e.target.value = ''
          }}
        />
      </div>
    </aside>
  )
}
