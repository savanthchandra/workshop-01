import { Edges } from '@react-three/drei'
import { useGlide } from './useGlide'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { ROVER_PARTS } from '../../bay/rover'
import { DetailPart, type Look } from './DetailPart'
import { Cables, type WiringView } from './Cables'

export interface LiveControls {
  speed: number // -1..1
  steer: number // -1..1
  pan: number // degrees, -90..90
  tilt: number // degrees, -45..45
  led: string // colour of rear LEDs
}

interface Props {
  explode: number // 0..1
  /** parts that exist on the bench (assembly mode hides the rest) */
  visible: Set<string>
  /** the part flying in during assembly */
  incoming: string | null
  selected: string | null
  hovered: string | null
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
  live: LiveControls | null
  /** Blender parts by id (from picar-b.glb); missing ids fall back to the simple shapes */
  detail?: Record<string, THREE.Object3D>
  look?: Look
  /** cables to draw (wiring steps) */
  wiring?: WiringView
}

// head parts are modelled in world space in Blender; these move them into the moving head groups
const HEAD_OFFSET: Record<string, [number, number, number]> = {
  pan: [-0.7, -1.08, 0],
  tilt: [-0.7, -1.52, 0],
  ultra: [-0.7, -1.52, 0],
  camera: [-0.7, -1.52, 0],
}

const CYAN = new THREE.Color('#3fe0ff')
const AMBER = new THREE.Color('#ffb547')
const WHITE = new THREE.Color('#e6f8ff')

/** Holographic material: dark translucent body with glowing edges (added per mesh). */
function Holo({ tone = '#0b3550', opacity = 0.5, emissive = '#0d5577' }: { tone?: string; opacity?: number; emissive?: string }) {
  return <meshStandardMaterial color={tone} emissive={emissive} emissiveIntensity={0.55} transparent opacity={opacity} metalness={0.3} roughness={0.35} depthWrite={false} />
}

function Box({ size, pos, tone, rot, edge }: { size: [number, number, number]; pos: [number, number, number]; tone?: string; rot?: [number, number, number]; edge: THREE.Color }) {
  return (
    <mesh position={pos} rotation={rot}>
      <boxGeometry args={size} />
      <Holo tone={tone} />
      <Edges color={edge} threshold={20} />
    </mesh>
  )
}

function Cyl({ r, h, pos, rot, tone, seg = 24, edge }: { r: number; h: number; pos: [number, number, number]; rot?: [number, number, number]; tone?: string; seg?: number; edge: THREE.Color }) {
  return (
    <mesh position={pos} rotation={rot}>
      <cylinderGeometry args={[r, r, h, seg]} />
      <Holo tone={tone} />
      <Edges color={edge} threshold={25} />
    </mesh>
  )
}

/** A wheel: tyre + hub, spins around its axle (z). */
function Wheel({ pos, r, w, spin, steer = 0, edge, src, look }: { pos: [number, number, number]; r: number; w: number; spin: React.MutableRefObject<number>; steer?: number; edge: THREE.Color; src?: THREE.Object3D; look?: Look }) {
  const ref = useRef<THREE.Group>(null)
  useFrame(() => {
    if (ref.current) ref.current.rotation.z = -spin.current
  })
  return (
    <group position={pos} rotation={[0, steer, 0]}>
      <group ref={ref}>
        {src ? (
          <group scale={r / 0.42}>
            <DetailPart source={src} look={look ?? 'holo'} edge={edge} />
          </group>
        ) : (
        <>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[r, r, w, 28, 1]} />
          <Holo tone="#06202f" opacity={0.6} />
          <Edges color={edge} threshold={8} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[r * 0.45, r * 0.45, w * 1.05, 6]} />
          <Holo tone="#0d4a66" />
          <Edges color={edge} threshold={10} />
        </mesh>
        {/* tread marks so spinning is visible */}
        {Array.from({ length: 14 }, (_, i) => {
          const a = (i / 14) * Math.PI * 2
          return (
            <mesh key={i} position={[Math.cos(a) * r, Math.sin(a) * r, 0]} rotation={[0, 0, a]}>
              <boxGeometry args={[0.05, 0.07, w * 1.02]} />
              <meshBasicMaterial color={edge} transparent opacity={0.55} />
            </mesh>
          )
        })}
        </>
        )}
      </group>
    </group>
  )
}

