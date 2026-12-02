// Turns the 21 hand points from MediaPipe into Project Bay gestures:
//   open hand ↔ fist      → explode amount (fully open = fully apart, fist = assembled)
//   twist hand like a knob → model angle (fingers straight up = starting angle)
//   raise / lower hand     → tilt: higher = look down from above, lower = side view (start height = starting view)
//   quick sideways swipe  → next / previous build step
//   two hands apart/close → zoom
//   👍 thumbs up (hold)    → pause / resume: while paused, moving your hand changes nothing
// Points are already mirrored (x grows to YOUR right) and x is scaled by the video's aspect ratio,
// so distances and angles are in true proportions.

export interface Pt {
  x: number
  y: number
}

/** MediaPipe's 3D "world" hand points, in metres (x right, y down, z towards the camera). Same 21 numbers. */
export interface Pt3 {
  x: number
  y: number
  z: number
}

/** Your personal range, from calibration: how "open" your open hand and your fist measure. */
export interface Calib {
  open: number
  fist: number
}
export const DEFAULT_CALIB: Calib = { open: 1.9, fist: 1.05 }

export type Gesture = 'none' | 'hand' | 'zoom' | 'swipe' | 'thumb' | 'paused'

export interface GestureOut {
  gesture: Gesture
  /** smoothed explode amount; undefined = leave the model as it is */
  explode?: number
  /** model angle from the starting position (radians); undefined = keep it where it is */
  twist?: number
  /** up/down tilt from the starting view (radians, + = lower / more from the side); undefined = keep */
  tilt?: number
  /** palm height in the camera picture (0 top … 1 bottom), for the on-screen gauge */
  handY?: number
  /** zoom factor: < 1 moves the camera closer */
  zoom?: number
  /** +1 next step, -1 previous step */
  swipe?: 1 | -1
  /** hand control is paused (thumbs up) */
  paused: boolean
  /** set on the frame the pause turns on or off */
  toggled?: 'pause' | 'resume'
  /** how far through holding the 👍 (0..1), while one is held */
  thumbHold?: number
}

// MediaPipe hand point numbers
const WRIST = 0
const MIDDLE_KNUCKLE = 9
const TIPS = [8, 12, 16, 20]
const PALM = [0, 5, 9, 13, 17]

// explode: below 20% of your range = assembled, above 80% = fully exploded
const LOW = 0.2
const HIGH = 0.8
// twist: ~55° of hand lean = half a turn (180°) each way, so left + right cover the full 360°.
// A small wobble around upright counts as upright; the curve is gentle near upright, faster at the edges.
const DEG = Math.PI / 180
const TWIST_DEADZONE = 6 * DEG
export const TWIST_FULL = 55 * DEG // hand lean that gives 180°
const TWIST_MAX = Math.PI
const TWIST_CURVE = 1.3

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const palmSize = (h: Pt[]) => dist(h[WRIST], h[MIDDLE_KNUCKLE]) || 1e-6
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

const THUMB_HOLD_MS = 600 // hold the thumbs up this long to pause / resume
const THUMB_LOOKBACK_MS = 500 // undo whatever the hand did while forming the thumbs up
const THUMB_GAP_MS = 220 // a missed frame or two doesn't cancel the hold

const sub3 = (a: Pt3, b: Pt3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const len3 = (v: Pt3) => Math.hypot(v.x, v.y, v.z) || 1e-9
/** How much a finger bends at joint b (0° = straight). */
function bend(a: Pt3, b: Pt3, c: Pt3): number {
  const u = sub3(b, a)
  const v = sub3(c, b)
  const cos = (u.x * v.x + u.y * v.y + u.z * v.z) / (len3(u) * len3(v))
  return (Math.acos(clamp(cos, -1, 1)) * 180) / Math.PI
}

// finger joints: knuckle, middle joint, top joint, tip
const FINGERS = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
]

/**
 * 👍 from the 3D points, so it works however the hand faces the camera:
 * the hand turned on its side (knuckles stacked, index on top, thumb sticking out from the palm), at least 3 of the 4 fingers firmly curled,
 * the thumb fairly straight, pointing up and the highest point of the hand.
 * The "on its side" part is what tells it apart from the fist you make to assemble (hand upright).
 */
export function isThumbsUp3D(w: Pt3[]): boolean {
  // hand on its side: wrist → middle knuckle not pointing (nearly) straight up like an upright fist
  const palm = sub3(w[9], w[0])
  if (-palm.y / len3(palm) > 0.85) return false
  // thumb sticks out from the hand (in a 👍 ~60° from the palm direction; resting along a fist: ~0–25°)
  const th = sub3(w[4], w[2])
  const cosTP = (th.x * palm.x + th.y * palm.y + th.z * palm.z) / (len3(th) * len3(palm))
  if (cosTP > 0.75) return false
  // knuckles stacked: index knuckle clearly above the pinky knuckle
  const knuckles = sub3(w[5], w[17])
  if (-knuckles.y / len3(knuckles) < 0.5) return false
  const curled = FINGERS.filter(([a, b, c, d]) => bend(w[0], w[a], w[b]) + bend(w[a], w[b], w[c]) + bend(w[b], w[c], w[d]) > 140).length
  if (curled < 3) return false
  // thumb tip is the highest point of the whole hand (by at least 1 cm)
  if (!w.every((p, i) => i === 4 || i === 3 || p.y > w[4].y + 0.01)) return false
  const thumbStraight = bend(w[2], w[3], w[4]) < 32 // a tucked thumb bends more than this
  const dir = sub3(w[4], w[2])
  const up = -dir.y / len3(dir) // 1 = straight up
  const thumbAbove = w[4].y < w[2].y - 0.025 // thumb rises at least 2.5 cm from its base
  const thumbOut = len3(sub3(w[4], w[6])) > 0.035 // tip clear of the curled index finger (≥3.5 cm)
  return thumbStraight && up > 0.55 && thumbAbove && thumbOut
}

