import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { sfx } from '../../lib/sfx'
import { toast } from '../../lib/toast'
import { useLab } from '../../store/useLab'
import { imageFor } from '../PartImage'
import { CATEGORY_LABEL, type Category, type Part, type Status } from '../../types'

/** Downscale an uploaded picture to max 384px WebP so it fits comfortably in browser storage. */
async function shrinkImage(file: File, max = 384): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/webp', 0.82)
}

const pinsToText =(p: Part['pins']) => p.map((x) => `${x.name}: ${x.desc}`).join('\n')
const textToPins = (t: string) =>
  t
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(':')
      return i === -1 ? { name: l, desc: '' } : { name: l.slice(0, i).trim(), desc: l.slice(i + 1).trim() }
    })

export function PartForm({ part, onClose }: { part: Part | null; onClose: () => void }) {
  const parts = useLab((s) => s.parts)
  const upsert = useLab((s) => s.upsertPart)
  const del = useLab((s) => s.deletePart)
  const isNew = !part
  const kits = [...new Set(parts.map((p) => p.kit))]

  const [name, setName] = useState(part?.name ?? '')
  const [kit, setKit] = useState(part?.kit ?? 'My parts')
  const [category, setCategory] = useState<Category>(part?.category ?? 'sensor')
  const [voltage, setVoltage] = useState(part?.voltage ?? '5V')
  const [status, setStatus] = useState<Status>(part?.status ?? 'untested')
  const [pins, setPins] = useState(part ? pinsToText(part.pins) : '')
  const [description, setDescription] = useState(part?.description ?? '')
  const [notes, setNotes] = useState(part?.notes ?? '')
  const [usedIn, setUsedIn] = useState(part?.usedIn.join(', ') ?? '')
  const [image, setImage] = useState(part?.image)
  const [armDelete, setArmDelete] = useState(false)
  const bundled = part && !part.image ? imageFor({ id: part.id }) : undefined

  const onPick = async (file: File) => {
    try {
      setImage(await shrinkImage(file))
    } catch {
      toast('COULD NOT READ THAT IMAGE')
    }
  }

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    upsert({
      id: part?.id ?? `u${Date.now().toString(36)}`,
      name: name.trim(),
      kit: kit.trim() || 'My parts',
      category,
      voltage: voltage.trim(),
      status,
      pins: textToPins(pins),
      description: description.trim(),
      notes: notes.trim(),
      usedIn: usedIn.split(',').map((s) => s.trim()).filter(Boolean),
      image,
      // once you've edited a seeded part yourself, it no longer needs the "check your kit" flag
      verify: undefined,
    })
    sfx.confirm()
    toast(isNew ? `${name.toUpperCase()} ADDED TO ARMORY` : 'PART UPDATED')
    onClose()
  }

  return createPortal(
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="panel corners modal" role="dialog" aria-modal="true" aria-labelledby="part-form-title" onSubmit={save}>
        <span className="cnr" />
        <h2 id="part-form-title">{isNew ? '+ NEW PART' : `✎ EDIT · ${part!.id.toUpperCase()}`}</h2>
        <div className="form">
          <label className="field full">
            <span className="label">Name *</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="e.g. ESP32 DevKit" />
          </label>
          <label className="field">
            <span className="label">Kit</span>
            <input value={kit} onChange={(e) => setKit(e.target.value)} list="kit-list" />
            <datalist id="kit-list">
              {kits.map((k) => (
                <option key={k} value={k} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span className="label">Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="label">Voltage</span>
            <input value={voltage} onChange={(e) => setVoltage(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              <option value="untested">Untested</option>
              <option value="working">Working</option>
              <option value="dead">Dead</option>
            </select>
          </label>
          <div className="field full">
            <span className="label">Picture</span>
            <div className="img-pick">
              <div className="img-prev">
                {image || bundled ? <img src={image || bundled} alt="" /> : <span className="dim mono" style={{ fontSize: 10 }}>NO IMAGE</span>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label className="btn" style={{ cursor: 'pointer' }}>
                  ⇧ {image ? 'REPLACE' : 'UPLOAD'} IMAGE
                  <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void onPick(e.target.files[0])} />
                </label>
                {image && (
                  <button type="button" className="icon-btn" onClick={() => setImage(undefined)}>
                    REMOVE UPLOAD
                  </button>
                )}
                <span className="hint">
                  {bundled && !image ? 'Using the built-in part render. Upload an image to override.' : 'Best: part on a pure black background, square.'}
                </span>
              </div>
            </div>
          </div>
          <label className="field full">
            <span className="label">Pins</span>
            <textarea value={pins} onChange={(e) => setPins(e.target.value)} placeholder={'VCC: 5V\nGND: Ground\nOUT: Signal'} />
            <span className="hint">One per line · NAME: description</span>
          </label>
          <label className="field full">
            <span className="label">What it does</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} style={{ fontFamily: 'var(--f-body)', fontSize: 15 }} />
          </label>
          <label className="field">
            <span className="label">Notes</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. tested 30 Nov, LED dim" />
          </label>
          <label className="field">
            <span className="label">Used in</span>
            <input value={usedIn} onChange={(e) => setUsedIn(e.target.value)} placeholder="Comma-separated projects" />
          </label>
        </div>
        <div className="modal-actions">
          {!isNew && (
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                if (!armDelete) {
                  setArmDelete(true)
                  sfx.denied()
                  return
                }
                del(part!.id)
                toast(`${part!.name.toUpperCase()} REMOVED`)
                onClose()
              }}
            >
              {armDelete ? 'CLICK AGAIN TO DELETE' : 'DELETE'}
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            CANCEL
          </button>
          <button type="submit" className="btn solid">
            {isNew ? 'ADD TO ARMORY' : 'SAVE'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
