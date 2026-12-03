import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Armory } from './components/armory/Armory'
import { BootSequence } from './components/BootSequence'
import { Workbench } from './components/bench/Workbench'
import { MissionControl } from './components/mission/MissionControl'
import { HudBar } from './components/HudBar'
import { Credits } from './components/Credits'
import { Assistant } from './components/Assistant'
import { ShortcutsModal } from './components/ShortcutsModal'
import { Hub } from './components/Hub'
import { sfx } from './lib/sfx'
import { toast, useToast } from './lib/toast'
import { useLab } from './store/useLab'
import { zoneById, type ZoneId } from './zones'

// the 3D bay pulls in Three.js, so it loads only when you open it
const ProjectBay = lazy(() => import('./components/bay/ProjectBay'))

const readHash = (): ZoneId => {
  const z = zoneById(location.hash.slice(1))
  return z && !z.layer ? z.id : 'hub'
}

export default function App() {
  const bootSeen = useLab((s) => s.bootSeen)
  const setBootSeen = useLab((s) => s.setBootSeen)
  const [booting, setBooting] = useState(!bootSeen)
  const [zone, setZone] = useState<ZoneId>(readHash)
  const [credits, setCredits] = useState(false)
  const [shortcuts, setShortcuts] = useState(false)
  const t = useToast()

  const nav = useCallback((z: ZoneId) => {
    const info = zoneById(z)
    if (info?.layer) {
      sfx.denied()
      toast(`${info.label} · ACCESS LOCKED · UNLOCKS IN LAYER ${info.layer}`)
      return
    }
    sfx.click()
    location.hash = z
  }, [])

  useEffect(() => {
    const onHash = () => setZone(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // cursor-following glow
  useEffect(() => {
    const move = (e: PointerEvent) => {
      document.documentElement.style.setProperty('--mx', `${e.clientX}px`)
      document.documentElement.style.setProperty('--my', `${e.clientY}px`)
    }
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      e.preventDefault()
      setShortcuts((s) => !s)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const doneBooting = useCallback(() => {
    setBooting(false)
    setBootSeen(true)
    sfx.humOn()
  }, [setBootSeen])

  return (
    <>
      <div className="world">
        <div className="cursor-glow" />
        <div className="scanline" />
        <main key={zone} className="zone zone-enter">
          {zone === 'armory' ? (
            <Armory />
          ) : zone === 'workbench' ? (
            <Workbench />
          ) : zone === 'bay' ? (
            <Suspense fallback={<div className="empty" style={{ paddingTop: '30vh' }}>◌ MATERIALIZING HOLOGRAM…</div>}>
              <ProjectBay />
            </Suspense>
          ) : zone === 'mission' ? (
            <MissionControl />
          ) : (
            <Hub onNav={nav} />
          )}
        </main>
        <div className="crt" />
      </div>
      <HudBar zone={zone} onNav={nav} onReplay={() => setBooting(true)} onCredits={() => setCredits(true)} onShortcuts={() => setShortcuts(true)} />
      {!booting && <Assistant />}
      {credits && <Credits onClose={() => setCredits(false)} />}
      {shortcuts && <ShortcutsModal onClose={() => setShortcuts(false)} />}
      {t.msg && (
        <div key={t.key} className="toast" role="status">
          {t.msg}
        </div>
      )}
      {booting && <BootSequence onDone={doneBooting} />}
    </>
  )
}
