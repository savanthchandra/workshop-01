import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BOARD,
  BOTTOM_PINS,
  NODE_H,
  PWM,
  TOP_PINS,
  VIEW,
  WIRE_COLOR,
  boardPinLabel,
  boardPinPos,
  nodeWidth,
  partPinPos,
  pinPos,
  wireKind,
  wirePath,
} from '../../bench/layout'
import type { PinRef, Placed, Project } from '../../bench/types'
import { sfx } from '../../lib/sfx'
import { toast } from '../../lib/toast'
import { useBench } from '../../store/useBench'
import { useLab } from '../../store/useLab'
import { PartImage, imageFor } from '../PartImage'
import type { SimApi } from '../../sim/useSim'
import type { DeviceView } from '../../sim/devices'

type Sel = { kind: 'wire' | 'node'; id: string } | null

const isTyping = () => {
  const el = document.activeElement
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
}

export function BenchCanvas({ project, sim }: { project: Project; sim?: SimApi }) {
  const running = sim?.status === 'running'
  const parts = useLab((s) => s.parts)
  const partsById = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts])
  const { addWire, removeWire, removePlaced, movePart, addPart } = useBench.getState()

  const svg = useRef<SVGSVGElement>(null)
  const [pending, setPending] = useState<PinRef | null>(null)
  const [cursor, setCursor] = useState({ x: 0, y: 0 })
  const [drag, setDrag] = useState<{ uid: string; ox: number; oy: number; x: number; y: number; moved: boolean } | null>(null)
  const [sel, setSel] = useState<Sel>(null)
  const [hoverPin, setHoverPin] = useState<string | null>(null)

  // reset transient state when switching projects
  useEffect(() => {
    setPending(null)
    setSel(null)
    setDrag(null)
  }, [project.id])

  const toSvg = useCallback((clientX: number, clientY: number) => {
    const el = svg.current
    const m = el?.getScreenCTM()
    if (!el || !m) return { x: 0, y: 0 }
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }, [])

  // placed list with the in-progress drag applied
  const placed: Placed[] = useMemo(
    () => (drag ? project.placed.map((p) => (p.uid === drag.uid ? { ...p, x: drag.x, y: drag.y } : p)) : project.placed),
    [project.placed, drag],
  )

  const deleteSelection = useCallback(() => {
    if (!sel) return
    if (sel.kind === 'wire') removeWire(project.id, sel.id)
    else removePlaced(project.id, sel.id)
    sfx.denied()
    setSel(null)
  }, [sel, project.id, removeWire, removePlaced])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isTyping()) return
      if (e.key === 'Escape') {
        setPending(null)
        setSel(null)
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault()
        deleteSelection()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [sel, deleteSelection])

  const clickPin = (ref: PinRef) => {
    setSel(null)
    if (!pending) {
      setPending(ref)
      sfx.click()
      return
    }
    if (pending.node === ref.node && pending.pin === ref.pin) {
      setPending(null)
      return
    }
    if (pending.node === ref.node) {
      sfx.denied()
      toast('WIRE A PIN TO A DIFFERENT PART OR THE BOARD')
      setPending(ref)
      return
    }
    if (addWire(project.id, pending, ref)) sfx.confirm()
    else toast('THOSE PINS ARE ALREADY WIRED')
    setPending(null)
  }

  const onMove = (e: React.PointerEvent) => {
    const p = toSvg(e.clientX, e.clientY)
    setCursor(p)
    if (drag) {
      const x = Math.max(0, Math.min(VIEW.w - 150, p.x - drag.ox))
      const y = Math.max(0, Math.min(VIEW.h - NODE_H, p.y - drag.oy))
      setDrag({ ...drag, x, y, moved: drag.moved || Math.abs(x - drag.x) + Math.abs(y - drag.y) > 1 })
    }
  }

  const onUp = () => {
    if (drag?.moved) movePart(project.id, drag.uid, Math.round(drag.x), Math.round(drag.y))
    setDrag(null)
  }

  const startDrag = (e: React.PointerEvent, pl: Placed) => {
    e.stopPropagation()
    const p = toSvg(e.clientX, e.clientY)
    svg.current?.setPointerCapture(e.pointerId)
    setSel({ kind: 'node', id: pl.uid })
    setDrag({ uid: pl.uid, ox: p.x - pl.x, oy: p.y - pl.y, x: pl.x, y: pl.y, moved: false })
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const partId = e.dataTransfer.getData('text/workshop-part')
    if (!partId) return
    const p = toSvg(e.clientX, e.clientY)
    const w = nodeWidth(partsById.get(partId))
    addPart(project.id, partId, Math.max(0, Math.round(p.x - w / 2)), Math.max(0, Math.round(p.y - 30)))
    sfx.confirm()
  }

  const pinKey = (r: PinRef) => `${r.node}:${r.pin}`
  const isPending = (r: PinRef) => pending && pinKey(pending) === pinKey(r)
  const connected = useMemo(() => {
    const s = new Set<string>()
    for (const w of project.wires) {
      s.add(pinKey(w.from))
      s.add(pinKey(w.to))
    }
    return s
  }, [project.wires])

  const pendingPos = pending ? pinPos(pending, placed, partsById) : null

  return (
    <svg
      ref={svg}
      className="bench-svg"
      viewBox={`0 0 ${VIEW.w} ${VIEW.h}`}
      preserveAspectRatio="xMidYMin meet"
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerDown={() => {
        setPending(null)
        setSel(null)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      role="application"
      aria-label="Holographic workbench"
    >
      <defs>
        <pattern id="benchgrid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="rgba(63,224,255,.07)" />
        </pattern>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width={VIEW.w} height={VIEW.h} fill="url(#benchgrid)" />
      <ellipse cx={VIEW.w / 2} cy={VIEW.h - 40} rx={VIEW.w * 0.42} ry="26" fill="none" stroke="rgba(63,224,255,.25)" strokeDasharray="3 8" className="bench-pad" />

      <Board layer="body" connected={connected} pending={pending} onPin={clickPin} hoverPin={hoverPin} setHoverPin={setHoverPin} />

      {/* wires */}
      {project.wires.map((w) => {
        const a = pinPos(w.from, placed, partsById)
        const b = pinPos(w.to, placed, partsById)
        if (!a || !b) return null
        const d = wirePath(a, b)
        const c = WIRE_COLOR[wireKind(w.from, w.to)]
        const selected = sel?.kind === 'wire' && sel.id === w.id
        const boardPin = w.from.node === 'board' ? w.from.pin : w.to.node === 'board' ? w.to.pin : null
        const kind = wireKind(w.from, w.to)
        const isLive = running && (kind !== 'signal' || (boardPin !== null && sim!.livePins.has(boardPin)))
        return (
          <g
            key={w.id}
            className={`wire ${selected ? 'sel' : ''} ${running ? (isLive ? 'live' : 'idle') : ''}`}
            onPointerDown={(e) => {
              e.stopPropagation()
              setPending(null)
              setSel({ kind: 'wire', id: w.id })
              sfx.click()
            }}
          >
            <path d={d} className="wire-hit" />
            <path d={d} stroke={c} className="wire-core" filter="url(#glow)" />
            <path d={d} className="wire-flow" />
            {selected && (
              <g
                className="wire-del"
                transform={`translate(${(a.x + b.x) / 2},${(a.y + b.y) / 2 + (a.dir + b.dir) * 20})`}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  deleteSelection()
                }}
              >
                <circle r="13" />
                <text textAnchor="middle" dy="4.5">✕</text>
              </g>
            )}
          </g>
        )
      })}

      {/* board pins sit above wires so a wire's click area never hides a pin */}
      <Board layer="pins" connected={connected} pending={pending} onPin={clickPin} hoverPin={hoverPin} setHoverPin={setHoverPin} />

      {/* placed parts */}
      {placed.map((pl) => {
        const part = partsById.get(pl.partId)
        const w = nodeWidth(part)
        const selected = sel?.kind === 'node' && sel.id === pl.uid
        return (
          <g key={pl.uid} className={`node ${selected ? 'sel' : ''} ${drag?.uid === pl.uid ? 'dragging' : ''}`} transform={`translate(${pl.x},${pl.y})`}>
            <rect className="node-body" width={w} height={NODE_H} rx="10" onPointerDown={(e) => startDrag(e, pl)} />
            {part ? (
              <>
                {imageFor(part) ? (
                  // native SVG image so the hologram "screen" blend works against the bench
                  <image href={imageFor(part)} x="10" y="24" width={w - 20} height="88" preserveAspectRatio="xMidYMid meet" className="node-holo" />
                ) : (
                  <foreignObject x="10" y="22" width={w - 20} height="92" style={{ pointerEvents: 'none' }}>
                    <div className="node-img">
                      <PartImage part={part} />
                    </div>
                  </foreignObject>
                )}
                <text className="node-name" x={w / 2} y={NODE_H - 22} textAnchor="middle">
                  {part.name.length > 24 ? part.name.slice(0, 23) + '…' : part.name}
                </text>
                <text className="node-meta" x={w / 2} y={NODE_H - 8} textAnchor="middle">
                  #{part.id.toUpperCase()}
                </text>
                {part.pins.map((pin) => {
                  const pos = partPinPos({ ...pl, x: 0, y: 0 }, part, pin.name)!
                  const ref = { node: pl.uid, pin: pin.name }
                  const k = pinKey(ref)
                  return (
                    <g
                      key={pin.name}
                      className={`pin ${connected.has(k) ? 'on' : ''} ${isPending(ref) ? 'pending' : ''}`}
                      transform={`translate(${pos.x},${pos.y})`}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        clickPin(ref)
                      }}
                      onPointerEnter={() => setHoverPin(k)}
                      onPointerLeave={() => setHoverPin(null)}
                    >
                      <title>{`${pin.name}: ${pin.desc}`}</title>
                      <circle r="12" className="pin-hit" />
                      <circle r="5.5" className="pin-dot" />
                      <text y="22" textAnchor="middle" className={`pin-label ${hoverPin === k ? 'hi' : ''}`}>
                        {pin.name.length > 5 ? pin.name.slice(0, 5) : pin.name}
                      </text>
                    </g>
                  )
                })}
              </>
            ) : (
              <text className="node-name" x={w / 2} y={NODE_H / 2} textAnchor="middle">
                Part removed from Armory
              </text>
            )}
            {running && sim!.views.get(pl.uid) && (
              <SimOverlay view={sim!.views.get(pl.uid)!} w={w} uid={pl.uid} sim={sim!} />
            )}
            {selected && (
              <g
                className="wire-del"
                transform={`translate(${w},0)`}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  deleteSelection()
                }}
              >
                <circle r="13" />
                <text textAnchor="middle" dy="4.5">✕</text>
              </g>
            )}
          </g>
        )
      })}

      {/* rubber-band wire while connecting */}
      {pendingPos && (
        <path
          d={wirePath(pendingPos, { x: cursor.x, y: cursor.y, dir: cursor.y > pendingPos.y ? -1 : 1 })}
          className="wire-pending"
        />
      )}
    </svg>
  )
}