/**
 * 👍 from the flat camera picture (used only when the 3D points are missing):
 * the four fingers curled in, the thumb stretched out and pointing up.
 */
export function isThumbsUp(h: Pt[]): boolean {
  const p = palmSize(h)
  const fingersCurled = TIPS.every((i) => dist(h[i], h[WRIST]) / p < 1.35)
  const thumbOut = dist(h[4], h[5]) / p > 0.7
  const thumbUp = (h[2].y - h[4].y) / p > 0.55
  const highest = [5, 6, 8, 12, 16, 20].every((i) => h[4].y < h[i].y - 0.15 * p)
  return fingersCurled && thumbOut && thumbUp && highest
}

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
// tilt: hand height vs. your starting height; ±28% of the picture height = full tilt (±55°)
const TILT_DEADZONE = 0.04
const TILT_RANGE = 0.28
export const TILT_MAX = 55 * DEG

/** Hand height change (+ = lower) → tilt angle, with a small dead zone so the start view is easy to keep. */
export function tiltFor(dy: number): number {
  const u = clamp((Math.abs(dy) - TILT_DEADZONE) / (TILT_RANGE - TILT_DEADZONE), 0, 1)
  return Math.sign(dy) * TILT_MAX * u
}

export function twistFor(roll: number): number {
  const u = clamp((Math.abs(roll) - TWIST_DEADZONE) / (TWIST_FULL - TWIST_DEADZONE), 0, 1)
  return Math.sign(roll) * TWIST_MAX * Math.pow(u, TWIST_CURVE)
}

/**
 * One-Euro filter: steady when the hand is still (kills camera jitter), quick when it moves
 * (no lag). Standard for hand/VR tracking. Cutoffs are in Hz.
 */
export class OneEuro {
  private x: number | null = null
  private dx = 0
  private t = 0
  private minCutoff: number
  private beta: number
  private dCutoff: number
  constructor(minCutoff = 1.2, beta = 2.5, dCutoff = 1.0) {
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff
  }
  private static alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff)
    return 1 / (1 + tau / dt)
  }
  reset(v: number | null = null) {
    this.x = v
    this.dx = 0
  }
  filter(v: number, tMs: number): number {
    if (this.x === null) {
      this.x = v
      this.t = tMs
      return v
    }
    const dt = Math.max(1e-3, (tMs - this.t) / 1000)
    this.t = tMs
    const dv = (v - this.x) / dt
    this.dx += (dv - this.dx) * OneEuro.alpha(this.dCutoff, dt)
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx)
    this.x += (v - this.x) * OneEuro.alpha(cutoff, dt)
    return this.x
  }
}

export class GestureEngine {
  calib: Calib = { ...DEFAULT_CALIB }
  private explodeF = new OneEuro(0.6, 1.2)
  private twistF = new OneEuro(1.0, 0.8)
  private tiltF = new OneEuro(1.0, 0.8)
  private lastTilt = 0
  /** palm height that counts as the starting view (set from calibration) */
  neutralY = 0.55
  private explode = 0
  private lastZoomDist: number | null = null
  private quietUntil = 0 // ignore the hand briefly after a zoom or swipe
  private swipeTrail: { t: number; x: number; y: number }[] = []
  private swipeCooldownUntil = 0
  private paused = false
  private thumbSince: number | null = null
  private thumbLastSeen = 0
  private thumbDone = false // already toggled during this thumbs up
  private thumbRestore: { explode: number; twist: number; tilt: number } | null = null
  private lastTwist = 0
  private history: { t: number; explode: number; twist: number; tilt: number }[] = []

  /** Start explode from where the slider is, so turning hand control on doesn't jump. */
  setExplode(v: number) {
    this.explodeF.reset(v)
    this.twistF.reset(0)
    this.tiltF.reset(0)
    this.explode = v
    this.lastTwist = 0
    this.lastTilt = 0
    this.history = []
    this.paused = false
    this.thumbSince = null
  }

  /** The values from just before the hand started forming a thumbs up. */
  private valuesBefore(t: number) {
    const old = this.history.filter((h) => h.t <= t - THUMB_LOOKBACK_MS)
    const v = old.length ? old[old.length - 1] : this.history[0]
    return v ? { explode: v.explode, twist: v.twist, tilt: v.tilt } : { explode: this.explode, twist: this.lastTwist, tilt: this.lastTilt }
  }