export function RoverModel({ explode, visible, incoming, selected, hovered, onHover, onSelect, live, detail, look = 'holo', wiring }: Props) {
  const ex = useGlide(explode)
  const spin = useRef(0)
  const head = useRef<THREE.Group>(null)
  const tiltRef = useRef<THREE.Group>(null)
  const incomingT = useRef(0)
  const lastIncoming = useRef<string | null>(null)
  const groups = useRef<Record<string, THREE.Group | null>>({})

  const defs = useMemo(() => Object.fromEntries(ROVER_PARTS.map((p) => [p.id, p])), [])
  const explodeDirs = useMemo(() => Object.fromEntries(ROVER_PARTS.map((p) => [p.id, p.explode])), [])

  useFrame((_, dt) => {
    if (live) spin.current += live.speed * dt * 8
    // pan/tilt the head smoothly
    if (head.current) head.current.rotation.y += (((live?.pan ?? 0) * Math.PI) / 180 - head.current.rotation.y) * Math.min(1, dt * 6)
    if (tiltRef.current) tiltRef.current.rotation.z += (((live?.tilt ?? 0) * Math.PI) / 180 - tiltRef.current.rotation.z) * Math.min(1, dt * 6)
    // the incoming assembly part flies from its exploded position into place
    if (incoming !== lastIncoming.current) {
      lastIncoming.current = incoming
      incomingT.current = 0
    }
    incomingT.current = Math.min(1, incomingT.current + dt * 1.1)
    for (const [id, g] of Object.entries(groups.current)) {
      if (!g) continue
      const e = defs[id].explode
      const k = id === incoming ? Math.max(ex.current, 1 - easeOut(incomingT.current)) : ex.current
      // explode is already smoothed by useGlide; only the step-change of the incoming part needs easing here
      const f = id === incoming ? Math.min(1, dt * 7) : 1
      g.position.x += (e[0] * k - g.position.x) * f
      g.position.y += (e[1] * k - g.position.y) * f
      g.position.z += (e[2] * k - g.position.z) * f
    }
  })

  const edgeFor = (id: string) => (id === selected ? AMBER : id === hovered ? WHITE : CYAN)

  const part = (id: string, children: (edge: THREE.Color) => ReactNode) =>
    visible.has(id) && (
      <group
        key={id}
        ref={(g) => (groups.current[id] = g)}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation()
          onHover(id)
        }}
        onPointerOut={() => onHover(null)}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation()
          onSelect(id)
        }}
      >
        {detail?.[id] ? <DetailPart source={detail[id]} look={look} edge={edgeFor(id)} offset={HEAD_OFFSET[id]} /> : children(edgeFor(id))}
      </group>
    )

  const steer = (live?.steer ?? 0) * 0.45
  const ledColor = live?.led ?? '#ff3355'

  return (
    <group position={[0, 0, 0]}>
      {wiring && <Cables view={wiring} explode={ex} partExplode={explodeDirs} visible={visible} look={look} />}
      {part('chassis', (e) => (
        <>
          <Box size={[2.5, 0.06, 1.15]} pos={[0, 0.55, 0]} edge={e} />
          {[-0.9, 0, 0.9].map((x) => (
            <Box key={x} size={[0.08, 0.07, 0.9]} pos={[x, 0.55, 0]} edge={e} tone="#0d4a66" />
          ))}
        </>
      ))}
      {part('motor', (e) => (
        <>
          <Box size={[0.5, 0.28, 0.3]} pos={[-0.85, 0.4, 0.15]} edge={e} tone="#3a3a10" />
          <Cyl r={0.12} h={0.4} pos={[-0.85, 0.4, -0.15]} rot={[Math.PI / 2, 0, 0]} edge={e} />
          <Cyl r={0.035} h={1.7} pos={[-0.85, 0.42, 0]} rot={[Math.PI / 2, 0, 0]} edge={e} seg={8} />
        </>
      ))}
      {part('wheelsRear', (e) => (
        <>
          <Wheel pos={[-0.85, 0.42, 0.8]} r={0.42} w={0.3} spin={spin} edge={e} src={detail?.wheel} look={look} />
          <Wheel pos={[-0.85, 0.42, -0.8]} r={0.42} w={0.3} spin={spin} edge={e} src={detail?.wheel} look={look} />
        </>
      ))}
      {part('steer', (e) => (
        <>
          <Box size={[0.42, 0.22, 0.22]} pos={[0.9, 0.68, 0]} edge={e} tone="#103a6e" />
          <Box size={[0.08, 0.04, 1.25]} pos={[0.98, 0.45, 0]} rot={[0, steer * 0.3, 0]} edge={e} />
        </>
      ))}
      {part('wheelsFront', (e) => (
        <>
          <Wheel pos={[0.95, 0.38, 0.75]} r={0.37} w={0.26} spin={spin} steer={steer} edge={e} src={detail?.wheel} look={look} />
          <Wheel pos={[0.95, 0.38, -0.75]} r={0.37} w={0.26} spin={spin} steer={steer} edge={e} src={detail?.wheel} look={look} />
        </>
      ))}
      {part('line', (e) => (
        <>
          <Box size={[0.22, 0.04, 0.7]} pos={[1.15, 0.47, 0]} edge={e} tone="#0f3a7a" />
          {[-0.22, 0, 0.22].map((z) => (
            <Box key={z} size={[0.08, 0.06, 0.1]} pos={[1.15, 0.42, z]} edge={e} tone="#111" />
          ))}
        </>
      ))}
      {part('battery', (e) => <Box size={[1.0, 0.22, 0.5]} pos={[-0.15, 0.7, 0]} edge={e} tone="#1a1a1a" />)}
      {part('cells', (e) => (
        <>
          <Cyl r={0.09} h={0.85} pos={[-0.15, 0.74, 0.11]} rot={[0, 0, Math.PI / 2]} edge={e} tone="#3b1d6e" />
          <Cyl r={0.09} h={0.85} pos={[-0.15, 0.74, -0.11]} rot={[0, 0, Math.PI / 2]} edge={e} tone="#3b1d6e" />
        </>
      ))}
      {part('top', (e) => (
        <>
          <Box size={[2.1, 0.06, 1.1]} pos={[0, 1.05, 0]} edge={e} />
          {[
            [-0.9, 0.45],
            [-0.9, -0.45],
            [0.7, 0.45],
            [0.7, -0.45],
          ].map(([x, z]) => (
            <Cyl key={`${x}${z}`} r={0.03} h={0.48} pos={[x, 0.8, z]} edge={e} seg={6} tone="#6b5a1a" />
          ))}
        </>
      ))}
      {part('pi', (e) => (
        <>
          <Box size={[0.85, 0.03, 0.56]} pos={[-0.4, 1.13, 0]} edge={e} tone="#0f4a2a" />
          <Box size={[0.17, 0.15, 0.13]} pos={[-0.78, 1.21, 0.17]} edge={e} tone="#555" />
          <Box size={[0.17, 0.15, 0.13]} pos={[-0.78, 1.21, -0.02]} edge={e} tone="#555" />
          <Box size={[0.2, 0.13, 0.15]} pos={[-0.78, 1.2, -0.19]} edge={e} tone="#555" />
          <Box size={[0.5, 0.06, 0.05]} pos={[-0.38, 1.18, 0.24]} edge={e} tone="#111" />
          <Box size={[0.14, 0.02, 0.14]} pos={[-0.35, 1.155, -0.05]} edge={e} tone="#222" />
        </>
      ))}
      {part('hat', (e) => (
        <>
          <Box size={[0.85, 0.03, 0.56]} pos={[-0.4, 1.32, 0]} edge={e} tone="#0f4a2a" />
          <Cyl r={0.06} h={0.14} pos={[-0.15, 1.41, -0.12]} edge={e} tone="#222" />
          <Cyl r={0.06} h={0.14} pos={[-0.15, 1.41, 0.02]} edge={e} tone="#222" />
          {Array.from({ length: 6 }, (_, i) => (
            <Box key={i} size={[0.05, 0.07, 0.09]} pos={[-0.65 + i * 0.07, 1.37, -0.2]} edge={e} tone="#806010" />
          ))}
          <Box size={[0.14, 0.08, 0.1]} pos={[-0.12, 1.37, 0.18]} edge={e} tone="#ddd" />
        </>
      ))}
      {part('leds', () => (
        <>
          {[0.38, -0.38].map((z) => (
            <mesh key={z} position={[-1.08, 1.1, z]}>
              <boxGeometry args={[0.06, 0.12, 0.16]} />
              <meshBasicMaterial color={ledColor} />
            </mesh>
          ))}
        </>
      ))}
      {part('ws', () => (
        <>
          {[-0.6, -0.2, 0.2, 0.6].map((x, i) => (
            <mesh key={x} position={[x, 1.02, 0.57]}>
              <boxGeometry args={[0.1, 0.05, 0.03]} />
              <meshBasicMaterial color={['#3fe0ff', '#b46bff', '#3dffa8', '#ffb547'][i]} />
            </mesh>
          ))}
        </>
      ))}
      {part('mic', (e) => <Box size={[0.2, 0.05, 0.08]} pos={[-0.95, 1.21, 0.17]} edge={e} tone="#222" />)}

      {/* camera head: pan servo turns the whole head, tilt servo nods the sensors */}
      <group position={[0.7, 1.08, 0]}>
        {part('pan', (e) => <Box size={[0.24, 0.24, 0.2]} pos={[0, 0.12, 0]} edge={e} tone="#103a6e" />)}
        <group ref={head} position={[0, 0.26, 0]}>
          <group ref={tiltRef} position={[0, 0.18, 0]}>
            {part('tilt', (e) => (
              <>
                <Box size={[0.2, 0.22, 0.22]} pos={[0, -0.02, 0]} edge={e} tone="#103a6e" />
                <Box size={[0.04, 0.4, 0.62]} pos={[0.14, 0.12, 0]} edge={e} />
              </>
            ))}
            {part('ultra', (e) => (
              <>
                <Box size={[0.04, 0.24, 0.5]} pos={[0.2, 0.08, 0]} edge={e} tone="#0f3a7a" />
                <Cyl r={0.08} h={0.12} pos={[0.27, 0.08, 0.13]} rot={[0, 0, Math.PI / 2]} edge={e} tone="#ccc" />
                <Cyl r={0.08} h={0.12} pos={[0.27, 0.08, -0.13]} rot={[0, 0, Math.PI / 2]} edge={e} tone="#ccc" />
              </>
            ))}
            {part('camera', (e) => (
              <>
                <Box size={[0.03, 0.14, 0.14]} pos={[0.2, 0.3, 0]} edge={e} tone="#0f4a2a" />
                <Cyl r={0.035} h={0.06} pos={[0.24, 0.3, 0]} rot={[0, 0, Math.PI / 2]} edge={e} tone="#111" />
              </>
            ))}
          </group>
        </group>
      </group>
    </group>
  )
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
