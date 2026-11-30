import { sfx } from '../../lib/sfx'
import { useLab } from '../../store/useLab'
import { CATEGORY_LABEL, type Part, type Status } from '../../types'
import { PartImage } from '../PartImage'

interface Props {
  part: Part | undefined
  open: boolean
  onClose: () => void
  onEdit: (p: Part) => void
}

export function PartDetail({ part, open, onClose, onEdit }: Props) {
  const setStatus = useLab((s) => s.setStatus)

  if (!part) {
    return (
      <aside className="panel corners detail">
        <span className="cnr" />
        <div className="idle">
          <svg width="90" height="90" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeDasharray="4 6" className="ring r1" />
            <circle cx="50" cy="50" r="28" fill="none" stroke="var(--cyan)" strokeOpacity=".6" />
            <circle cx="50" cy="50" r="4" fill="var(--cyan)" />
          </svg>
          <div className="label">SELECT A PART TO SCAN</div>
        </div>
      </aside>
    )
  }

  const change = (s: Status) => {
    if (s === part.status) return
    setStatus(part.id, s)
    if (s === 'dead') sfx.denied()
    else sfx.confirm()
  }

  return (
    <aside className={`panel corners detail ${open ? 'open' : ''}`} aria-label={`${part.name} details`}>
      <span className="cnr" />
      <button className="icon-btn close" onClick={onClose} aria-label="Close details">
        ✕
      </button>
      {/* key forces the scan animation to replay for each part */}
      <div key={part.id}>
        <div className="label c">◉ SCANNING · PART {part.id.toUpperCase()}</div>
        <h2>{part.name.toUpperCase()}</h2>
        <div className="mono dim" style={{ fontSize: 12 }}>
          {part.kit.toUpperCase()} · {CATEGORY_LABEL[part.category].toUpperCase()} · {part.voltage}
        </div>
        {part.verify && <div className="verify-note">? From a typical 45-in-1 list. Check it matches the module in your box, then edit or delete.</div>}

        <div className="art">
          <PartImage part={part} large />
          <span className="scanbar" />
        </div>

        {part.pins.length > 0 && (
          <div className="sec">
            <div className="label">Pinout</div>
            <div className="pinout">
              {part.pins.map((p) => (
                <span key={p.name} style={{ display: 'contents' }}>
                  <span className="pn">{p.name}</span>
                  <span>{p.desc}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="sec">
          <div className="label">What it does</div>
          <p className="notes" style={{ marginTop: 8 }}>
            {part.description || <span className="dim">No description yet.</span>}
          </p>
        </div>

        <div className="sec">
          <div className="label">Status</div>
          <div className="status-toggle" role="radiogroup" aria-label="Part status">
            {(['untested', 'working', 'dead'] as Status[]).map((s) => (
              <button key={s} className={`${s} ${part.status === s ? 'on' : ''}`} onClick={() => change(s)} role="radio" aria-checked={part.status === s}>
                {s.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {part.notes && (
          <div className="sec">
            <div className="label">Notes</div>
            <p className="notes" style={{ marginTop: 8 }}>
              {part.notes}
            </p>
          </div>
        )}

        {part.usedIn.length > 0 && (
          <div className="sec">
            <div className="label">Used in</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {part.usedIn.map((u) => (
                <span key={u} className="tag">
                  {u}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="sec" style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => onEdit(part)}>
            ✎ EDIT PART
          </button>
        </div>
      </div>
    </aside>
  )
}
