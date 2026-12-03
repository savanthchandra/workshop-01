import { Edges } from '@react-three/drei'
import { useGlide } from './useGlide'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { DRONE_PARTS } from '../../bay/drone'
import { Cables, type WiringView } from './Cables'
import { stepDrone, type DroneInput, type DroneState, type PidConfig } from '../../bay/dronePhysics'

export interface DroneLiveBridge {
  stateRef: React.MutableRefObject<DroneState>
  inputRef: React.MutableRefObject<DroneInput>
  pidRef: React.MutableRefObject<PidConfig>
}

interface Props {
  explode: number
  visible: Set<string>
  incoming: string | null
  selected: string | null
  hovered: string | null
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
  live: DroneLiveBridge | null
  wiring?: WiringView
}

const CYAN = new THREE.Color('#3fe0ff')
const AMBER = new THREE.Color('#ffb547')
const WHITE = new THREE.Color('#e6f8ff')

// Motor positions: [M1 FL (+x, -z), M2 FR (+x, +z), M3 RL (-x, -z), M4 RR (-x, +z)]
const MOTOR_POS: [number, number, number, number][] = [
  [0.95, 0.45, -0.95, 1], // M1 FL (CW)
  [0.95, 0.45, 0.95, -1], // M2 FR (CCW)
  [-0.95, 0.45, -0.95, -1], // M3 RL (CCW)
  [-0.95, 0.45, 0.95, 1], // M4 RR (CW)
]

function Holo({ tone = '#0b3550', opacity = 0.52, emissive = '#0d5577' }: { tone?: string; opacity?: number; emissive?: string }) {
  return <meshStandardMaterial color={tone} emissive={emissive} emissiveIntensity={0.55} transparent opacity={opacity} metalness={0.3} roughness={0.35} depthWrite={false} />
}

