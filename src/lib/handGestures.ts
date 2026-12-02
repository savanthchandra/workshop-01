// Turns the 21 hand points from MediaPipe into Project Bay gestures:
//   open hand ↔ fist      → explode amount (fully open = fully apart, fist = assembled)
//   twist hand like a knob → model angle (fingers straight up = starting angle)
//   quick sideways swipe  → next / previous build step
//   two hands apart/close → zoom
// Points are already mirrored (x grows to YOUR right) and x is scaled by the video's aspect ratio,
// so distances and angles are in true proportions.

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

export type Gesture = 'none' | 'hand' | 'zoom' | 'swipe'

export interface GestureOut {
  gesture: Gesture
  /** smoothed explode amount; undefined = leave the model as it is */
  explode?: number
  /** model angle from the starting position (radians); undefined = keep it where it is */
  twist?: number
  /** zoom factor: < 1 moves the camera closer */
  zoom?: number
  /** +1 next step, -1 previous step */
  swipe?: 1 | -1
}

// MediaPipe hand point numbers
const WRIST = 0
const MIDDLE_KNUCKLE = 9
const TIPS = [8, 12, 16, 20]
const PALM = [0, 5, 9, 13, 17]

// explode: below 20% of your range = assembled, above 80% = fully exploded
const LOW = 0.2
const HIGH = 0.8
// twist: hand angle × 2 = model angle, small wobble around upright counts as upright
export const TWIST_GAIN = 2
const TWIST_DEADZONE = (8 * Math.PI) / 180
const TWIST_MAX = Math.PI

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const palmSize = (h: Pt[]) => dist(h[WRIST], h[MIDDLE_KNUCKLE]) || 1e-6
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Average fingertip-to-wrist distance in palm lengths: ~1 for a fist, ~2 for an open hand. */
export function openness(h: Pt[]): number {
  const w = h[WRIST]
  return TIPS.reduce((s, i) => s + dist(h[i], w), 0) / TIPS.length / palmSize(h)
}

/** How far the hand leans from fingers-straight-up, in radians (+ = leaning to your right). */
export function handRoll(h: Pt[]): number {
  const dx = h[MIDDLE_KNUCKLE].x - h[WRIST].x
  const dy = h[MIDDLE_KNUCKLE].y - h[WRIST].y // y grows downwards
  return Math.atan2(dx, -dy)
}

export function palmCenter(h: Pt[]): Pt {
  return { x: PALM.reduce((s, i) => s + h[i].x, 0) / PALM.length, y: PALM.reduce((s, i) => s + h[i].y, 0) / PALM.length }
}

/** Hand angle → model angle, with a small dead zone around upright so 0° is easy to hit. */
export function twistFor(roll: number): number {
  const r = Math.abs(roll) < TWIST_DEADZONE ? 0 : roll - Math.sign(roll) * TWIST_DEADZONE
  return clamp(r * TWIST_GAIN, -TWIST_MAX, TWIST_MAX)
}

export class GestureEngine {
  calib: Calib = { ...DEFAULT_CALIB }
  private explode: number | null = null
  private twist = 0
  private lastZoomDist: number | null = null
  private quietUntil = 0 // ignore the hand briefly after a zoom or swipe
  private swipeTrail: { t: number; x: number; y: number }[] = []
  private swipeCooldownUntil = 0

  /** Start explode from where the slider is, so turning hand control on doesn't jump. */
  setExplode(v: number) {
    this.explode = v
  }

  /** Map raw openness to 0..1 using the calibration: ≥80% open = 1, ≤20% = 0. */
  explodeFor(open: number): number {
    const span = Math.max(0.2, this.calib.open - this.calib.fist)
    const k = (open - this.calib.fist) / span
    return clamp((k - LOW) / (HIGH - LOW), 0, 1)
  }

  update(hands: Pt[][], t: number, allowSwipe: boolean): GestureOut {
    if (hands.length === 0) {
      this.lastZoomDist = null
      this.swipeTrail = []
      return { gesture: 'none' }
    }

    // ---- two hands: zoom by moving them apart or together
    if (hands.length >= 2) {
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

    // ---- swipe: palm moves fast sideways (Assemble mode only)
    if (allowSwipe) {
      this.swipeTrail.push({ t, x: c.x, y: c.y })
      this.swipeTrail = this.swipeTrail.filter((p) => t - p.t < 320)
      const first = this.swipeTrail[0]
      if (t > this.swipeCooldownUntil && first && t - first.t > 80) {
        const dx = c.x - first.x
        const dy = c.y - first.y
        if (Math.abs(dx) > 0.32 && Math.abs(dy) < Math.abs(dx) * 0.6) {
          this.swipeCooldownUntil = t + 900
          this.swipeTrail = []
          this.quietUntil = t + 300
          return { gesture: 'swipe', swipe: dx > 0 ? 1 : -1 }
        }
      }
    }
    if (t < this.quietUntil) return { gesture: 'hand' }

    // ---- open / close → explode, twist → angle; both smoothed so the model glides
    const target = this.explodeFor(openness(h))
    this.explode = this.explode === null ? target : this.explode + (target - this.explode) * 0.35
    // snap the last bit so fully open really reaches 100% (and a fist really reaches 0%)
    if (Math.abs(target - this.explode) < 0.01) this.explode = target
    this.twist += (twistFor(handRoll(h)) - this.twist) * 0.3
    return { gesture: 'hand', explode: this.explode, twist: this.twist }
  }
}

/** Middle value of the samples (ignores the odd bad frame). */
export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
