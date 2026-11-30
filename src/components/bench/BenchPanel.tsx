import { useMemo, useRef, useState } from 'react'
import { STAGES, type Project } from '../../bench/types'
import { toWokwi } from '../../bench/wokwi'
import { sfx } from '../../lib/sfx'
import { toast } from '../../lib/toast'
import { useBench } from '../../store/useBench'
import { useLab } from '../../store/useLab'

const copy = async (text: string, what: string) => {
  try {
    await navigator.clipboard.writeText(text)
    sfx.confirm()
    toast(`${what} COPIED`)
  } catch {
    sfx.denied()
    toast('COPY BLOCKED · SELECT AND COPY BY HAND')
  }
}

const download = (text: string, name: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'sketch'

function CodeEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const gutter = useRef<HTMLDivElement>(null)
  const lines = value.split('\n').length
  return (
    <div className="code-editor">
      <div className="code-gutter" ref={gutter} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <textarea
        value={value}
        spellCheck={false}
        aria-label="Arduino code"
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => {
          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop
        }}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            // insert two spaces instead of leaving the editor
            e.preventDefault()
            const t = e.currentTarget
            const { selectionStart: s, selectionEnd: en } = t
            onChange(value.slice(0, s) + '  ' + value.slice(en))
            requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2))
          }
        }}
      />
    </div>
  )
}

export function BenchPanel({
  project,
  open,
  onClose,
  tab,
  onTabChange,
}: {
  project: Project
  open: boolean
  onClose: () => void
  tab: 'code' | 'wokwi'
  onTabChange: (t: 'code' | 'wokwi') => void
}) {
  const { patch, setStage, deleteProject, clearWires } = useBench.getState()
  const parts = useLab((s) => s.parts)
  const partsById = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts])
  const [armDelete, setArmDelete] = useState(false)
  const wk = useMemo(() => (tab === 'wokwi' ? toWokwi(project, partsById) : null), [tab, project, partsById])

  return (
    <aside className={`panel corners detail bench-panel ${open ? 'open' : ''}`} aria-label="Project details">
      <span className="cnr" />
      <button className="icon-btn close" onClick={onClose} aria-label="Close panel">
        ✕
      </button>

      <input className="proj-title" value={project.name} onChange={(e) => patch(project.id, { name: e.target.value })} aria-label="Project name" />
      <textarea
        className="proj-idea"
        value={project.idea}
        placeholder="What's the idea? What should it do?"
        onChange={(e) => patch(project.id, { idea: e.target.value })}
        aria-label="Project idea"
      />

      <div className="stage-track" role="radiogroup" aria-label="Project stage">
        {STAGES.map((s, i) => {
          const cur = STAGES.findIndex((x) => x.id === project.stage)
          return (
            <button
              key={s.id}
              role="radio"
              aria-checked={project.stage === s.id}
              className={`stage-step ${i <= cur ? 'done' : ''} ${project.stage === s.id ? 'on' : ''}`}
              onClick={() => {
                setStage(project.id, s.id)
                sfx.confirm()
              }}
            >
              <span className="stage-num">{i + 1}</span>
              {s.label}
            </button>
          )
        })}
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'code'} className={tab === 'code' ? 'on' : ''} onClick={() => onTabChange('code')}>
          {'</>'} CODE
        </button>
        <button role="tab" aria-selected={tab === 'wokwi'} className={tab === 'wokwi' ? 'on' : ''} onClick={() => onTabChange('wokwi')}>
          WOKWI
        </button>
      </div>

      {tab === 'code' ? (
        <div className="tab-body">
          <CodeEditor value={project.code} onChange={(v) => patch(project.id, { code: v })} />
          <div className="row-btns">
            <button className="btn" onClick={() => copy(project.code, 'CODE')}>⧉ COPY</button>
            <button className="btn" onClick={() => download(project.code, `${slug(project.name)}.ino`)}>⇩ .INO</button>
          </div>
        </div>
      ) : (
        wk && (
          <div className="tab-body wokwi">
            <ol className="steps">
              <li>
                Open <a href="https://wokwi.com" target="_blank" rel="noreferrer">wokwi.com</a> → start a new <b>Arduino Uno</b> project.
              </li>
              <li>
                In the <span className="mono c">diagram.json</span> tab, replace everything with:
                <button className="btn" onClick={() => copy(wk.diagram, 'DIAGRAM.JSON')}>⧉ COPY DIAGRAM</button>
              </li>
              <li>
                In <span className="mono c">sketch.ino</span>, paste the code:
                <button className="btn" onClick={() => copy(wk.sketch, 'SKETCH')}>⧉ COPY SKETCH</button>
              </li>
              {wk.libraries && (
                <li>
                  Add a <span className="mono c">libraries.txt</span> file with:
                  <button className="btn" onClick={() => copy(wk.libraries, 'LIBRARIES')}>⧉ COPY LIBRARIES</button>
                </li>
              )}
              <li>Press ▶ in Wokwi. Save it, then paste the project link below.</li>
            </ol>
            {wk.warnings.length > 0 && (
              <div className="warn">
                {wk.warnings.map((w) => (
                  <div key={w}>⚠ {w}</div>
                ))}
              </div>
            )}
            <label className="field" style={{ marginTop: 14 }}>
              <span className="label">Saved Wokwi project</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={project.wokwiUrl}
                  placeholder="https://wokwi.com/projects/…"
                  onChange={(e) => patch(project.id, { wokwiUrl: e.target.value.trim() })}
                />
                <a
                  className={`btn ${/^https:\/\/wokwi\.com\//.test(project.wokwiUrl) ? '' : 'disabled'}`}
                  href={/^https:\/\/wokwi\.com\//.test(project.wokwiUrl) ? project.wokwiUrl : undefined}
                  target="_blank"
                  rel="noreferrer"
                >
                  OPEN ↗
                </a>
              </div>
            </label>
            <details className="json-peek">
              <summary className="label">Preview diagram.json</summary>
              <pre>{wk.diagram}</pre>
            </details>
          </div>
        )
      )}

      <div className="row-btns" style={{ marginTop: 18 }}>
        <button
          className="icon-btn"
          onClick={() => {
            if (project.wires.length && confirm(`Remove all ${project.wires.length} wires from this project?`)) clearWires(project.id)
          }}
        >
          CLEAR WIRES
        </button>
        <span style={{ flex: 1 }} />
        <button
          className="btn danger"
          onClick={() => {
            if (!armDelete) {
              setArmDelete(true)
              sfx.denied()
              setTimeout(() => setArmDelete(false), 3000)
              return
            }
            // remove the project's log photos from disk too (dev server only; ignored elsewhere)
            for (const url of (project.log ?? []).flatMap((l) => l.photos))
              void fetch('/api/photos/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }).catch(() => {})
            deleteProject(project.id)
            toast('PROJECT DELETED')
          }}
        >
          {armDelete ? 'CLICK AGAIN TO DELETE' : 'DELETE PROJECT'}
        </button>
      </div>
    </aside>
  )
}
