import { useState } from 'react'
import { useBench } from '../../store/useBench'
import { BenchCanvas } from './BenchCanvas'
import { BenchPanel } from './BenchPanel'
import { BenchRail } from './BenchRail'

export function Workbench() {
  const projects = useBench((s) => s.projects)
  const activeId = useBench((s) => s.activeId)
  const project = projects.find((p) => p.id === activeId) ?? projects[0]
  const [railOpen, setRailOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)

  return (
    <>
      <div className="grid-bg" />
      <div className="bench">
        <BenchRail open={railOpen} project={project} />

        <section className="bench-stage">
          <div className="wall-head">
            <div>
              <h1>
                WORKBENCH <span className="dim" style={{ fontSize: 14 }}>/ {project ? project.name.toUpperCase() : 'NO PROJECT'}</span>
              </h1>
              <div className="label" style={{ marginTop: 4 }}>
                {project ? `${project.placed.length} parts · ${project.wires.length} wires · click a pin, then another pin to wire · del removes` : 'Create a project to start'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn mobile-only" onClick={() => setRailOpen((o) => !o)}>
                ☰ PARTS
              </button>
              <button className="btn bench-panel-toggle" onClick={() => setPanelOpen((o) => !o)}>
                {'</>'} CODE
              </button>
            </div>
          </div>
          <div className="bench-canvas panel" onClick={() => railOpen && setRailOpen(false)}>
            {project ? (
              <BenchCanvas project={project} />
            ) : (
              <div className="empty">NO PROJECTS · PRESS + NEW PROJECT</div>
            )}
          </div>
        </section>

        {project && <BenchPanel project={project} open={panelOpen} onClose={() => setPanelOpen(false)} />}
      </div>
    </>
  )
}
