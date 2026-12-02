import { OrbitControls, Sparkles, useGLTF } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Component, Suspense, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react'
import * as THREE from 'three'
import type { Project } from '../../bench/types'
import type { Part } from '../../types'
import { BenchModel } from './BenchModel'
import type { Look } from './DetailPart'
import { DroneModel, type DroneLiveBridge } from './DroneModel'
import { F450Model, type F450LiveBridge } from './F450Model'
import type { HandCam } from './HandControl'
import { useGlide } from './useGlide'
import { RoverModel, type LiveControls } from './RoverModel'

// BASE_URL is '/' locally and '/workshop-01/' on GitHub Pages
const MODEL_URL = `${import.meta.env.BASE_URL}models/picar-b.glb`

interface Props {
  explode: number
  visible: Set<string>
  incoming: string | null
  selected: string | null
  hovered: string | null
  onHover: (id: string | null) => void
  onSelect: (id: string | null) => void
  live: LiveControls | null
  autoRotate: boolean
  detailed: boolean
  look: Look
  /** a Workbench project to show instead of the rover */
  bench?: { project: Project; partsById: Map<string, Part>; visible: Set<string> | null; wired: Set<string> | null }
  /** ESP32 Mini Drone 3D model + browser flight physics */
  drone?: { visible: Set<string>; incoming: string | null; live: DroneLiveBridge | null }
  /** Full-size F450 Autonomous GPS Drone + Gazebo waypoint arena */
  f450?: { visible: Set<string>; incoming: string | null; live: F450LiveBridge | null }
  /** rotate / zoom moves from hand control */
  handCam?: MutableRefObject<HandCam>
}

/** Falls back to the simple model if the Blender file can't load. */
class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** Rover built from the Blender export: picks out the `part_<id>` nodes. */
function DetailedRover(p: Props) {
  const gltf = useGLTF(MODEL_URL)
  const detail = useMemo(() => {
    const out: Record<string, THREE.Object3D> = {}
    gltf.scene.traverse((o) => {
      if (o.name.startsWith('part_')) out[o.name.slice(5)] = o
    })
    return out
  }, [gltf])
  return <RoverModel {...p} detail={detail} />
}

/** Glowing turntable. In go-live mode the floor grid scrolls under the rover to show motion. */
function Platform({ live }: { live: LiveControls | null }) {
  const rings = useRef<THREE.Group>(null)
  const grid = useRef<THREE.Group>(null)
  const travel = useRef(0)
  useFrame((_, dt) => {
    if (rings.current) rings.current.rotation.y += dt * 0.15
    travel.current += (live?.speed ?? 0) * dt * 2.2
    if (grid.current) grid.current.position.x = -(((travel.current % 0.5) + 0.5) % 0.5)
  })
  return (
    <group>
      <group ref={grid} position={[0, 0.001, 0]}>
        <gridHelper args={[12, 24, '#0e4a66', '#0a2c40']} />
      </group>
      <group ref={rings}>
        {[1.9, 2.2, 2.6].map((r, i) => (
          <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01 + i * 0.002, 0]}>
            <ringGeometry args={[r, r + (i === 1 ? 0.06 : 0.015), 96, 1, 0, i === 1 ? Math.PI * 1.6 : Math.PI * 2]} />
            <meshBasicMaterial color="#3fe0ff" transparent opacity={i === 1 ? 0.55 : 0.3} side={THREE.DoubleSide} />
          </mesh>
        ))}
        {Array.from({ length: 36 }, (_, i) => (
          <mesh key={i} rotation={[-Math.PI / 2, 0, (i / 36) * Math.PI * 2]} position={[0, 0.012, 0]}>
            <planeGeometry args={[0.02, i % 3 === 0 ? 0.3 : 0.15]} />
            <meshBasicMaterial color="#3fe0ff" transparent opacity={0.5} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <circleGeometry args={[1.85, 64]} />
        <meshBasicMaterial color="#0a2a3d" transparent opacity={0.45} />
      </mesh>
    </group>
  )
}

const MIN_DIST = 2.5
const MAX_DIST = 17
const MAX_POLAR = Math.PI / 2.05
const TOP_PHI = 0.12 // nearly straight down

/**
 * Hand control → orbit camera. The view on screen when hand control starts is the starting position;
 * the hand's twist sets the angle from there (absolute, so fingers up always returns to the start).
 */
function HandCamera({ cam }: { cam: MutableRefObject<HandCam> }) {
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null
  const camera = useThree((s) => s.camera)
  const sph = useMemo(() => new THREE.Spherical(), [])
  const off = useMemo(() => new THREE.Vector3(), [])
  const base = useRef<number | null>(null)
  const basePhi = useRef(0)
  // the angle we've turned so far, kept unwrapped so passing 180° never flips the long way round
  const applied = useRef(0)
  const appliedTilt = useRef(0)
  useFrame(() => {
    const c = cam.current
    if (!controls) return
    if (!c.active) {
      base.current = null
      return
    }
    off.copy(camera.position).sub(controls.target)
    sph.setFromVector3(off)
    if (c.resetBase || base.current === null) {
      base.current = sph.theta
      basePhi.current = sph.phi
      applied.current = 0
      appliedTilt.current = 0
      c.resetBase = false
    }
    // glide towards the angle your hand sets
    const d = c.yaw - applied.current
    const dt = c.pitch - appliedTilt.current
    const zl = c.zoomLog * 0.35
    c.zoomLog -= zl
    if (Math.abs(d) < 1e-4 && Math.abs(dt) < 1e-4 && Math.abs(zl) < 1e-5) return
    applied.current += d * 0.25
    appliedTilt.current += dt * 0.25
    sph.theta = base.current - applied.current
    // up/down: hand higher = towards the top view, lower = towards floor level; each way uses all the room it has
    const t = appliedTilt.current
    const room = t < 0 ? basePhi.current - TOP_PHI : MAX_POLAR - basePhi.current
    sph.phi = Math.min(MAX_POLAR, Math.max(TOP_PHI, basePhi.current + t * room))
    sph.radius = Math.min(MAX_DIST, Math.max(MIN_DIST, sph.radius * Math.exp(zl)))
    off.setFromSpherical(sph)
    camera.position.copy(controls.target).add(off)
    camera.lookAt(controls.target)
    controls.update()
  })
  return null
}

/**
 * Keeps exploded parts on screen: as the model comes apart the camera backs off and aims a little
 * higher, and returns as it assembles. Works on top of your own zoom/orbit (it only adds the change).
 */
function ExplodeFrame({ explode, extra, lift }: { explode: number; extra: number; lift: number }) {
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const e = useGlide(explode, 10)
  const last = useRef({ r: 0, y: 0 })
  const off = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    if (!controls) return
    const r = e.current * extra
    const y = e.current * lift
    const dr = r - last.current.r
    const dy = y - last.current.y
    if (Math.abs(dr) < 1e-5 && Math.abs(dy) < 1e-5) return
    last.current = { r, y }
    controls.target.y += dy
    camera.position.y += dy
    off.copy(camera.position).sub(controls.target)
    off.setLength(Math.min(MAX_DIST, Math.max(MIN_DIST, off.length() + dr)))
    camera.position.copy(controls.target).add(off)
    // push the distance haze back with the camera so far parts don't fade out
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near += dr
      scene.fog.far += dr
    }
    controls.update()
  })
  return null
}