function Board({
  layer,
  connected,
  pending,
  onPin,
  hoverPin,
  setHoverPin,
}: {
  layer: 'body' | 'pins'
  connected: Set<string>
  pending: PinRef | null
  onPin: (r: PinRef) => void
  hoverPin: string | null
  setHoverPin: (k: string | null) => void
}) {
  const { x, y, w, h } = BOARD
  const pins = [...TOP_PINS, ...BOTTOM_PINS]
  if (layer === 'pins')
    return (
      <g className="board-pins">
        {pins.map((p) => {
          const pos = boardPinPos(p)!
          const ref = { node: 'board', pin: p }
          const k = `board:${p}`
          const top = pos.dir === -1
          return (
            <g
              key={p}
              className={`pin ${connected.has(k) ? 'on' : ''} ${pending?.node === 'board' && pending.pin === p ? 'pending' : ''}`}
              transform={`translate(${pos.x},${pos.y})`}
              onPointerDown={(e) => {
                e.stopPropagation()
                onPin(ref)
              }}
              onPointerEnter={() => setHoverPin(k)}
              onPointerLeave={() => setHoverPin(null)}
            >
              <title>{boardPinLabel(p)}</title>
              <circle r="12" className="pin-hit" />
              <circle r="5.5" className="pin-dot" />
              <text
                y={top ? 30 : -22}
                textAnchor={top ? 'end' : 'start'}
                transform={`rotate(-90 0 ${top ? 30 : -22})`}
                dy="3"
                className={`pin-label board-pin-label ${hoverPin === k ? 'hi' : ''}`}
              >
                {boardPinLabel(p)}
                {PWM.has(p) ? '~' : ''}
              </text>
            </g>
          )
        })}
      </g>
    )
  return (
    <g className="board">
      <rect x={x} y={y} width={w} height={h} rx="14" className="board-body" />
      <rect x={x - 18} y={y + 40} width="46" height="58" rx="4" className="board-part" />
      <rect x={x - 12} y={y + 160} width="40" height="44" rx="4" className="board-part" />
      <rect x={x + 290} y={y + 100} width="200" height="46" rx="4" className="board-chip" />
      <text x={x + 390} y={y + 129} textAnchor="middle" className="board-chip-label">
        ATMEGA328P
      </text>
      <text x={x + 70} y={y + 122} className="board-title">
        ARDUINO UNO
      </text>
      <text x={x + 72} y={y + 140} className="board-sub">
        HOLO · REV 3
      </text>
      <rect x={x + 56} y={y + 4} width={TOP_PINS.length * 28} height="24" rx="3" className="header" />
      <rect x={x + 106} y={y + h - 28} width={BOTTOM_PINS.length * 30} height="24" rx="3" className="header" />
    </g>
  )
}

