import type { Part } from '../types'

/** Wireframe icon for a part. `draw` adds the line-drawing animation class. */
export function Glyph({ part, draw = false }: { part: Pick<Part, 'name' | 'category'>; draw?: boolean }) {
  const d = draw ? 'draw' : undefined
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    pathLength: 1,
    className: d,
  }
  const name = part.name.toLowerCase()
  let body: JSX.Element

  if (name.includes('ultrasonic')) {
    body = (
      <>
        <rect x="10" y="18" width="100" height="44" rx="3" {...common} />
        <circle cx="38" cy="40" r="15" {...common} />
        <circle cx="38" cy="40" r="8" {...common} />
        <circle cx="82" cy="40" r="15" {...common} />
        <circle cx="82" cy="40" r="8" {...common} />
        <path d="M50 62v10M56 62v10M64 62v10M70 62v10" {...common} stroke="var(--amber)" />
      </>
    )
  } else if (name.includes('servo')) {
    body = (
      <>
        <rect x="24" y="24" width="72" height="34" rx="3" {...common} />
        <path d="M16 34h8M96 34h8M16 46h8M96 46h8" {...common} />
        <circle cx="44" cy="41" r="10" {...common} />
        <path d="M44 41 L44 10 M36 12h16" {...common} />
      </>
    )
  } else if (name.includes('camera')) {
    body = (
      <>
        <rect x="34" y="14" width="52" height="44" rx="3" {...common} />
        <circle cx="60" cy="36" r="12" {...common} />
        <circle cx="60" cy="36" r="5" {...common} />
        <path d="M52 58 L48 76 M68 58 L72 76 M48 76 H72" {...common} />
      </>
    )
  } else {
    switch (part.category) {
      case 'output':
        body = (
          <>
            <path d="M46 52 V30 a14 14 0 0 1 28 0 V52 Z" {...common} />
            <path d="M42 52 H78 M52 52 V72 M68 52 V66" {...common} />
            <path d="M30 22 l-8 -6 M90 22 l8 -6 M28 36 h-10 M92 36 h10" {...common} stroke="var(--amber)" />
          </>
        )
        break
      case 'input':
        body = (
          <>
            <rect x="26" y="20" width="68" height="40" rx="4" {...common} />
            <circle cx="60" cy="40" r="12" {...common} />
            <circle cx="60" cy="40" r="6" {...common} />
            <path d="M46 60 v14 M60 60 v14 M74 60 v14" {...common} stroke="var(--amber)" />
          </>
        )
        break
      case 'motion':
        body = (
          <>
            <circle cx="60" cy="40" r="22" {...common} />
            <circle cx="60" cy="40" r="7" {...common} />
            <path d="M60 18 v-6 M60 62 v6 M38 40 h-6 M82 40 h6 M44 24 l-4 -4 M76 56 l4 4 M76 24 l4 -4 M44 56 l-4 4" {...common} />
          </>
        )
        break
      case 'board':
        body = (
          <>
            <rect x="14" y="14" width="92" height="52" rx="3" {...common} />
            <rect x="44" y="28" width="26" height="24" {...common} />
            <path d="M20 20 h80 M20 60 h20 M78 60 h22 M44 40 h-18 M70 40 h22 M57 28 v-8" {...common} />
          </>
        )
        break
      case 'mech':
        body = (
          <>
            <path d="M20 58 L40 22 H80 L100 58 Z" {...common} />
            <circle cx="36" cy="64" r="9" {...common} />
            <circle cx="84" cy="64" r="9" {...common} />
            <path d="M48 36 h24" {...common} />
          </>
        )
        break
      default:
        // sensor
        body = (
          <>
            <rect x="20" y="16" width="80" height="44" rx="3" {...common} />
            <circle cx="60" cy="38" r="11" {...common} />
            <path d="M38 22 a26 26 0 0 0 0 32 M82 22 a26 26 0 0 1 0 32" {...common} />
            <path d="M48 60 v14 M60 60 v14 M72 60 v14" {...common} stroke="var(--amber)" />
          </>
        )
    }
  }

  return (
    <svg viewBox="0 0 120 80" aria-hidden="true">
      {body}
    </svg>
  )
}