// how far to back off / lift when fully exploded, per model (tuned so every part stays in view)
const FRAME = { rover: { extra: 3.5, lift: 0.85 }, drone: { extra: 2.2, lift: 0.5 }, f450: { extra: 3.2, lift: 0.7 }, bench: { extra: 1.6, lift: 0.4 } }

export function BayScene(p: Props) {
  const frame = p.bench ? FRAME.bench : p.drone ? FRAME.drone : p.f450 ? FRAME.f450 : FRAME.rover
  return (
    <Canvas
      // circuits are flat and wide, so look down at them a bit more than at the rover; F450 gets a wider Gazebo camera
      camera={{ position: p.bench ? [0.4, 4.6, 5.4] : p.f450 ? [7.6, 5.2, 7.6] : [6, 3.8, 6], fov: 40 }}
      dpr={[1, 2]}
      // opaque background: additive hologram pictures (black = invisible) need something solid to add onto
      gl={{ antialias: true, alpha: false }}
      onPointerMissed={() => p.onSelect(null)}
    >
      <color attach="background" args={['#030d17']} />
      <fog attach="fog" args={['#030d17', 7, 16]} />
      <ambientLight intensity={0.6} />
      {/* soft fill so true colours read well in REAL mode */}
      <hemisphereLight args={['#dff6ff', '#1a2630', p.detailed && p.look === 'real' ? 1.6 : 0]} />
      <directionalLight position={[4, 6, 3]} intensity={1.2} color="#bfefff" />
      <pointLight position={[-3, 2, -2]} intensity={6} color="#3fe0ff" distance={10} />
      <Platform live={p.live} />
      <group position={[0, 0.02, 0]}>
        {p.bench ? (
          <BenchModel
            project={p.bench.project}
            partsById={p.bench.partsById}
            explode={p.explode}
            visible={p.bench.visible}
            wired={p.bench.wired}
            selected={p.selected}
            hovered={p.hovered}
            onHover={p.onHover}
            onSelect={(id) => p.onSelect(id)}
          />
        ) : p.drone ? (
          <DroneModel
            explode={p.explode}
            visible={p.drone.visible}
            incoming={p.drone.incoming}
            selected={p.selected}
            hovered={p.hovered}
            onHover={p.onHover}
            onSelect={(id) => p.onSelect(id)}
            live={p.drone.live}
          />
        ) : p.f450 ? (
          <F450Model
            explode={p.explode}
            visible={p.f450.visible}
            incoming={p.f450.incoming}
            selected={p.selected}
            hovered={p.hovered}
            onHover={p.onHover}
            onSelect={(id) => p.onSelect(id)}
            live={p.f450.live}
          />
        ) : p.detailed ? (
          <ModelBoundary fallback={<RoverModel {...p} />}>
            <Suspense fallback={<RoverModel {...p} />}>
              <DetailedRover {...p} />
            </Suspense>
          </ModelBoundary>
        ) : (
          <RoverModel {...p} />
        )}
      </group>
      <Sparkles count={60} scale={[6, 3, 6]} position={[0, 1.5, 0]} size={2} speed={0.3} color="#3fe0ff" opacity={0.5} />
      <OrbitControls
        makeDefault
        target={p.bench ? [0, 0.2, 0.3] : [0, 0.75, 0]}
        enableDamping
        autoRotate={p.autoRotate}
        autoRotateSpeed={0.8}
        minDistance={MIN_DIST}
        maxDistance={MAX_DIST}
        maxPolarAngle={MAX_POLAR}
        enablePan={false}
      />
      <ExplodeFrame explode={p.explode} extra={frame.extra} lift={frame.lift} />
      {p.handCam && <HandCamera cam={p.handCam} />}
    </Canvas>
  )
}
