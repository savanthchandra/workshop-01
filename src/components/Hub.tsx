import { sfx } from '../lib/sfx'
import { useBench } from '../store/useBench'
import { stats, useLab } from '../store/useLab'
import type { ZoneId } from '../zones'

function Rings() {
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5)
  return (
    <svg viewBox="0 0 600 600" aria-hidden="true">
      <defs>
        <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#3fe0ff" stopOpacity=".35" />
          <stop offset="1" stopColor="#3fe0ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="300" cy="300" r="295" fill="url(#coreGlow)" />
      <g className="ring r5">
        <circle cx="300" cy="300" r="272" fill="none" stroke="#3fe0ff" strokeOpacity=".25" />
        {ticks.map((a) => (
          <line
            key={a}
            x1="300"
            y1={a % 30 === 0 ? 18 : 24}
            x2="300"
            y2="30"
            stroke="#3fe0ff"
            strokeOpacity={a % 30 === 0 ? 0.9 : 0.35}
            transform={`rotate(${a} 300 300)`}
          />
        ))}
      </g>
      <g className="ring r1">
        <circle cx="300" cy="300" r="240" fill="none" stroke="#3fe0ff" strokeWidth="2" strokeDasharray="4 10" strokeOpacity=".7" />
      </g>
      <g className="ring r2">
        <circle cx="300" cy="300" r="200" fill="none" stroke="#3fe0ff" strokeWidth="6" strokeDasharray="180 60 40 60" strokeOpacity=".55" />
      </g>
      <g className="ring r3">
        <circle cx="300" cy="300" r="160" fill="none" stroke="#5fb4ff" strokeOpacity=".6" />
        <circle cx="300" cy="140" r="5" fill="#3fe0ff" />
        <circle cx="300" cy="460" r="3" fill="#5fb4ff" />
      </g>
      <g className="ring r4">
        <circle cx="300" cy="300" r="120" fill="none" stroke="#3fe0ff" strokeWidth="3" strokeDasharray="20 8" strokeOpacity=".8" />
      </g>
      <circle className="core-pulse" cx="300" cy="300" r="70" fill="#062033" stroke="#3fe0ff" strokeWidth="2" />
      <g stroke="#3fe0ff" strokeWidth="2">
        <line x1="300" y1="0" x2="300" y2="50" />
        <line x1="300" y1="550" x2="300" y2="600" />
        <line x1="0" y1="300" x2="50" y2="300" />
        <line x1="550" y1="300" x2="600" y2="300" />
      </g>
    </svg>
  )
}

interface CardProps {
  pos: string
  idx: string
  title: string
  body: React.ReactNode
  layer?: number
  onClick: () => void
}

function ZoneCard({ pos, idx, title, body, layer, onClick }: CardProps) {
  return (
    <button className={`panel corners zone-card ${pos} ${layer ? 'locked' : ''}`} onClick={onClick} onMouseEnter={sfx.hover}>
      <span className="cnr" />
      <div className="label">{idx}</div>
      <h2>{title}</h2>
      <p>{body}</p>
      {layer ? <div className="lockline">🔒 UNLOCKS IN LAYER {layer}</div> : <div className="lockline c">ENTER ›</div>}
    </button>
  )
}

export function Hub({ onNav }: { onNav: (z: ZoneId) => void }) {
  const parts = useLab((s) => s.parts)
  const projects = useBench((s) => s.projects)
  const st = stats(parts)
  const kits = new Set(parts.map((p) => p.kit)).size
  const pctTested = st.total ? Math.round(((st.working + st.dead) / st.total) * 100) : 0

  return (
    <>
      <div className="grid-bg" />
      <div className="hub">
        <ZoneCard
          pos="tl"
          idx="ZONE 01"
          title="ARMORY"
          onClick={() => onNav('armory')}
          body={
            <>
              {st.total} parts · <span className="green">{st.working} working</span> · <span className="amber">{st.untested} untested</span>
            </>
          }
        />
        <div className="hub-core">
          <Rings />
          <div className="hub-core-label">
            <h1>W·01</h1>
            <span className="label" style={{ fontSize: 10, letterSpacing: '.3em' }}>
              CORE ONLINE
            </span>
          </div>
        </div>
        <ZoneCard
          pos="tr"
          idx="ZONE 02"
          title="WORKBENCH"
          onClick={() => onNav('workbench')}
          body={
            <>
              {projects.length} projects · <span className="c">{projects.filter((p) => p.stage === 'simulated').length} simulated</span> ·{' '}
              <span className="green">{projects.filter((p) => p.stage === 'built').length} built</span>
            </>
          }
        />
        <ZoneCard
          pos="bl"
          idx="ZONE 03"
          title="PROJECT BAY"
          onClick={() => onNav('bay')}
          body={
            <>
              3D Bay: <span className="c">PiCar-B</span> · <span className="c">ESP32 Drone</span> · <span className="c">F450 GPS</span>
            </>
          }
        />
        <ZoneCard
          pos="br"
          idx="ZONE 04"
          title="MISSION CTRL"
          onClick={() => onNav('mission')}
          body={
            <>
              Idea → Simulated → Built · <span className="c">{projects.reduce((n, p) => n + (p.log ?? []).reduce((m, l) => m + l.photos.length, 0), 0)} photos</span>
            </>
          }
        />
      </div>
      <div className="status-strip">
        <span>
          PARTS TESTED <b className="c">{st.working + st.dead} / {st.total}</b> <span className="dim">({pctTested}%)</span>
        </span>
        <span>
          WORKING <b className="green">{st.working}</b> · DEAD <b className="red">{st.dead}</b>
        </span>
        <span>
          KITS <b className="c">{kits}</b>
        </span>
        <span>
          ROVER LINK <b className="amber">STANDBY · AWAITING PI 3B+</b>
        </span>
      </div>
    </>
  )
}
