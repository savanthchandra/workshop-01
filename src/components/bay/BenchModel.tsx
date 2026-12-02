import { Billboard, Edges, Html } from '@react-three/drei'
import { useFrame, useLoader, type ThreeEvent } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { BOARD, BOTTOM_PINS, NODE_H, TOP_PINS, WIRE_COLOR, boardPinLabel, boardPinPos, nodeWidth, partPinPos, wireKind } from '../../bench/layout'
import type { Project } from '../../bench/types'
import type { Part } from '../../types'
import { imageFor } from '../PartImage'
import { useGlideState } from './useGlide'

// Workbench pixels → 3D units (200 px = 1 unit), centred on the bench
const S = 200
const CX = 480
const CY = 400
const X = (px: number) => (px - CX) / S
const Z = (py: number) => (py - CY) / S

const CYAN = new THREE.Color('#3fe0ff')
const AMBER = new THREE.Color('#ffb547')
const WHITE = new THREE.Color('#e6f8ff')

interface Props {
  project: Project
  partsById: Map<string, Part>
  explode: number
  /** uids visible in assembly mode ('board' included); null = everything */
  visible: Set<string> | null
  /** uids whose wires are drawn; null = all */
  wired: Set<string> | null
  selected: string | null
  hovered: string | null
  onHover: (uid: string | null) => void
  onSelect: (uid: string) => void
}

function Holo({ tone = '#0b3550', opacity = 0.55 }: { tone?: string; opacity?: number }) {
  return <meshStandardMaterial color={tone} emissive="#0d5577" emissiveIntensity={0.55} transparent opacity={opacity} metalness={0.3} roughness={0.35} depthWrite={false} />
}

/** Floating hologram of the part's picture (black background blends away). */
function PartPicture({ url }: { url: string }) {
  const tex = useLoader(THREE.TextureLoader, url)
  return (
    <Billboard position={[0, 0.42, 0]}>
      <mesh>
        <planeGeometry args={[0.46, 0.46]} />
        <meshBasicMaterial map={tex} color="#9feaff" transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </Billboard>
  )
}

/** A wire as a glowing 3D arc with a pulse travelling along it. */
function Wire3D({ a, b, color, seed }: { a: THREE.Vector3; b: THREE.Vector3; color: string; seed: number }) {
  // rebuild the tube only when an end actually moves (not on every render)
  const { curve, geo } = useMemo(() => {
    const mid = a.clone().lerp(b, 0.5)
    mid.y += 0.35 + a.distanceTo(b) * 0.18
    const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone())
    return { curve, geo: new THREE.TubeGeometry(curve, 40, 0.014, 6, false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.x, a.y, a.z, b.x, b.y, b.z])
  useEffect(() => () => geo.dispose(), [geo])
  const dot = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (dot.current) dot.current.position.copy(curve.getPoint((clock.elapsedTime * 0.45 + seed) % 1))
  })
  return (
    <group>
      <mesh geometry={geo}>
        <meshBasicMaterial color={color} transparent opacity={0.85} toneMapped={false} />
      </mesh>
      <mesh ref={dot}>
        <sphereGeometry args={[0.03, 10, 10]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </mesh>
    </group>
  )
}

