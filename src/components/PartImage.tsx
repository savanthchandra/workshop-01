import { useState } from 'react'
import type { Part } from '../types'
import { Glyph } from './Glyph'

// Every image in src/assets/parts/ is bundled automatically.
// The file name must start with the part id: "k25.png", "k25-ultrasonic.webp", "r01 motor hat.jpg" all work.
const files = import.meta.glob('../assets/parts/*.{png,jpg,jpeg,webp,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const byId = new Map<string, string>()
for (const [path, url] of Object.entries(files)) {
  const base = path.split('/').pop()!.toLowerCase()
  const id = base.match(/^([a-z]\d+)/)?.[1]
  if (id && !byId.has(id)) byId.set(id, url)
}

export const imageFor = (p: Pick<Part, 'id' | 'image'>) => p.image || byId.get(p.id.toLowerCase())
export const bundledImageCount = byId.size

/** Part picture with the hologram treatment, falling back to the wireframe glyph. */
export function PartImage({ part, large = false }: { part: Part; large?: boolean }) {
  const src = imageFor(part)
  const [broken, setBroken] = useState(false)

  if (!src || broken) return <Glyph part={part} draw={large} />

  return (
    <div className={`holo ${large ? 'holo-lg' : ''}`}>
      <img src={src} alt={part.name} loading="lazy" draggable={false} onError={() => setBroken(true)} />
      <span className="holo-tint" />
      <span className="holo-lines" />
    </div>
  )
}
