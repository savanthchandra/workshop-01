// Pure-browser quadcopter rigid-body + PID flight controller simulation for Workshop 01.
// Coordinate system matches Three.js BayScene: x = forward, y = up, z = right.

export type FlightMode = 'stabilize' | 'althold' | 'acro'

export interface DroneInput {
  /** 0..1 base throttle (in ALT HOLD: 0.5 is neutral hover, >0.5 climbs, <0.5 descends) */
  throttle: number
  /** -1..1 (positive = pitch nose forward / move +X) */
  pitch: number
  /** -1..1 (positive = roll right / move +Z) */
  roll: number
  /** -1..1 (positive = yaw left / CCW) */
  yaw: number
}

export interface PidConfig {
  kp: number // 2..12 (proportional attitude stiffness)
  kd: number // 0.4..3.5 (angular rate damping)
  maxTiltDeg: number // 10..35 degrees max bank/pitch in Stabilize/Alt-Hold
}

export interface DroneState {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** radians: roll (+ right wing down), pitch (+ nose down / forward), yaw (+ CCW) */
  roll: number
  pitch: number
  yaw: number
  /** angular velocities (rad/s) */
  p: number
  q: number
  r: number
  /** individual motor outputs 0..1: [M1 FL, M2 FR, M3 RL, M4 RR] */
  motors: [number, number, number, number]
  armed: boolean
  mode: FlightMode
  targetAlt: number
  battery: number // 0..100 %
  flightTime: number // seconds armed
}

export const DEFAULT_PID: PidConfig = {
  kp: 6.5,
  kd: 1.6,
  maxTiltDeg: 22,
}

export const createDroneState = (): DroneState => ({
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  roll: 0,
  pitch: 0,
  yaw: 0,
  p: 0,
  q: 0,
  r: 0,
  motors: [0, 0, 0, 0],
  armed: false,
  mode: 'althold',
  targetAlt: 0,
  battery: 94,
  flightTime: 0,
})

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

const GRAVITY = 9.81
const MAX_THRUST_ACCEL = 18.5 // ~1.88:1 thrust-to-weight ratio (hover at ~0.53 throttle)
const HOVER_THROTTLE = GRAVITY / MAX_THRUST_ACCEL
const ARENA_R = 3.8
const MAX_ALT = 4.2