export function BenchModel({ project, partsById, explode: explodeTarget, visible, wired, selected, hovered, onHover, onSelect }: Props) {
  const explode = useGlideState(explodeTarget)
  const show = (uid: string) => !visible || visible.has(uid)
  const edge = (uid: string) => (uid === selected ? AMBER : uid === hovered ? WHITE : CYAN)

  // where each placed part sits (with explode applied)
  const layout = useMemo(() => {
    const out = new Map<string, { pos: THREE.Vector3; w: number; d: number }>()
    for (const pl of project.placed) {
      const part = partsById.get(pl.partId)
      const wpx = nodeWidth(part)
      const cx = X(pl.x + wpx / 2)
      const cz = Z(pl.y + NODE_H / 2)
      const dir = new THREE.Vector2(cx, cz)
      if (dir.length() > 0.01) dir.normalize()
      out.set(pl.uid, {
        pos: new THREE.Vector3(cx + dir.x * explode * 0.9, 0.08 + explode * 1.1, cz + dir.y * explode * 0.9),
        w: (wpx / S) * 0.9,
        d: (NODE_H / S) * 0.7,
      })
    }
    return out
  }, [project.placed, partsById, explode])

  const boardY = 0.12 - explode * 0.15

  const pinWorld = (node: string, pin: string): THREE.Vector3 | null => {
    if (node === 'board') {
      const p = boardPinPos(pin)
      return p ? new THREE.Vector3(X(p.x), boardY + 0.1, Z(p.y)) : null
    }
    const pl = project.placed.find((x) => x.uid === node)
    const L = layout.get(node)
    if (!pl || !L) return null
    const part = partsById.get(pl.partId)
    const p = partPinPos({ ...pl, x: 0, y: 0 }, part, pin)
    if (!p) return null
    const wpx = nodeWidth(part)
    return new THREE.Vector3(L.pos.x + ((p.x - wpx / 2) / S) * 0.9, L.pos.y + 0.09, L.pos.z - L.d / 2)
  }

  const bw = BOARD.w / S
  const bd = BOARD.h / S
  const bc = new THREE.Vector3(X(BOARD.x + BOARD.w / 2), boardY, Z(BOARD.y + BOARD.h / 2))

  const handlers = (uid: string) => ({
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      onHover(uid)
    },
    onPointerOut: () => onHover(null),
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      onSelect(uid)
    },
  })

  return (
    <group>
      {/* holographic Arduino Uno */}
      {show('board') && (
        <group {...handlers('board')}>
          <mesh position={bc}>
            <boxGeometry args={[bw, 0.06, bd]} />
            <Holo tone="#08304a" />
            <Edges color={edge('board')} threshold={15} />
          </mesh>
          <mesh position={[bc.x + 0.2, bc.y + 0.06, bc.z - 0.05]}>
            <boxGeometry args={[0.95, 0.05, 0.22]} />
            <Holo tone="#050a10" opacity={0.8} />
            <Edges color={edge('board')} threshold={15} />
          </mesh>
          <mesh position={[bc.x - bw / 2 + 0.05, bc.y + 0.08, bc.z - 0.35]}>
            <boxGeometry args={[0.28, 0.16, 0.24]} />
            <Holo tone="#556" />
            <Edges color={edge('board')} threshold={15} />
          </mesh>
          {[...TOP_PINS, ...BOTTOM_PINS].map((p) => {
            const pp = boardPinPos(p)!
            const used = project.wires.some((w) => (w.from.node === 'board' && w.from.pin === p) || (w.to.node === 'board' && w.to.pin === p))
            return (
              <mesh key={p} position={[X(pp.x), bc.y + 0.06, Z(pp.y)]}>
                <boxGeometry args={[0.07, 0.07, 0.07]} />
                <meshBasicMaterial color={used ? '#3fe0ff' : '#ffb547'} transparent opacity={used ? 1 : 0.5} toneMapped={false} />
                {used && (
                  <Html center position={[0, 0.12, 0]} distanceFactor={4.2} style={{ pointerEvents: 'none' }}>
                    <span className="pin3d">{boardPinLabel(p)}</span>
                  </Html>
                )}
              </mesh>
            )
          })}
          <Html center position={[bc.x - 0.6, bc.y + 0.12, bc.z + 0.25]} distanceFactor={4.2} style={{ pointerEvents: 'none' }}>
            <span className="label3d">ARDUINO UNO</span>
          </Html>
        </group>
      )}

      {/* parts */}
      {project.placed.map((pl) => {
        const part = partsById.get(pl.partId)
        const L = layout.get(pl.uid)
        if (!part || !L || !show(pl.uid)) return null
        const url = imageFor(part)
        const wpx = nodeWidth(part)
        return (
          <group key={pl.uid} position={L.pos} {...handlers(pl.uid)}>
            <mesh>
              <boxGeometry args={[L.w, 0.05, L.d]} />
              <Holo tone="#0d3d2a" />
              <Edges color={edge(pl.uid)} threshold={15} />
            </mesh>
            {part.pins.map((pin) => {
              const p = partPinPos({ ...pl, x: 0, y: 0 }, part, pin.name)!
              return (
                <mesh key={pin.name} position={[((p.x - wpx / 2) / S) * 0.9, 0.06, -L.d / 2 + 0.03]}>
                  <boxGeometry args={[0.035, 0.08, 0.035]} />
                  <meshBasicMaterial color="#ffb547" toneMapped={false} />
                </mesh>
              )
            })}
            {url && (
              <Suspense fallback={null}>
                <PartPicture url={url} />
              </Suspense>
            )}
            <Html center position={[0, -0.02, L.d / 2 + 0.12]} distanceFactor={4.2} style={{ pointerEvents: 'none' }}>
              <span className={`label3d ${pl.uid === selected ? 'sel' : ''}`}>{part.name}</span>
            </Html>
          </group>
        )
      })}

      {/* wires */}
      {project.wires.map((w, i) => {
        const touches = (uid: string) => w.from.node === uid || w.to.node === uid
        const partUid = w.from.node !== 'board' ? w.from.node : w.to.node
        if (wired && !wired.has(partUid)) return null
        if (visible && (!show(w.from.node) || !show(w.to.node))) return null
        const a = pinWorld(w.from.node, w.from.pin)
        const b = pinWorld(w.to.node, w.to.pin)
        if (!a || !b) return null
        const kind = wireKind(w.from, w.to)
        const dim = selected && selected !== 'board' && !touches(selected)
        return <Wire3D key={w.id} a={a} b={b} color={dim ? '#1d4a5e' : WIRE_COLOR[kind]} seed={(i * 0.37) % 1} />
      })}
    </group>
  )
}
