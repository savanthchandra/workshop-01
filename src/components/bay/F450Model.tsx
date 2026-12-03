import { Edges, Line } from '@react-three/drei'
import { useGlide } from './useGlide'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { F450_PARTS } from '../../bay/f450'
import { Cables, type WiringView } from './Cables'
import { stepF450, type F450Input, type F450State, type Waypoint } from '../../bay/f450Physics'

export interface F450LiveBridge {
  stateRef: React.MutableRefObject<F450State>
  inputRef: React.MutableRefObject<F450Input>
  waypoints: Waypoint[]
  activeWpIndex: number
}

interface Props {
  explode: number
  visible: Set<string>
  incoming: string | null
  selected: string | null
  hovered: string | null
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
  live: F450LiveBridge | null
  wiring?: WiringView
}

const CYAN = new THREE.Color('#3fe0ff')
const AMBER = new THREE.Color('#ffb547')
const WHITE = new THREE.Color('#e6f8ff')
const RED_ARM = new THREE.Color('#ff5470')

// 450mm wheelbase arm tips: [M1 FL, M2 FR, M3 RL, M4 RR]
const ARM_TIPS: [number, number, number, number][] = [
  [1.35, 0.85, -1.35, 1], // M1 FL (CW)
  [1.35, 0.85, 1.35, -1], // M2 FR (CCW)
  [-1.35, 0.85, -1.35, -1], // M3 RL (CCW)
  [-1.35, 0.85, 1.35, 1], // M4 RR (CW)
]

function Holo({ tone = '#0b3550', opacity = 0.54, emissive = '#0d5577' }: { tone?: string; opacity?: number; emissive?: string }) {
  return <meshStandardMaterial color={tone} emissive={emissive} emissiveIntensity={0.55} transparent opacity={opacity} metalness={0.3} roughness={0.35} depthWrite={false} />
}

function Box({
  size,
  pos,
  rot,
  tone,
  emissive,
  edge,
}: {
  size: [number, number, number]
  pos: [number, number, number]
  rot?: [number, number, number]
  tone?: string
  emissive?: string
  edge: THREE.Color
}) {
  return (
    <mesh position={pos} rotation={rot}>
      <boxGeometry args={size} />
      <Holo tone={tone} emissive={emissive} />
      <Edges color={edge} threshold={20} />
    </mesh>
  )
}

function Cyl({
  r,
  h,
  pos,
  rot,
  tone,
  seg = 24,
  edge,
}: {
  r: number
  h: number
  pos: [number, number, number]
  rot?: [number, number, number]
  tone?: string
  seg?: number
  edge: THREE.Color
}) {
  return (
    <mesh position={pos} rotation={rot}>
      <cylinderGeometry args={[r, r, h, seg]} />
      <Holo tone={tone} />
      <Edges color={edge} threshold={25} />
    </mesh>
  )
}

function Prop1045({
  pos,
  dir,
  spinRef,
  idx,
  edge,
}: {
  pos: [number, number, number]
  dir: number
  spinRef: React.MutableRefObject<[number, number, number, number]>
  idx: number
  edge: THREE.Color
}) {
  const bladesRef = useRef<THREE.Group>(null)
  const discMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const angle = useRef(0)

  useFrame((_, dt) => {
    const m = spinRef.current[idx]
    angle.current += dir * m * dt * 38
    if (bladesRef.current) bladesRef.current.rotation.y = angle.current
    if (discMatRef.current) discMatRef.current.opacity = m > 0.08 ? Math.min(0.3, m * 0.34) : 0
  })

  return (
    <group position={pos}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.16, 0.82, 36]} />
        <meshBasicMaterial ref={discMatRef} color={dir > 0 ? '#3fe0ff' : '#ffb547'} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <group ref={bladesRef}>
        <mesh>
          <cylinderGeometry args={[0.09, 0.11, 0.12, 16]} />
          <Holo tone="#165a7a" opacity={0.8} />
          <Edges color={edge} />
        </mesh>
        <mesh position={[0.42, 0.01, 0]} rotation={[0.14 * dir, 0, 0]}>
          <boxGeometry args={[0.78, 0.02, 0.13]} />
          <Holo tone="#0e4a68" opacity={0.68} />
          <Edges color={edge} />
        </mesh>
        <mesh position={[-0.42, 0.01, 0]} rotation={[-0.14 * dir, 0, 0]}>
          <boxGeometry args={[0.78, 0.02, 0.13]} />
          <Holo tone="#0e4a68" opacity={0.68} />
          <Edges color={edge} />
        </mesh>
      </group>
    </group>
  )
}

