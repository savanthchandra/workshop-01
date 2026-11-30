import { useMemo, useRef, useState } from 'react'
import { STAGES, type Project, type Stage } from '../../bench/types'
import { sfx } from '../../lib/sfx'
import { toast } from '../../lib/toast'
import { useBench } from '../../store/useBench'
import { stats, useLab } from '../../store/useLab'
import { PartImage } from '../PartImage'

/** Photo paths are saved as /photos/…; prefix the site base so they also work under /workshop-01/. */
const photoSrc = (u: string) => (u.startsWith('/') ? import.meta.env.BASE_URL + u.slice(1) : u)

const STAGE_COLOR: Record<Stage, string> = { idea: 'var(--amber)', simulated: 'var(--cyan)', built: 'var(--green)' }

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

/** Consecutive days (ending today or yesterday) with at least one log entry. */
function buildStreak(projects: Project[]) {
  const days = new Set(projects.flatMap((p) => (p.log ?? []).map((l) => dayKey(new Date(l.date)))))
  const d = new Date()
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(dayKey(d))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** Shrink a photo to max 1600px JPEG before saving it into the project folder. */
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

async function savePhoto(project: string, file: File): Promise<string> {
  const r = await fetch('/api/photos/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project, dataUrl: await shrink(file) }),
  })
  const j = await r.json().catch(() => ({ ok: false }))
  if (!j.ok) throw new Error(j.error || 'save failed')
  return j.url as string
}

function Gauge({ pct }: { pct: number }) {
  const r = 34
  const c = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 90 90" className="gauge-ring">
      <circle cx="45" cy="45" r={r} className="track" />
      <circle cx="45" cy="45" r={r} className="fill" strokeDasharray={`${(pct / 100) * c} ${c}`} />
      <text x="45" y="50" textAnchor="middle">{pct}%</text>
    </svg>
  )
}

