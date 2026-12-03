import { useEffect } from 'react'

interface Shortcut {
  keys: string[]
  action: string
}

const GROUPS: { title: string; items: Shortcut[] }[] = [
  {
    title: 'Global',
    items: [
      { keys: ['?'], action: 'Toggle this keyboard shortcuts sheet' },
      { keys: ['Space'], action: 'Skip boot intro sequence' },
      { keys: ['Esc'], action: 'Close active modal or dialog' },
      { keys: ['V'], action: 'Talk to HOLO, the voice assistant' },
    ],
  },
  {
    title: 'Workbench',
    items: [
      { keys: ['Del'], action: 'Delete selected wire or placed component' },
      { keys: ['Tab'], action: 'Insert 2 spaces inside the Arduino code editor' },
    ],
  },
  {
    title: 'Project Bay',
    items: [
      { keys: ['F'], action: 'Full-screen hologram on / off' },
      { keys: ['Esc'], action: 'Leave full screen' },
    ],
  },
  {
    title: 'Project Bay · PiCar-B Go Live',
    items: [
      { keys: ['W', 'S'], action: 'Drive forward / reverse' },
      { keys: ['A', 'D'], action: 'Steer front wheels left / right' },
      { keys: ['↑', '↓', '←', '→'], action: 'Alternative drive & steering controls' },
    ],
  },
  {
    title: 'Project Bay · Drones Fly Live',
    items: [
      { keys: ['Space'], action: 'Arm / disarm motors' },
      { keys: ['W', 'S'], action: 'Climb / descend (or collective throttle)' },
      { keys: ['A', 'D'], action: 'Yaw counter-clockwise / clockwise' },
      { keys: ['↑', '↓', '←', '→'], action: 'Pitch forward/back & roll left/right' },
    ],
  },
]

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel corners modal shortcuts-modal" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <span className="cnr" />
        <h2 id="shortcuts-title">KEYBOARD SHORTCUTS</h2>
        <div className="shortcuts-grid">
          {GROUPS.map((g) => (
            <div key={g.title} className="shortcut-group">
              <div className="label">{g.title}</div>
              {g.items.map((item) => (
                <div key={item.action} className="shortcut-row">
                  <span className="shortcut-keys">
                    {item.keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </span>
                  <span>{item.action}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn solid" onClick={onClose}>
            CLOSE
          </button>
        </div>
      </div>
    </div>
  )
}