/** Gazebo-style 3D GPS waypoint markers, flight path, and arena pylons. */
function MissionArena({ waypoints, activeIdx }: { waypoints: Waypoint[]; activeIdx: number }) {
  const points = useMemo(() => {
    if (waypoints.length < 2) return null
    const pts = waypoints.map((w) => [w.x, w.y + 0.85, w.z] as [number, number, number])
    pts.push(pts[0])
    return pts
  }, [waypoints])

  return (
    <group>
      {/* Perimeter boundary pylons */}
      {[
        [4.5, 0, -4.5],
        [4.5, 0, 4.5],
        [-4.5, 0, -4.5],
        [-4.5, 0, 4.5],
      ].map(([x, , z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.5, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 3, 8]} />
            <meshBasicMaterial color="#3fe0ff" transparent opacity={0.22} />
          </mesh>
          <mesh position={[0, 3.05, 0]}>
            <octahedronGeometry args={[0.1]} />
            <meshBasicMaterial color="#3fe0ff" transparent opacity={0.5} />
          </mesh>
        </group>
      ))}

      {/* Flight path line */}
      {points && <Line points={points} color="#3fe0ff" lineWidth={1.5} dashed dashSize={0.22} gapSize={0.14} transparent opacity={0.6} />}

      {/* 3D Waypoint Beacons */}
      {waypoints.map((w, i) => {
        const isActive = i === activeIdx % waypoints.length
        const color = isActive ? '#3dffa8' : '#ffb547'
        const alt = w.y + 0.85
        return (
          <group key={w.id} position={[w.x, 0, w.z]}>
            {/* Ground ring */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
              <ringGeometry args={[0.22, 0.28, 24]} />
              <meshBasicMaterial color={color} transparent opacity={isActive ? 0.85 : 0.45} side={THREE.DoubleSide} />
            </mesh>
            {/* Vertical altitude stem */}
            <mesh position={[0, alt / 2, 0]}>
              <cylinderGeometry args={[0.014, 0.014, alt, 8]} />
              <meshBasicMaterial color={color} transparent opacity={isActive ? 0.55 : 0.22} />
            </mesh>
            {/* Floating waypoint diamond */}
            <mesh position={[0, alt, 0]}>
              <octahedronGeometry args={[isActive ? 0.18 : 0.12]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={isActive ? 1.5 : 0.8} transparent opacity={0.85} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

export function F450Model({ explode, visible, incoming, selected, hovered, onHover, onSelect, live, wiring }: Props) {
  const glide = useGlide(explode)
  const rootRef = useRef<THREE.Group>(null)
  const shadowRef = useRef<THREE.Group>(null)
  const groups = useRef<Record<string, THREE.Group | null>>({})
  const incomingT = useRef(0)
  const lastIncoming = useRef<string | null>(null)
  const motorSpeeds = useRef<[number, number, number, number]>([0, 0, 0, 0])

  const defs = useMemo(() => Object.fromEntries(F450_PARTS.map((p) => [p.id, p])), [])
  const explodeDirs = useMemo(() => Object.fromEntries(F450_PARTS.map((p) => [p.id, p.explode])), [])

  useFrame((_, dt) => {
    if (incoming !== lastIncoming.current) {
      lastIncoming.current = incoming
      incomingT.current = 0
    }
    incomingT.current = Math.min(1, incomingT.current + dt * 2.2)

    for (const id of Object.keys(defs)) {
      const g = groups.current[id]
      if (!g) continue
      const [ex, ey, ez] = defs[id].explode
      const fly = id === incoming ? Math.pow(1 - incomingT.current, 3) * 1.4 : 0
      const k = glide.current + fly
      g.position.set(ex * k, ey * k, ez * k)
    }

    if (live && rootRef.current) {
      const s = stepF450(live.stateRef.current, live.inputRef.current, dt)
      motorSpeeds.current = s.motors
      rootRef.current.position.set(s.x, s.y, s.z)
      rootRef.current.rotation.set(s.roll, s.yaw, -s.pitch, 'YXZ')
      if (shadowRef.current) {
        shadowRef.current.visible = true
        shadowRef.current.position.set(s.x, 0.02, s.z)
        const sc = Math.max(0.45, 1 - s.y * 0.12)
        shadowRef.current.scale.set(sc, sc, sc)
      }
    } else if (rootRef.current) {
      motorSpeeds.current = [0, 0, 0, 0]
      rootRef.current.position.lerp(new THREE.Vector3(0, 0, 0), Math.min(1, dt * 8))
      rootRef.current.rotation.set(0, 0, 0)
      if (shadowRef.current) shadowRef.current.visible = false
    }
  })

  const edgeFor = (id: string) => (selected === id ? AMBER : hovered === id ? WHITE : CYAN)

  const part = (id: string, children: ReactNode) => {
    if (!visible.has(id)) return null
    return (
      <group
        key={id}
        ref={(el) => {
          groups.current[id] = el
        }}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation()
          onHover(id)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation()
          onHover(null)
          document.body.style.cursor = 'auto'
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation()
          onSelect(id)
        }}
      >
        {children}
      </group>
    )
  }

  return (
    <group>
      {/* Gazebo-style waypoint beacons & boundary arena in Fly Live */}
      {live && <MissionArena waypoints={live.waypoints} activeIdx={live.activeWpIndex} />}

      {/* Ground shadow reticle */}
      <group ref={shadowRef} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh>
          <ringGeometry args={[0.68, 0.76, 36]} />
          <meshBasicMaterial color="#3fe0ff" transparent opacity={0.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <circleGeometry args={[0.67, 36]} />
          <meshBasicMaterial color="#020810" transparent opacity={0.42} />
        </mesh>
      </group>

      <group ref={rootRef}>
        {wiring && <Cables view={wiring} explode={glide} partExplode={explodeDirs} visible={visible} />}
        {/* 1. Bottom PDB Plate */}
        {part('pdb', <Box size={[1.18, 0.07, 1.18]} pos={[0, 0.74, 0]} tone="#092d42" edge={edgeFor('pdb')} />)}

        {/* 2. 4× F450 Arms (front bright cyan-white, rear red-tinted for orientation) */}
        {part(
          'arms',
          <>
            {ARM_TIPS.map(([x, y, z], i) => {
              const isFront = x > 0
              const angle = Math.atan2(-z, x)
              const len = Math.hypot(x, z) - 0.35
              return (
                <group key={i} position={[x * 0.54, y - 0.04, z * 0.54]} rotation={[0, angle, 0]}>
                  <Box
                    size={[len, 0.11, 0.2]}
                    pos={[0, 0, 0]}
                    tone={isFront ? '#0e4763' : '#3a1420'}
                    emissive={isFront ? '#136080' : '#5e1a2d'}
                    edge={selected === 'arms' ? AMBER : hovered === 'arms' ? WHITE : isFront ? CYAN : RED_ARM}
                  />
                </group>
              )
            })}
          </>,
        )}

        {/* 3. Tall Landing Skids */}
        {part(
          'gear',
          <>
            {[-0.68, 0.68].map((z, i) => (
              <group key={i}>
                {/* Horizontal runner */}
                <Cyl r={0.045} h={1.85} pos={[0, 0.05, z]} rot={[0, 0, Math.PI / 2]} tone="#082a3d" seg={12} edge={edgeFor('gear')} />
                {/* Two angled struts */}
                <Cyl r={0.038} h={0.78} pos={[0.42, 0.4, z * 0.82]} rot={[z > 0 ? -0.25 : 0.25, 0, 0.12]} tone="#082a3d" seg={10} edge={edgeFor('gear')} />
                <Cyl r={0.038} h={0.78} pos={[-0.42, 0.4, z * 0.82]} rot={[z > 0 ? -0.25 : 0.25, 0, -0.12]} tone="#082a3d" seg={10} edge={edgeFor('gear')} />
              </group>
            ))}
          </>,
        )}

        {/* 4. 4× 2212 920KV Brushless Motors */}
        {part(
          'motors',
          <>
            {ARM_TIPS.map(([x, y, z], i) => (
              <group key={i}>
                <Cyl r={0.18} h={0.34} pos={[x, y + 0.14, z]} tone="#135070" edge={edgeFor('motors')} />
                <Cyl r={0.04} h={0.22} pos={[x, y + 0.36, z]} tone="#3fe0ff" seg={12} edge={edgeFor('motors')} />
              </group>
            ))}
          </>,
        )}

        {/* 5. 4× 30A BLHeli_S ESCs under each arm */}
        {part(
          'escs',
          <>
            {ARM_TIPS.map(([x, y, z], i) => {
              const angle = Math.atan2(-z, x)
              return <Box key={i} size={[0.52, 0.08, 0.24]} pos={[x * 0.62, y - 0.14, z * 0.62]} rot={[0, angle, 0]} tone="#0a3b4e" edge={edgeFor('escs')} />
            })}
          </>,
        )}

        {/* 6. Top Plate */}
        {part('top', <Box size={[1.1, 0.06, 1.1]} pos={[0, 1.02, 0]} tone="#0b3650" edge={edgeFor('top')} />)}

        {/* 7. Pixhawk 2.4.8 Flight Controller */}
        {part(
          'pixhawk',
          <>
            <Box size={[0.72, 0.18, 0.48]} pos={[0, 1.15, 0]} tone="#0d4868" edge={edgeFor('pixhawk')} />
            {/* Status LED dome on Pixhawk */}
            <mesh position={[0.24, 1.26, 0]}>
              <sphereGeometry args={[0.045, 12, 12]} />
              <meshStandardMaterial color="#3dffa8" emissive="#3dffa8" emissiveIntensity={1.6} />
            </mesh>
          </>,
        )}

        {/* 8. XT60 Power Module */}
        {part('power', <Box size={[0.34, 0.12, 0.22]} pos={[-0.45, 0.88, 0.24]} tone="#104f6e" edge={edgeFor('power')} />)}

        {/* 9. M8N GPS + External Compass Mast */}
        {part(
          'gps',
          <>
            <Cyl r={0.03} h={0.68} pos={[0.24, 1.38, -0.24]} tone="#114b69" seg={12} edge={edgeFor('gps')} />
            <Cyl r={0.26} h={0.09} pos={[0.24, 1.74, -0.24]} tone="#166082" seg={24} edge={edgeFor('gps')} />
          </>,
        )}

        {/* 10. SiK Telemetry Radio + Vertical Antenna */}
        {part(
          'telem',
          <>
            <Box size={[0.32, 0.1, 0.18]} pos={[-0.36, 1.12, -0.32]} tone="#0f4c69" edge={edgeFor('telem')} />
            <Cyl r={0.022} h={0.62} pos={[-0.46, 1.44, -0.32]} tone="#257da3" seg={10} edge={edgeFor('telem')} />
          </>,
        )}

        {/* 11. 3S 2200 mAh LiPo Battery under PDB */}
        {part(
          'battery',
          <>
            <Box size={[1.05, 0.28, 0.42]} pos={[0, 0.55, 0]} tone="#0c415e" edge={edgeFor('battery')} />
            <Box size={[0.14, 0.32, 0.48]} pos={[0.25, 0.55, 0]} tone="#165a7a" edge={edgeFor('battery')} />
            <Box size={[0.14, 0.32, 0.48]} pos={[-0.25, 0.55, 0]} tone="#165a7a" edge={edgeFor('battery')} />
          </>,
        )}

        {/* 12. 4× 1045 Propellers */}
        {part(
          'props',
          <>
            {ARM_TIPS.map(([x, y, z, dir], i) => (
              <Prop1045 key={i} pos={[x, y + 0.43, z]} dir={dir} spinRef={motorSpeeds} idx={i} edge={edgeFor('props')} />
            ))}
          </>,
        )}
      </group>
    </group>
  )
}
