import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import type { Cable, V3, WireStep } from '../../bay/wiring'

/** Which cables to draw: the first `shown` wiring steps; `active` is highlighted, the rest dimmed (-1 = none dimmed). */
export interface WiringView {
  steps: WireStep[]
  shown: number
  active: number
  /** part whose cables stay bright (the rest dim); null = none */
  focus?: string | null
}

interface Props {
  view: WiringView
  /** smoothed explode amount (0 assembled .. 1 exploded) */
  explode: MutableRefObject<number>
  /** each part's explode direction, so cable ends follow their parts */
  partExplode: Record<string, V3>
  visible: Set<string>
  look?: 'holo' | 'real'
}

const UP = new THREE.Vector3(0, 1, 0)
const X = new THREE.Vector3(1, 0, 0)
const SEGMENTS = 40
const GROW_S = 0.9 // seconds for a new cable to draw itself in

/** All cables of a model. Rendered inside the model so they move (and fly) with it. */
export function Cables({ view, explode, partExplode, visible, look = 'holo' }: Props) {
  const list = useMemo(
    () => view.steps.slice(0, view.shown).flatMap((s, si) => s.cables.map((c, ci) => ({ c, si, key: `${s.id}-${ci}` }))),
    [view.steps, view.shown],
  )
  return (
    <group>
      {list.map(({ c, si, key }, i) =>
        visible.has(c.from) && visible.has(c.to) ? (
          <CableMesh
            key={key}
            cable={c}
            dim={(view.active >= 0 && si !== view.active) || (!!view.focus && c.from !== view.focus && c.to !== view.focus)}
            explode={explode}
            fromEx={partExplode[c.from] ?? [0, 0, 0]}
            toEx={partExplode[c.to] ?? [0, 0, 0]}
            look={look}
            seed={(i * 0.37) % 1}
          />
        ) : null,
      )}
    </group>
  )
}

function CableMesh({
  cable,
  dim,
  explode,
  fromEx,
  toEx,
  look,
  seed,
}: {
  cable: Cable
  dim: boolean
  explode: MutableRefObject<number>
  fromEx: V3
  toEx: V3
  look: 'holo' | 'real'
  seed: number
}) {
  const n = cable.colors.length
  const meshes = useRef<(THREE.Mesh | null)[]>([])
  const pulse = useRef<THREE.Mesh>(null)
  const curve = useRef<THREE.CatmullRomCurve3 | null>(null)
  const lastE = useRef(-1)
  const grow = useRef(0)
  const t = useRef(seed * 10)

  // side-by-side offset for multi-wire cables, across the cable's overall direction
  const side = useMemo(() => {
    const a = new THREE.Vector3(...cable.points[0])
    const b = new THREE.Vector3(...cable.points[cable.points.length - 1])
    const chord = b.sub(a)
    let s = new THREE.Vector3().crossVectors(chord, UP)
    if (s.lengthSq() < 1e-6) s = new THREE.Vector3().crossVectors(chord, X)
    return s.normalize().multiplyScalar(cable.r * 2.3)
  }, [cable])

  const rebuild = (e: number) => {
    const last = cable.points.length - 1
    const pts = cable.points.map((p, k) => {
      const f = k / last
      return new THREE.Vector3(
        p[0] + (fromEx[0] + (toEx[0] - fromEx[0]) * f) * e,
        p[1] + (fromEx[1] + (toEx[1] - fromEx[1]) * f) * e,
        p[2] + (fromEx[2] + (toEx[2] - fromEx[2]) * f) * e,
      )
    })
    curve.current = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
    meshes.current.forEach((m, i) => {
      if (!m) return
      const off = side.clone().multiplyScalar(i - (n - 1) / 2)
      const c = new THREE.CatmullRomCurve3(
        pts.map((p) => p.clone().add(off)),
        false,
        'centripetal',
      )
      const old = m.geometry
      m.geometry = new THREE.TubeGeometry(c, SEGMENTS, cable.r, 6, false)
      old.dispose()
    })
  }

  useEffect(
    () => () => {
      meshes.current.forEach((m) => m?.geometry.dispose())
    },
    [],
  )

  useFrame((_, dt) => {
    const e = explode.current
    if (Math.abs(e - lastE.current) > 0.002) {
      lastE.current = e
      rebuild(e)
    }
    grow.current = Math.min(1, grow.current + dt / GROW_S)
    t.current += dt
    // cables fade out as the model comes apart (they'd only be a tangle when exploded)
    const fade = Math.max(0, Math.min(1, 1 - e * 2.4))
    const op = fade * (dim ? 0.28 : 0.95)
    for (const m of meshes.current) {
      if (!m) continue
      m.visible = op > 0.01
      ;(m.material as THREE.MeshStandardMaterial).opacity = op
      const idx = m.geometry.index
      if (idx) m.geometry.setDrawRange(0, Math.ceil((idx.count * easeOut(grow.current)) / 6) * 6)
    }
    if (pulse.current && curve.current) {
      const show = !dim && grow.current >= 1 && fade > 0.5
      pulse.current.visible = show
      if (show) pulse.current.position.copy(curve.current.getPointAt((t.current * 0.4) % 1))
    }
  })

  return (
    <group>
      {cable.colors.map((col, i) => (
        <mesh key={i} ref={(m) => (meshes.current[i] = m)}>
          <bufferGeometry />
          <meshStandardMaterial
            color={col}
            emissive={col}
            emissiveIntensity={look === 'real' ? 0.25 : 0.85}
            roughness={0.45}
            metalness={0.1}
            transparent
            opacity={0}
          />
        </mesh>
      ))}
      <mesh ref={pulse} visible={false}>
        <sphereGeometry args={[Math.max(0.014, cable.r * 1.9), 10, 10]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.9} toneMapped={false} />
      </mesh>
    </group>
  )
}

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)