  /** Thumbs up handling. Returns an output while it is in charge of the frame, otherwise null. */
  private thumb(h: Pt[], t: number, w?: Pt3[]): GestureOut | null {
    const seen = w ? isThumbsUp3D(w) : isThumbsUp(h)
    if (seen) this.thumbLastSeen = t
    else if (this.thumbSince !== null && t - this.thumbLastSeen < THUMB_GAP_MS) {
      // missed for a frame or two: keep holding, keep the model still
      return { gesture: 'thumb', paused: this.paused, thumbHold: this.thumbDone ? 1 : Math.min(1, (t - this.thumbSince) / THUMB_HOLD_MS) }
    }
    if (!seen) {
      this.thumbSince = null
      this.thumbDone = false
      return null
    }
    if (this.thumbSince === null) {
      this.thumbSince = t
      // straight away put the model back to how it was before the hand started forming the 👍
      const r = this.valuesBefore(t)
      this.thumbRestore = r
      if (!this.paused) {
        this.explodeF.reset(r.explode)
        this.twistF.reset(r.twist)
        this.tiltF.reset(r.tilt)
        this.explode = r.explode
        this.lastTwist = r.twist
        this.lastTilt = r.tilt
        return { gesture: 'thumb', paused: false, explode: r.explode, twist: r.twist, tilt: r.tilt, thumbHold: 0 }
      }
    }
    if (!this.thumbDone && t - this.thumbSince >= THUMB_HOLD_MS) {
      this.thumbDone = true
      this.paused = !this.paused
      const r = this.thumbRestore!
      // continue (later) from the values before the thumbs up, not from the thumbs-up pose
      this.explodeF.reset(r.explode)
      this.twistF.reset(r.twist)
      this.tiltF.reset(r.tilt)
      this.explode = r.explode
      this.lastTwist = r.twist
      this.lastTilt = r.tilt
      return { gesture: 'thumb', paused: this.paused, toggled: this.paused ? 'pause' : 'resume', explode: r.explode, twist: r.twist, tilt: r.tilt, thumbHold: 1 }
    }
    // while the thumbs up is held, nothing moves
    return { gesture: 'thumb', paused: this.paused, thumbHold: this.thumbDone ? 1 : Math.min(1, (t - this.thumbSince) / THUMB_HOLD_MS) }
  }

  /** Map raw openness to 0..1 using the calibration: ≥80% open = 1, ≤20% = 0. */
  explodeFor(open: number): number {
    const span = Math.max(0.2, this.calib.open - this.calib.fist)
    const k = (open - this.calib.fist) / span
    return clamp((k - LOW) / (HIGH - LOW), 0, 1)
  }

  update(hands: Pt[][], t: number, allowSwipe: boolean, world?: Pt3[][]): GestureOut {
    if (hands.length === 0) {
      this.lastZoomDist = null
      this.swipeTrail = []
      if (this.thumbSince !== null && t - this.thumbLastSeen < THUMB_GAP_MS) return { gesture: 'thumb', paused: this.paused }
      this.thumbSince = null
      this.thumbDone = false
      return { gesture: 'none', paused: this.paused }
    }

    // ---- 👍 pause / resume (one hand)
    if (hands.length === 1) {
      const out = this.thumb(hands[0], t, world?.[0])
      if (out) return out
    }
    if (this.paused) {
      this.lastZoomDist = null
      this.swipeTrail = []
      return { gesture: 'paused', paused: true }
    }

    // ---- two hands: zoom by moving them apart or together
    if (hands.length >= 2) {
      this.swipeTrail = []
      const d = dist(palmCenter(hands[0]), palmCenter(hands[1]))
      const prev = this.lastZoomDist
      this.lastZoomDist = d
      this.quietUntil = t + 400
      if (prev && d > 0.02) return { gesture: 'zoom', zoom: clamp(prev / d, 0.85, 1.18), paused: false }
      return { gesture: 'zoom', paused: false }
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
          return { gesture: 'swipe', swipe: dx > 0 ? 1 : -1, paused: false }
        }
      }
    }
    if (t < this.quietUntil) return { gesture: 'hand', paused: false }

    // ---- open / close → explode, twist → angle; both smoothed so the model glides
    const target = this.explodeFor(openness(h))
    let e = this.explodeF.filter(target, t)
    // snap the last bit so fully open really reaches 100% (and a fist really reaches 0%)
    if (Math.abs(target - e) < 0.006) e = target
    this.explode = Math.min(1, Math.max(0, e))
    const twist = this.twistF.filter(twistFor(handRoll(h)), t)
    const tilt = this.tiltF.filter(tiltFor(c.y - this.neutralY), t)
    this.lastTwist = twist
    this.lastTilt = tilt
    this.history.push({ t, explode: this.explode, twist, tilt })
    while (this.history.length && this.history[0].t < t - 1500) this.history.shift()
    return { gesture: 'hand', explode: this.explode, twist, tilt, handY: c.y, paused: false }
  }
}

/** Middle value of the samples (ignores the odd bad frame). */
export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