export function MissionControl() {
  const projects = useBench((s) => s.projects)
  const { setStage, setActive, addLog, removeLog } = useBench.getState()
  const parts = useLab((s) => s.parts)
  const partsById = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts])
  const [openId, setOpenId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<Stage | null>(null)
  const [text, setText] = useState('')
  const [files, setFiles] = useState<{ file: File; preview: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [armDel, setArmDel] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const st = stats(parts)
  const tested = st.total ? Math.round(((st.working + st.dead) / st.total) * 100) : 0
  const streak = buildStreak(projects)
  const allLogs = projects.flatMap((p) => (p.log ?? []).map((l) => ({ ...l, project: p })))
  const latest = allLogs.sort((a, b) => b.date.localeCompare(a.date))[0]
  const photoCount = allLogs.reduce((n, l) => n + l.photos.length, 0)
  const open = projects.find((p) => p.id === openId)

  const move = (id: string, stage: Stage) => {
    setStage(id, stage)
    sfx.confirm()
    toast(`${projects.find((p) => p.id === id)?.name.toUpperCase()} → ${stage.toUpperCase()}`)
  }

  const post = async () => {
    if (!open || (!text.trim() && !files.length)) return
    setBusy(true)
    try {
      const urls: string[] = []
      for (const f of files) urls.push(await savePhoto(open.id, f.file))
      addLog(open.id, text.trim(), urls)
      files.forEach((f) => URL.revokeObjectURL(f.preview))
      setFiles([])
      setText('')
      sfx.confirm()
      toast(urls.length ? `LOGGED WITH ${urls.length} PHOTO${urls.length > 1 ? 'S' : ''}` : 'LOG ENTRY ADDED')
    } catch {
      sfx.denied()
      toast('PHOTOS NEED THE LOCAL DEV SERVER (npm run dev)')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="grid-bg" />
      <div className="mission">
        <div className="wall-head" style={{ marginBottom: 0 }}>
          <h1>
            MISSION CTRL <span className="dim" style={{ fontSize: 14 }}>/ PROJECT BOARD</span>
          </h1>
        </div>
        <div className="screens">
          <div className="panel screen">
            <div className="label">Projects</div>
            <div className="screen-big">{projects.length}</div>
            <div className="stage-bars">
              {STAGES.map((s) => {
                const n = projects.filter((p) => p.stage === s.id).length
                return (
                  <div key={s.id} className="stage-bar">
                    <span>{s.label}</span>
                    <div>
                      <i style={{ width: `${projects.length ? (n / projects.length) * 100 : 0}%`, background: STAGE_COLOR[s.id] }} />
                    </div>
                    <b>{n}</b>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="panel screen center">
            <div className="label">Parts tested</div>
            <Gauge pct={tested} />
            <div className="mono dim" style={{ fontSize: 11 }}>
              <span className="green">{st.working} working</span> · <span className="red">{st.dead} dead</span> · {st.untested} to go
            </div>
          </div>
          <div className="panel screen center">
            <div className="label">Build streak</div>
            <div className="screen-big" style={{ color: streak ? 'var(--green)' : 'var(--dim)' }}>
              {streak}
              <small> day{streak === 1 ? '' : 's'}</small>
            </div>
            <div className="mono dim" style={{ fontSize: 11 }}>{photoCount} photos logged</div>
          </div>
          <div className="panel screen latest">
            <div className="label">Latest log</div>
            {latest ? (
              <button className="latest-entry" onClick={() => setOpenId(latest.project.id)}>
                {latest.photos[0] && <img src={photoSrc(latest.photos[0])} alt="" />}
                <div>
                  <b>{latest.project.name}</b>
                  <p>{latest.text || 'Photo update'}</p>
                  <span className="mono dim">{ago(latest.date)}</span>
                </div>
              </button>
            ) : (
              <p className="dim" style={{ fontSize: 14, marginTop: 8 }}>No logs yet. Open a project and post your first update.</p>
            )}
          </div>
        </div>

        <div className={`board-wrap ${open ? 'with-drawer' : ''}`}>
          <div className="board">
            {STAGES.map((s) => {
              const col = projects.filter((p) => p.stage === s.id)
              return (
                <section
                  key={s.id}
                  className={`column ${overCol === s.id ? 'over' : ''}`}
                  style={{ '--stage': STAGE_COLOR[s.id] } as React.CSSProperties}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setOverCol(s.id)
                  }}
                  onDragLeave={() => setOverCol(null)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setOverCol(null)
                    if (dragId) move(dragId, s.id)
                    setDragId(null)
                  }}
                >
                  <header>
                    <span className="col-dot" />
                    <h2>{s.label}</h2>
                    <span className="mono dim">{col.length}</span>
                  </header>
                  <div className="col-cards">
                    {col.map((p) => {
                      const idx = STAGES.findIndex((x) => x.id === p.stage)
                      const photos = (p.log ?? []).reduce((n, l) => n + l.photos.length, 0)
                      return (
                        <article
                          key={p.id}
                          className={`proj-card panel ${openId === p.id ? 'sel' : ''}`}
                          draggable
                          onDragStart={() => setDragId(p.id)}
                          onDragEnd={() => setDragId(null)}
                          onClick={() => {
                            sfx.click()
                            setOpenId(p.id)
                          }}
                        >
                          <h3>{p.name}</h3>
                          {p.idea && <p className="idea">{p.idea}</p>}
                          <div className="thumbs">
                            {p.placed.slice(0, 5).map((pl) => {
                              const part = partsById.get(pl.partId)
                              return part ? (
                                <div key={pl.uid} className="thumb" title={part.name}>
                                  <PartImage part={part} />
                                </div>
                              ) : null
                            })}
                          </div>
                          <div className="card-meta mono">
                            <span>{p.placed.length} parts · {p.wires.length} wires</span>
                            <span>{photos ? `📷 ${photos}` : ''}</span>
                          </div>
                          <div className="card-meta mono dim">
                            <span>updated {ago(p.updated)}</span>
                            <span className="card-moves" onClick={(e) => e.stopPropagation()}>
                              <button disabled={idx === 0} onClick={() => move(p.id, STAGES[idx - 1].id)} aria-label="Move back a stage">‹</button>
                              <button disabled={idx === STAGES.length - 1} onClick={() => move(p.id, STAGES[idx + 1].id)} aria-label="Move forward a stage">›</button>
                            </span>
                          </div>
                        </article>
                      )
                    })}
                    {col.length === 0 && <div className="col-empty mono">DROP A PROJECT HERE</div>}
                  </div>
                </section>
              )
            })}
          </div>

          {open && (
            <aside className="panel corners drawer-log">
              <span className="cnr" />
              <button className="icon-btn close" style={{ display: 'inline-flex' }} onClick={() => setOpenId(null)} aria-label="Close project log">
                ✕
              </button>
              <div className="label c">◉ MISSION LOG</div>
              <h2>{open.name.toUpperCase()}</h2>
              <div className="row-btns" style={{ marginTop: 6 }}>
                <span className="chip" style={{ color: STAGE_COLOR[open.stage] }}>● {open.stage}</span>
                <button
                  className="icon-btn"
                  onClick={() => {
                    setActive(open.id)
                    location.hash = 'workbench'
                  }}
                >
                  OPEN ON BENCH ›
                </button>
                {/^https:\/\/wokwi\.com\//.test(open.wokwiUrl) && (
                  <a className="icon-btn" href={open.wokwiUrl} target="_blank" rel="noreferrer">
                    WOKWI ↗
                  </a>
                )}
              </div>

              <div className="composer">
                <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="What happened? e.g. Wired it on a breadboard, buzzer works but sensor reads 0…" />
                {files.length > 0 && (
                  <div className="photo-grid">
                    {files.map((f, i) => (
                      <button key={f.preview} className="photo pending" onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))} title="Remove">
                        <img src={f.preview} alt="" />
                        <span>✕</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="row-btns">
                  <button className="btn" onClick={() => fileRef.current?.click()}>📷 ADD PHOTOS</button>
                  <span style={{ flex: 1 }} />
                  <button className="btn solid" onClick={() => void post()} disabled={busy || (!text.trim() && !files.length)}>
                    {busy ? '◌ SAVING…' : 'POST TO LOG'}
                  </button>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    const list = [...(e.target.files ?? [])].slice(0, 8)
                    setFiles((fs) => [...fs, ...list.map((file) => ({ file, preview: URL.createObjectURL(file) }))].slice(0, 8))
                    e.target.value = ''
                  }}
                />
              </div>

              <div className="timeline">
                {[...(open.log ?? [])].reverse().map((l) => (
                  <div key={l.id} className={`entry ${l.auto ? 'auto' : ''}`}>
                    <span className="node" style={{ background: STAGE_COLOR[l.stage] }} />
                    <div className="entry-head mono">
                      <span>{new Date(l.date).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                      <span style={{ color: STAGE_COLOR[l.stage] }}>{l.stage.toUpperCase()}</span>
                      {!l.auto && (
                        <button
                          className="del"
                          onClick={() => {
                            if (armDel !== l.id) {
                              setArmDel(l.id)
                              setTimeout(() => setArmDel(null), 3000)
                              return
                            }
                            for (const url of l.photos)
                              void fetch('/api/photos/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
                            removeLog(open.id, l.id)
                            setArmDel(null)
                          }}
                        >
                          {armDel === l.id ? 'DELETE?' : '✕'}
                        </button>
                      )}
                    </div>
                    {l.text && <p>{l.text}</p>}
                    {l.photos.length > 0 && (
                      <div className="photo-grid">
                        {l.photos.map((u) => (
                          <button key={u} className="photo" onClick={() => setLightbox(photoSrc(u))}>
                            <img src={photoSrc(u)} alt="" loading="lazy" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {!(open.log ?? []).length && <p className="dim" style={{ fontSize: 14 }}>No entries yet. Post the first one above.</p>}
              </div>
            </aside>
          )}
        </div>
      </div>

      {lightbox && (
        <div className="modal-bg" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" className="lightbox" />
        </div>
      )}
    </>
  )
}
