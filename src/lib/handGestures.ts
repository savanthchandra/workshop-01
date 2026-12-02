// Turns the 21 hand points from MediaPipe into Project Bay gestures:
//   open hand ↔ fist      → explode amount (0 = assembled, 1 = fully apart)
//   pinch + move          → rotate the model
//   quick sideways swipe  → next / previous build step
//   two hands apart/close → zoom
// Points are already mirrored (x grows to YOUR right) and x is scaled by the video's aspect ratio,
// so distances are in true proportions.

export interface Pt {
  x: number
  y: number
}

/** Your personal range, from calibration: how "open" your open hand and your fist measure. */
export interface Calib {
  open: number
  fist: number
}
export const DEFAULT_CALIB: Calib = { open: 1.9, fist: 1.05 }

export type Gesture = 'none' | 'open' | 'pinch' | 'zoom' | 'swipe'

export interface GestureOut {
  gesture: Gesture
  /** smoothed explode amount; undefined = leave the model as it is */
  explode?: number
  /** rotation to apply (radians): yaw, pitch */
  rotate?: [number, number]
  /** zoom factor: < 1 moves the camera closer */
  zoom?: number
  /** +1 next step, -1 previous step */
  swipe?: 1 | -1
}

// MediaPipe hand point numbers
const WRIST = 0
const THUMB_TIP = 4
const INDEX_TIP = 8
const TIPS = [8, 12, 16, 20]
const PALM = [0, 5, 9, 13, 17]

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const palmSize = (h: Pt[]) => dist(h[WRIST], h[9]) || 1e-6
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Average fingertip-to-wrist distance in palm lengths: ~1 for a fist, ~2 for an open hand. */
export function openness(h: Pt[]): number {
  const w = h[WRIST]
  return TIPS.reduce((s, i) => s + dist(h[i], w), 0) / TIPS.length / palmSize(h)
}

export function palmCenter(h: Pt[]): Pt {
  return { x: PALM.reduce((s, i) => s + h[i].x, 0) / PALM.length, y: PALM.reduce((s, i) => s + h[i].y, 0) / PALM.length }
}

const pinchRatio = (h: Pt[]) => dist(h[THUMB_TIP], h[INDEX_TIP]) / palmSize(h)

export class GestureEngine {
  calib: Calib = { ...DEFAULT_CALIB }
  private explode: number | null = null
  private pinching = false
  private lastPinch: Pt | null = null
  private lastZoomDist: number | null = null
  private quietUntil = 0 // ignore open/close just after a pinch or zoom ends
  private swipeTrail: { t: number; x: number; y: number }[] = []
  private swipeCooldownUntil = 0

  /** Start explode from where the slider is, so turning hand control on doesn't jump. */
  setExplode(v: number) {
    this.explode = v
  }

  /** Map raw openness to 0..1 using the calibration, with small dead zones at both ends. */
  explodeFor(open: number): number {
    const span = Math.max(0.2, this.calib.open - this.calib.fist)
    const k = (open - this.calib.fist) / span
    return clamp((k - 0.1) / 0.8, 0, 1)
  }

  update(hands: Pt[][], t: number, allowSwipe: boolean): GestureOut {
    if (hands.length === 0) {
      this.pinching = false
      this.lastPinch = null
      this.lastZoomDist = null
      this.swipeTrail = []
      return { gesture: 'none' }
    }

    // ---- two hands: zoom by moving them apart or together
    if (hands.length >= 2) {
      this.pinching = false
      this.lastPinch = null
      this.swipeTrail = []
      const d = dist(palmCenter(hands[0]), palmCenter(hands[1]))
      const prev = this.lastZoomDist
      this.lastZoomDist = d
      this.quietUntil = t + 400
      if (prev && d > 0.02) return { gesture: 'zoom', zoom: clamp(prev / d, 0.85, 1.18) }
      return { gesture: 'zoom' }
    }
    this.lastZoomDist = null

    const h = hands[0]
    const c = palmCenter(h)

    // ---- pinch (with hysteresis so it doesn't flicker): drag to rotate
    const pr = pinchRatio(h)
    if (!this.pinching && pr < 0.3) this.pinching = true
    else if (this.pinching && pr > 0.48) this.pinching = false
    if (this.pinching) {
      this.swipeTrail = []
      this.quietUntil = t + 350
      const prev = this.lastPinch
      this.lastPinch = c
      if (prev) {
        const dx = c.x - prev.x
        const dy = c.y - prev.y
        // ignore tiny jitter
        if (Math.abs(dx) + Math.abs(dy) > 0.002) return { gesture: 'pinch', rotate: [dx * 5, dy * 4] }
      }
      return { gesture: 'pinch' }
    }
    this.lastPinch = null

    // ---- swipe: palm moves fast sideways (Assemble mode only)
    let swipe: 1 | -1 | undefined
    if (allowSwipe) {
      this.swipeTrail.push({ t, x: c.x, y: c.y })
      this.swipeTrail = this.swipeTrail.filter((p) => t - p.t < 320)
      const first = this.swipeTrail[0]
      if (t > this.swipeCooldownUntil && first && t - first.t > 80) {
        const dx = c.x - first.x
        const dy = c.y - first.y
        if (Math.abs(dx) > 0.32 && Math.abs(dy) < Math.abs(dx) * 0.6) {
          swipe = dx > 0 ? 1 : -1
          this.swipeCooldownUntil = t + 900
          this.swipeTrail = []
          this.quietUntil = t + 300
        }
      }
    }
    if (swipe) return { gesture: 'swipe', swipe }

    // ---- open / close: explode amount, smoothed so the parts glide
    if (t < this.quietUntil) return { gesture: 'open' }
    const target = this.explodeFor(openness(h))
    this.explode = this.explode === null ? target : this.explode + (target - this.explode) * 0.25
    return { gesture: 'open', explode: this.explode }
  }
}

/** Middle value of the samples (ignores the odd bad frame). */
export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