/** Advance the quadcopter physics + PID loop by dt seconds (mutates and returns state). */
export function stepDrone(s: DroneState, input: DroneInput, pid: PidConfig, dtRaw: number): DroneState {
  const dt = Math.min(dtRaw, 0.04)

  if (!s.armed || s.battery <= 0.5) {
    // Disarmed: props spin down, drone rests on ground or falls under gravity
    s.motors = [s.motors[0] * 0.85, s.motors[1] * 0.85, s.motors[2] * 0.85, s.motors[3] * 0.85]
    if (s.y > 0) {
      s.vy -= GRAVITY * dt
      s.y += s.vy * dt
      s.x += s.vx * dt
      s.z += s.vz * dt
    }
    if (s.y <= 0) {
      s.y = 0
      s.vy = 0
      s.vx *= 0.8
      s.vz *= 0.8
      s.roll *= 0.82
      s.pitch *= 0.82
      s.p = 0
      s.q = 0
      s.r = 0
    }
    return s
  }

  s.flightTime += dt

  // ---- 1. Altitude / Collective Thrust Controller
  let baseThrottle = clamp(input.throttle, 0, 1)
  if (s.mode === 'althold') {
    // Stick above 0.56 climbs, below 0.44 descends; deadband holds targetAlt smoothly
    const stick = (input.throttle - 0.5) * 2
    if (Math.abs(stick) > 0.12) {
      s.targetAlt = clamp(s.targetAlt + stick * 1.9 * dt, 0, MAX_ALT)
    }
    if (s.targetAlt <= 0.02 && s.y < 0.06 && stick <= 0) {
      baseThrottle = 0.08 // idle spin on ground
    } else {
      const altErr = s.targetAlt - s.y
      const tiltComp = 1 / Math.max(0.7, Math.cos(s.roll) * Math.cos(s.pitch))
      const pidAlt = altErr * 0.42 - s.vy * 0.34
      baseThrottle = clamp(HOVER_THROTTLE * tiltComp + pidAlt, 0.12, 0.95)
    }
  }

  // ---- 2. Attitude / Rate PID Controller
  const maxTilt = (pid.maxTiltDeg * Math.PI) / 180
  let rollTorque = 0
  let pitchTorque = 0
  let yawTorque = 0

  if (s.mode === 'acro') {
    const targetP = input.roll * 2.6
    const targetQ = input.pitch * 2.6
    rollTorque = (targetP - s.p) * pid.kd * 2.4
    pitchTorque = (targetQ - s.q) * pid.kd * 2.4
  } else {
    const targetRoll = input.roll * maxTilt
    const targetPitch = input.pitch * maxTilt
    rollTorque = (targetRoll - s.roll) * pid.kp - s.p * pid.kd
    pitchTorque = (targetPitch - s.pitch) * pid.kp - s.q * pid.kd
  }
  const targetYawRate = input.yaw * 2.2
  yawTorque = (targetYawRate - s.r) * 3.8

  // ---- 3. Quad-X Motor Mixing (FL, FR, RL, RR)
  // Pitch forward (+pitch) boosts rear motors (M3, M4); Roll right (+roll) boosts left motors (M1, M3)
  const rMix = clamp(rollTorque * 0.08, -0.25, 0.25)
  const pMix = clamp(pitchTorque * 0.08, -0.25, 0.25)
  const yMix = clamp(yawTorque * 0.06, -0.18, 0.18)

  const m1 = clamp(baseThrottle + rMix - pMix + yMix, 0.06, 1) // Front-Left (CW)
  const m2 = clamp(baseThrottle - rMix - pMix - yMix, 0.06, 1) // Front-Right (CCW)
  const m3 = clamp(baseThrottle + rMix + pMix - yMix, 0.06, 1) // Rear-Left (CCW)
  const m4 = clamp(baseThrottle - rMix + pMix + yMix, 0.06, 1) // Rear-Right (CW)
  s.motors = [m1, m2, m3, m4]

  // ---- 4. Integrate Rotational & Linear Dynamics
  if (s.y > 0.02 || baseThrottle > HOVER_THROTTLE * 0.85) {
    s.p += rollTorque * dt
    s.q += pitchTorque * dt
    s.r += yawTorque * dt
    s.roll = clamp(s.roll + s.p * dt, -1.1, 1.1)
    s.pitch = clamp(s.pitch + s.q * dt, -1.1, 1.1)
    s.yaw = (s.yaw + s.r * dt + Math.PI * 3) % (Math.PI * 2) - Math.PI
  } else {
    // On the pad with low throttle: level out
    s.roll *= 0.85
    s.pitch *= 0.85
    s.p = 0
    s.q = 0
    s.r = 0
  }

  const avgMotor = (m1 + m2 + m3 + m4) * 0.25
  const thrust = avgMotor * MAX_THRUST_ACCEL

  // Thrust vector in local frame rotated by pitch (+X), roll (+Z), and yaw (around Y)
  const localAx = Math.sin(s.pitch) * thrust
  const localAz = Math.sin(s.roll) * Math.cos(s.pitch) * thrust
  const ay = Math.cos(s.roll) * Math.cos(s.pitch) * thrust - GRAVITY

  const cy = Math.cos(s.yaw)
  const sy = Math.sin(s.yaw)
  const ax = localAx * cy + localAz * sy
  const az = -localAx * sy + localAz * cy

  // Air drag keeps flight crisp and controllable inside the bay
  const drag = 1.45
  s.vx += (ax - s.vx * drag) * dt
  s.vy += (ay - s.vy * 0.7) * dt
  s.vz += (az - s.vz * drag) * dt

  s.x += s.vx * dt
  s.y += s.vy * dt
  s.z += s.vz * dt

  // Floor collision
  if (s.y <= 0) {
    s.y = 0
    if (s.vy < 0) s.vy = 0
    s.vx *= 0.84
    s.vz *= 0.84
  }
  // Ceiling & soft arena bounds so the drone stays in view of the turntable
  if (s.y > MAX_ALT) {
    s.y = MAX_ALT
    if (s.vy > 0) s.vy = 0
  }
  if (Math.abs(s.x) > ARENA_R) {
    s.x = Math.sign(s.x) * ARENA_R
    s.vx *= -0.25
  }
  if (Math.abs(s.z) > ARENA_R) {
    s.z = Math.sign(s.z) * ARENA_R
    s.vz *= -0.25
  }

  // Battery drain proportional to motor load
  s.battery = Math.max(0, s.battery - (0.04 + avgMotor * 0.22) * dt)

  return s
}
