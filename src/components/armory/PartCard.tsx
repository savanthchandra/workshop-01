import { memo, useEffect, useRef } from 'react'
import { sfx } from '../../lib/sfx'
import type { Part } from '../../types'
import { STATUS_LABEL } from '../../types'
import { PartImage } from '../PartImage'

interface Props {
  part: Part
  index: number
  selected: boolean
  onSelect: (id: string) => void
}

export const PartCard = memo(function PartCard({ part, index, selected, onSelect }: Props) {
  const ref = useRef<HTMLButtonElement>(null)
  // flash the status chip only when the status actually changes (not on first render)
  const prevStatus = useRef(part.status)
  const changed = prevStatus.current !== part.status
  useEffect(() => {
    prevStatus.current = part.status
  }, [part.status])

  // subtle 3D tilt toward the cursor
  const onMove = (e: React.PointerEvent) => {
    const el = ref.current
    if (!el || e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    el.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 14}deg) translateZ(6px)`
  }
  const reset = () => {
    if (ref.current) ref.current.style.transform = ''
  }

  return (
    <button
      ref={ref}
      className={`card ${selected ? 'sel' : ''}`}
      style={{ '--i': Math.min(index, 30) } as React.CSSProperties}
      onClick={() => {
        sfx.scan()
        onSelect(part.id)
      }}
      onPointerMove={onMove}
      onPointerLeave={reset}
      onMouseEnter={sfx.hover}
      aria-pressed={selected}
    >
      <span className="peg" />
      <span className="sweep" />
      {part.verify && (
        <span className="vf" title="Check this against your real kit">
          ?
        </span>
      )}
      <div className="meta">
        #{part.id} · {part.category}
      </div>
      <div className="glyph">
        <PartImage part={part} />
      </div>
      <div className="name">{part.name}</div>
      <div className="foot">
        <span className="kit">{part.kit}</span>
        <span key={part.status} className={`chip ${part.status} ${changed ? 'flash' : ''}`}>
          ● {STATUS_LABEL[part.status]}
        </span>
      </div>
    </button>
  )
})