function Box({
  size,
  pos,
  rot,
  tone,
  edge,
}: {
  size: [number, number, number]
  pos: [number, number, number]
  rot?: [number, number, number]
  tone?: string
  edge: THREE.Color
}) {
  return (
    <mesh position={pos} rotation={rot}>
      <boxGeometry args={size} />
      <Holo tone={tone} />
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

function Rotor({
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
  const angles = useRef(0)

  useFrame((_, dt) => {
    const m = spinRef.current[idx]
    // idle gentle spin in inspect mode when m === 0? keep stationary when disarmed, fast when armed
    angles.current += dir * m * dt * 46
    if (bladesRef.current) bladesRef.current.rotation.y = angles.current
    if (discMatRef.current) discMatRef.current.opacity = m > 0.08 ? Math.min(0.32, m * 0.35) : 0
  })

  return (
    <group position={pos}>
      {/* rotor blur disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.12, 0.56, 32]} />
        <meshBasicMaterial ref={discMatRef} color={dir > 0 ? '#3fe0ff' : '#3dffa8'} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <group ref={bladesRef}>
        <mesh>
          <cylinderGeometry args={[0.075, 0.085, 0.07, 16]} />
          <Holo tone="#124e6e" opacity={0.75} />
          <Edges color={edge} />
        </mesh>
        <mesh position={[0.27, 0.005, 0]} rotation={[0.16 * dir, 0, 0]}>
          <boxGeometry args={[0.52, 0.015, 0.095]} />
          <Holo tone={dir > 0 ? '#0e4c6b' : '#0b4f4a'} opacity={0.65} />
          <Edges color={edge} />
        </mesh>
        <mesh position={[-0.27, 0.005, 0]} rotation={[-0.16 * dir, 0, 0]}>
          <boxGeometry args={[0.52, 0.015, 0.095]} />
          <Holo tone={dir > 0 ? '#0e4c6b' : '#0b4f4a'} opacity={0.65} />
          <Edges color={edge} />
        </mesh>
      </group>
    </group>
  )
}

export function DroneModel({ explode, visible, incoming, selected, hovered, onHover, onSelect, live, wiring }: Props) {
  const glide = useGlide(explode)
  const rootRef = useRef<THREE.Group>(null)
  const shadowRef = useRef<THREE.Group>(null)
  const groups = useRef<Record<string, THREE.Group | null>>({})
  const incomingT = useRef(0)
  const lastIncoming = useRef<string | null>(null)
  const motorSpeeds = useRef<[number, number, number, number]>([0, 0, 0, 0])

  const defs = useMemo(() => Object.fromEntries(DRONE_PARTS.map((p) => [p.id, p])), [])
  const explodeDirs = useMemo(() => Object.fromEntries(DRONE_PARTS.map((p) => [p.id, p.explode])), [])

  useFrame((_, dt) => {
    // 1. Fly-in animation for assemble mode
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

    // 2. Flight physics in Fly Live mode
    if (live && rootRef.current) {
      const s = stepDrone(live.stateRef.current, live.inputRef.current, live.pidRef.current, dt)
      motorSpeeds.current = s.motors
      // Map physics state to Three.js world space
      rootRef.current.position.set(s.x, s.y, s.z)
      // Three.js Euler: yaw around Y, pitch (+nose down = -Z rotation in +X forward frame), roll (+right down = +X rotation)
      rootRef.current.rotation.set(s.roll, s.yaw, -s.pitch, 'YXZ')
      if (shadowRef.current) {
        shadowRef.current.visible = true
        shadowRef.current.position.set(s.x, 0.02, s.z)
        const scale = Math.max(0.45, 1 - s.y * 0.14)
        shadowRef.current.scale.set(scale, scale, scale)
      }
    } else if (rootRef.current) {
      motorSpeeds.current = [0, 0, 0, 0]
      rootRef.current.position.lerp(new THREE.Vector3(0, 0.25, 0), Math.min(1, dt * 8))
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
      {/* Projected landing reticle on floor during Fly Live */}
      <group ref={shadowRef} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh>
          <ringGeometry args={[0.45, 0.52, 32]} />
          <meshBasicMaterial color="#3fe0ff" transparent opacity={0.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <circleGeometry args={[0.44, 32]} />
          <meshBasicMaterial color="#020810" transparent opacity={0.45} />
        </mesh>
      </group>

      <group ref={rootRef} position={[0, 0.25, 0]}>
        {wiring && <Cables view={wiring} explode={glide} partExplode={explodeDirs} visible={visible} />}
        {/* 1. X-Frame micro chassis */}
        {part(
          'frame',
          <>
            {/* Diagonal X arms */}
            <Box size={[2.7, 0.08, 0.18]} pos={[0, 0.45, 0]} rot={[0, Math.PI / 4, 0]} tone="#07273b" edge={edgeFor('frame')} />
            <Box size={[2.7, 0.08, 0.18]} pos={[0, 0.45, 0]} rot={[0, -Math.PI / 4, 0]} tone="#07273b" edge={edgeFor('frame')} />
            {/* Central octagonal/square deck */}
            <Box size={[0.92, 0.09, 0.92]} pos={[0, 0.45, 0]} tone="#0a334c" edge={edgeFor('frame')} />
            {/* 4 motor pod collars + landing feet */}
            {MOTOR_POS.map(([x, y, z], i) => (
              <group key={i}>
                <Cyl r={0.17} h={0.22} pos={[x, y, z]} tone="#082e45" edge={edgeFor('frame')} />
                <Cyl r={0.05} h={0.34} pos={[x * 0.92, y - 0.26, z * 0.92]} tone="#062030" seg={10} edge={edgeFor('frame')} />
              </group>
            ))}
          </>,
        )}

        {/* 2. 4× 8520 coreless brushed motors */}
        {part(
          'motors',
          <>
            {MOTOR_POS.map(([x, y, z], i) => (
              <group key={i}>
                <Cyl r={0.125} h={0.44} pos={[x, y + 0.02, z]} tone="#124a68" edge={edgeFor('motors')} />
                {/* Motor shaft */}
                <Cyl r={0.025} h={0.18} pos={[x, y + 0.3, z]} tone="#3fe0ff" seg={10} edge={edgeFor('motors')} />
              </group>
            ))}
          </>,
        )}

        {/* 3. MOSFET motor driver board */}
        {part(
          'mosfets',
          <>
            <Box size={[0.78, 0.05, 0.78]} pos={[0, 0.54, 0]} tone="#08384a" edge={edgeFor('mosfets')} />
            {[
              [0.24, 0.58, -0.24],
              [0.24, 0.58, 0.24],
              [-0.24, 0.58, -0.24],
              [-0.24, 0.58, 0.24],
            ].map(([x, y, z], i) => (
              <Box key={i} size={[0.12, 0.04, 0.09]} pos={[x, y, z]} tone="#12556e" edge={edgeFor('mosfets')} />
            ))}
          </>,
        )}

        {/* 4. ESP32-WROOM-32 flight controller */}
        {part(
          'esp32',
          <>
            {/* PCB */}
            <Box size={[0.88, 0.06, 0.54]} pos={[0, 0.68, 0]} tone="#093c58" edge={edgeFor('esp32')} />
            {/* Metallic RF shield can */}
            <Box size={[0.42, 0.07, 0.38]} pos={[-0.08, 0.74, 0]} tone="#175f80" edge={edgeFor('esp32')} />
            {/* Rear PCB antenna stub */}
            <Box size={[0.14, 0.03, 0.34]} pos={[-0.38, 0.72, 0]} tone="#0d4866" edge={edgeFor('esp32')} />
            {/* Front USB-C / micro-USB port */}
            <Box size={[0.14, 0.06, 0.16]} pos={[0.4, 0.72, 0]} tone="#1a6c8e" edge={edgeFor('esp32')} />
          </>,
        )}

        {/* 5. MPU6050 6-axis IMU */}
        {part(
          'imu',
          <>
            <Box size={[0.26, 0.04, 0.22]} pos={[0.18, 0.81, 0.14]} tone="#0e4f73" edge={edgeFor('imu')} />
            <Box size={[0.08, 0.03, 0.08]} pos={[0.18, 0.84, 0.14]} tone="#2580a6" edge={edgeFor('imu')} />
          </>,
        )}

        {/* 6. BMP280 barometer */}
        {part(
          'baro',
          <>
            <Box size={[0.2, 0.04, 0.18]} pos={[-0.18, 0.81, -0.14]} tone="#0e4f73" edge={edgeFor('baro')} />
            <Box size={[0.07, 0.03, 0.07]} pos={[-0.18, 0.84, -0.14]} tone="#3094b8" edge={edgeFor('baro')} />
          </>,
        )}

        {/* 7. Micro FPV camera (front nose +X) */}
        {part(
          'camera',
          <>
            <Box size={[0.18, 0.2, 0.24]} pos={[0.56, 0.56, 0]} rot={[0, 0, 0.18]} tone="#0b3a54" edge={edgeFor('camera')} />
            <Cyl r={0.075} h={0.14} pos={[0.68, 0.58, 0]} rot={[0, 0, Math.PI / 2 + 0.18]} tone="#156285" seg={18} edge={edgeFor('camera')} />
          </>,
        )}

        {/* 8. Orientation Navigation LEDs (front green, rear red) */}
        {part(
          'leds',
          <>
            {[-0.22, 0.22].map((z, i) => (
              <mesh key={`f${i}`} position={[0.48, 0.45, z]}>
                <sphereGeometry args={[0.055, 12, 12]} />
                <meshStandardMaterial color="#3dffa8" emissive="#3dffa8" emissiveIntensity={1.6} />
              </mesh>
            ))}
            {[-0.22, 0.22].map((z, i) => (
              <mesh key={`r${i}`} position={[-0.48, 0.45, z]}>
                <sphereGeometry args={[0.055, 12, 12]} />
                <meshStandardMaterial color="#ff5470" emissive="#ff5470" emissiveIntensity={1.6} />
              </mesh>
            ))}
          </>,
        )}

        {/* 9. 3.7V 600 mAh 1S LiPo battery underneath */}
        {part(
          'battery',
          <>
            <Box size={[0.88, 0.18, 0.42]} pos={[0, 0.26, 0]} tone="#0a3952" edge={edgeFor('battery')} />
            {/* Strap */}
            <Box size={[0.16, 0.22, 0.48]} pos={[0, 0.28, 0]} tone="#114d6e" edge={edgeFor('battery')} />
          </>,
        )}

        {/* 10. 4× 55 mm propellers */}
        {part(
          'props',
          <>
            {MOTOR_POS.map(([x, y, z, dir], i) => (
              <Rotor key={i} pos={[x, y + 0.36, z]} dir={dir} spinRef={motorSpeeds} idx={i} edge={edgeFor('props')} />
            ))}
          </>,
        )}
      </group>
    </group>
  )
}