function SimOverlay({ view, w, uid, sim }: { view: DeviceView; w: number; uid: string; sim: SimApi }) {
  const sliders = view.sliders ?? []
  const buttons = view.buttons ?? []
  const keys = view.keys ?? []
  const files = view.files
  const ctrlH =
    sliders.length * 40 +
    (buttons.length ? 44 : 0) +
    (keys.length ? Math.ceil(keys.length / 4) * 32 + 26 : 0) +
    (files ? 30 + Math.max(1, Math.min(files.length, 4)) * 26 : 0)
  const cx = w / 2
  const cy = 68
  return (
    <g className="sim-ov">
      {view.glow && view.glow.level > 0.02 && (
        <circle cx={cx} cy={cy} r={26 + 26 * view.glow.level} fill={view.glow.color} opacity={0.2 + 0.65 * view.glow.level} className="sim-glow" />
      )}
      {!!view.tone && (
        <g transform={`translate(${cx},${cy})`} className="sim-waves" style={{ color: '#ffb547' }}>
          <circle r="30" />
          <circle r="30" style={{ animationDelay: '.33s' }} />
          <circle r="30" style={{ animationDelay: '.66s' }} />
        </g>
      )}
      {!!view.tone && (
        <text x={w - 10} y={42} textAnchor="end" className="sim-badge">
          {view.tone >= 1000 ? `${(view.tone / 1000).toFixed(2)} kHz` : `${Math.round(view.tone)} Hz`}
        </text>
      )}
      {view.text && !view.tone && (
        <text x={w - 10} y={42} textAnchor="end" className="sim-badge">
          {view.text}
        </text>
      )}
      {view.angle !== undefined && (
        <line
          x1={cx}
          y1={cy}
          x2={cx + Math.cos(Math.PI - (view.angle * Math.PI) / 180) * 40}
          y2={cy - Math.sin((view.angle * Math.PI) / 180) * 40}
          className="sim-horn"
        />
      )}
      {view.unsupported && (
        <g>
          <rect x="6" y="50" width={w - 12} height="30" rx="4" className="sim-unsup-bg" />
          <text x={cx} y="69" textAnchor="middle" className="sim-unsup">
            {view.unsupported}
          </text>
        </g>
      )}
      {ctrlH > 0 && (
        <foreignObject x="0" y={NODE_H + 8} width={Math.max(w, 170)} height={ctrlH}>
          <div className="sim-ctrl" onPointerDown={(e) => e.stopPropagation()}>
            {sliders.map((s) => (
              <label key={s.key} className="sim-slider">
                <span>
                  {s.label}
                  <b>
                    {s.value}
                    {s.unit}
                  </b>
                </span>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  defaultValue={s.value}
                  onInput={(e) => sim.setSlider(uid, s.key, Number((e.target as HTMLInputElement).value))}
                />
              </label>
            ))}
            {keys.length > 0 && (
              <div className="sim-remote">
                <span className="sim-remote-title">REMOTE · TAP A KEY</span>
                {keys.map((k) => (
                  <button key={k.key} onClick={() => sim.pressKey(uid, k.key)}>
                    {k.label}
                  </button>
                ))}
              </div>
            )}
            {files && (
              <div className="sim-files">
                <span className="sim-remote-title">{view.filesNote ?? 'SD CARD'}</span>
                {files.length === 0 && <span className="dim">empty card</span>}
                {files.slice(0, 4).map((f) => (
                  <div key={f.name} className="sim-file">
                    <span>📄 {f.name}</span>
                    <span className="dim">{f.size} B</span>
                    <button onClick={() => sim.downloadFile(uid, f.name)} title={`Download ${f.name}`}>
                      ⇩
                    </button>
                  </div>
                ))}
              </div>
            )}
            {buttons.map((b) => (
              <button
                key={b.key}
                className={`sim-press ${b.pressed ? 'down' : ''}`}
                onPointerDown={(e) => {
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId) // stay "held" if the finger slides off
                  } catch {
                    /* pointer already released */
                  }
                  sim.setButton(uid, b.key, true)
                }}
                onPointerUp={() => sim.setButton(uid, b.key, false)}
                onPointerCancel={() => sim.setButton(uid, b.key, false)}
              >
                {b.pressed ? '● ' : '○ '}HOLD TO {b.label}
              </button>
            ))}
          </div>
        </foreignObject>
      )}
    </g>
  )
}
