import { OrbitControls, Sparkles } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { RoverModel, type LiveControls } from './RoverModel'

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

export function BayScene(p: Props) {
  return (
    <Canvas
      camera={{ position: [6, 3.8, 6], fov: 40 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
      onPointerMissed={() => p.onSelect(null)}
    >
      <fog attach="fog" args={['#02060c', 7, 16]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[4, 6, 3]} intensity={1.2} color="#bfefff" />
      <pointLight position={[-3, 2, -2]} intensity={6} color="#3fe0ff" distance={10} />
      <Platform live={p.live} />
      <group position={[0, 0.02, 0]}>
        <RoverModel {...p} onSelect={(id) => p.onSelect(id)} />
      </group>
      <Sparkles count={60} scale={[6, 3, 6]} position={[0, 1.5, 0]} size={2} speed={0.3} color="#3fe0ff" opacity={0.5} />
      <OrbitControls
        makeDefault
        target={[0, 0.75, 0]}
        enableDamping
        autoRotate={p.autoRotate}
        autoRotateSpeed={0.8}
        minDistance={2.5}
        maxDistance={13}
        maxPolarAngle={Math.PI / 2.05}
        enablePan={false}
      />
    </Canvas>
  )
}
