import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

export type Look = 'holo' | 'real'

/** Hologram skin for a Blender part: tinted translucent body + glowing edges. */
function holoMaterial(src: THREE.Material) {
  const base = (src as THREE.MeshStandardMaterial).color?.clone() ?? new THREE.Color('#0b3550')
  const tone = base.lerp(new THREE.Color('#0b3550'), 0.65)
  return new THREE.MeshStandardMaterial({
    color: tone,
    emissive: new THREE.Color('#0d5577'),
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.55,
    metalness: 0.3,
    roughness: 0.35,
    depthWrite: false,
  })
}

/**
 * Renders one part exported from Blender (`part_<id>` in picar-b.glb).
 * `offset` moves world-modelled parts into the local frame of a moving group (the camera head).
 */
export function DetailPart({ source, look, edge, offset = [0, 0, 0] }: { source: THREE.Object3D; look: Look; edge: THREE.Color; offset?: [number, number, number] }) {
  const { root, edgeMat } = useMemo(() => {
    const root = source.clone(true)
    const edgeMat = new THREE.LineBasicMaterial({ color: '#3fe0ff', transparent: true, opacity: 0.9 })
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if (look === 'holo') {
        m.material = holoMaterial(m.material as THREE.Material)
        const lines = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), edgeMat)
        lines.raycast = () => {} // keep clicks on the solid mesh
        m.add(lines)
      } else {
        m.material = (m.material as THREE.Material).clone()
      }
    })
    return { root, edgeMat }
  }, [source, look])

  // recolour edges on hover / select without rebuilding geometry
  useEffect(() => {
    edgeMat.color.copy(edge)
    if (look === 'real') {
      const glow = edge.getHex() === 0x3fe0ff ? 0 : 0.35
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) {
          const mat = m.material as THREE.MeshStandardMaterial
          mat.emissive?.copy(edge)
          if (mat.emissive) mat.emissiveIntensity = glow
        }
      })
    }
  }, [edge, edgeMat, root, look])

  useEffect(
    () => () => {
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) (m.material as THREE.Material).dispose()
        if ((o as THREE.LineSegments).isLineSegments) (o as THREE.LineSegments).geometry.dispose()
      })
      edgeMat.dispose()
    },
    [root, edgeMat],
  )

  return <primitive object={root} position={offset} />
}
