import { useEffect, useMemo, useRef, useState } from 'react'
import { useSim } from '../../sim/useSim'
import { useBench } from '../../store/useBench'
import { useLab } from '../../store/useLab'
import { BenchCanvas } from './BenchCanvas'
import { BenchPanel } from './BenchPanel'
import { BenchRail } from './BenchRail'

export function Workbench() {
  const projects = useBench((s) => s.projects)
  const activeId = useBench((s) => s.activeId)
  const project = projects.find((p) => p.id === activeId) ?? projects[0]
  const [railOpen, setRailOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [panelTab, setPanelTab] = useState<'code' | 'wokwi'>('code')
  const parts = useLab((s) => s.parts)
  const partsById = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts])
  const sim = useSim(project, partsById)
  const [consoleOpen, setConsoleOpen] = useState(true)
  const busy = sim.status === 'compiling'
  const running = sim.status === 'running'
  const stale = running && project && sim.runningCode !== project.code
  const serialRef = useRef<HTMLPreElement>(null)
  useEffect(() => {
    const el = serialRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [sim.serial, sim.errors])
  const showConsole = sim.status !== 'idle' || sim.serial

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
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {running ? (
                <button className="btn danger run-btn" onClick={sim.stop}>
                  ■ STOP
                </button>
              ) : (
                <button className="btn solid run-btn" onClick={sim.run} onMouseEnter={sim.prewarm} onFocus={sim.prewarm} disabled={busy || !project}>
                  {busy ? '◌ COMPILING…' : '▶ RUN'}
                </button>
              )}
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
              <BenchCanvas project={project} sim={running ? sim : undefined} />
            ) : (
              <div className="empty">NO PROJECTS · PRESS + NEW PROJECT</div>
            )}
            {running && <div className="sim-frame" aria-hidden="true" />}
          </div>
          {showConsole && (
            <div className={`sim-console ${consoleOpen ? '' : 'min'}`}>
              <div className="sim-console-head">
                <span className={`sim-status ${sim.status}`}>
                  {sim.status === 'running' ? '● HOLO-SIM LIVE' : sim.status === 'compiling' ? '◌ COMPILING' : sim.status === 'error' ? '✕ COMPILE ERROR' : sim.status === 'offline' ? '✕ OFFLINE' : '○ STOPPED'}
                </span>
                {busy && sim.compileMsg && <CompileProgress text={sim.compileMsg} />}
                {running && <span className="mono dim">{sim.speed.toFixed(2)}× real time</span>}
                {running && sim.buildInfo && <MemoryUse info={sim.buildInfo} />}
                {stale && <span className="mono amber">CODE CHANGED · PRESS RUN TO RELOAD</span>}
                <span style={{ flex: 1 }} />
                {sim.status === 'offline' && (
                  <button
                    className="icon-btn on"
                    onClick={() => {
                      setPanelTab('wokwi')
                      setPanelOpen(true)
                    }}
                  >
                    OPEN WOKWI TAB ›
                  </button>
                )}
                {running && (
                  <button className="icon-btn" onClick={sim.toggleMute}>
                    {sim.muted ? '🔈 MUTED' : '🔊 SOUND'}
                  </button>
                )}
                <button className="icon-btn" onClick={sim.clearSerial}>CLEAR</button>
                <button className="icon-btn" onClick={() => setConsoleOpen((o) => !o)} aria-label="Toggle serial monitor">
                  {consoleOpen ? '▾' : '▴'}
                </button>
              </div>
              {consoleOpen && (
                <pre ref={serialRef} className={sim.errors ? 'err' : ''}>
                  {sim.errors || sim.serial || (running ? 'Serial Monitor · waiting for Serial.print…' : '')}
                </pre>
              )}
            </div>
          )}
        </section>

        {project && <BenchPanel project={project} open={panelOpen} onClose={() => setPanelOpen(false)} tab={panelTab} onTabChange={setPanelTab} />}
      </div>
    </>
  )
}

/** Thin progress bar for the one-time compiler download ("Loading compiler … 42 %"). */
function CompileProgress({ text }: { text: string }) {
  const pct = Number(text.match(/(\d+)\s*%/)?.[1] ?? NaN)
  return (
    <span className="compile-progress mono">
      {text}
      {!Number.isNaN(pct) && (
        <span className="bar">
          <span style={{ width: `${pct}%` }} />
        </span>
      )}
    </span>
  )
}

/** How much of the Uno's 32 KB the program uses, and which compiler built it. */
function MemoryUse({ info }: { info: NonNullable<ReturnType<typeof useSim>['buildInfo']> }) {
  const where = info.where === 'mac' ? 'built on this Mac (arduino-cli)' : 'built in your browser'
  if (info.flash == null) return <span className="mono dim">{where}</span>
  const pct = Math.round((info.flash / info.max) * 100)
  const warn = pct >= 90
  return (
    <span className={`mem-use mono ${warn ? 'warn' : ''}`} title={`${info.flash.toLocaleString()} of ${info.max.toLocaleString()} bytes · ${where}`}>
      {warn ? '⚠ ' : ''}
      {(info.flash / 1024).toFixed(1)} / 31.5 KB ({pct}%)
      <span className="bar">
        <span style={{ width: `${Math.min(100, pct)}%` }} />
      </span>
      <span className="dim">{info.where === 'mac' ? 'MAC' : 'BROWSER'}</span>
      {warn && info.where === 'browser' && <span className="amber">almost full · the local lab builds smaller</span>}
    </span>
  )
}
