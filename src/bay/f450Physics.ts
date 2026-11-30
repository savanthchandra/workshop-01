// ArduPilot / PX4-class Autonomous GPS Quadcopter physics + waypoint mission controller.
// Coordinate system matches Three.js BayScene: x = North/forward, y = Altitude/up, z = East/right.

export type F450Mode = 'loiter' | 'auto' | 'rtl' | 'stabilize'

export interface Waypoint {
  id: string
  label: string
  x: number
  y: number
  z: number
}

export interface F450Input {
  throttle: number // 0..1
  pitch: number // -1..1
  roll: number // -1..1
  yaw: number // -1..1
}

export interface F450State {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  roll: number
  pitch: number
  yaw: number
  p: number
  q: number
  r: number
  /** [M1 FL, M2 FR, M3 RL, M4 RR] 0..1 */
  motors: [number, number, number, number]
  armed: boolean
  mode: F450Mode
  targetX: number
  targetY: number
  targetZ: number
  /** Waypoint mission */
  missionName: string
  waypoints: Waypoint[]
  wpIndex: number
  rtlPhase: 'climb' | 'return' | 'land'
  /** Telemetry */
  batteryPct: number // 0..100
  voltage: number // 10.5..12.6V (3S LiPo)
  currentA: number // Amps
  sats: number
  flightTime: number
}

export const MISSIONS: Record<string, { label: string; waypoints: Waypoint[] }> = {
  square: {
    label: 'SQUARE SURVEY',
    waypoints: [
      { id: 'wp1', label: 'WP1', x: 2.6, y: 2.0, z: -2.6 },
      { id: 'wp2', label: 'WP2', x: 2.6, y: 2.3, z: 2.6 },
      { id: 'wp3', label: 'WP3', x: -2.6, y: 2.3, z: 2.6 },
      { id: 'wp4', label: 'WP4', x: -2.6, y: 2.0, z: -2.6 },
    ],
  },
  orbit: {
    label: 'ORBIT SCAN',
    waypoints: [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2
      return { id: `orb${i + 1}`, label: `WP${i + 1}`, x: Number((Math.cos(a) * 2.8).toFixed(2)), y: 2.1, z: Number((Math.sin(a) * 2.8).toFixed(2)) }
    }),
  },
  climb: {
    label: 'ALTITUDE TEST',
    waypoints: [
      { id: 'c1', label: 'WP1', x: 0, y: 1.5, z: 0 },
      { id: 'c2', label: 'WP2', x: 2.4, y: 3.1, z: 0 },
      { id: 'c3', label: 'WP3', x: -2.4, y: 2.6, z: 1.8 },
      { id: 'c4', label: 'WP4', x: 0, y: 1.6, z: 0 },
    ],
  },
}

// Base home GPS coordinates (IIT KGP campus)
export const HOME_LAT = 22.31492
export const HOME_LON = 87.31054

export const createF450State = (): F450State => ({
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
  mode: 'loiter',
  targetX: 0,
  targetY: 0,
  targetZ: 0,
  missionName: 'square',
  waypoints: MISSIONS.square.waypoints,
  wpIndex: 0,
  rtlPhase: 'climb',
  batteryPct: 96,
  voltage: 12.5,
  currentA: 0.8,
  sats: 14,
  flightTime: 0,
})

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const wrapAngle = (a: number) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI

const GRAVITY = 9.81
const MAX_THRUST = 19.2
const HOVER = GRAVITY / MAX_THRUST
const ARENA_R = 4.6
const MAX_ALT = 4.5

export function stepF450(s: F450State, input: F450Input, dtRaw: number): F450State {
  const dt = Math.min(dtRaw, 0.04)

  if (!s.armed || s.batteryPct <= 0.5) {
    s.motors = [s.motors[0] * 0.84, s.motors[1] * 0.84, s.motors[2] * 0.84, s.motors[3] * 0.84]
    s.currentA = 0.8
    if (s.y > 0) {
      s.vy -= GRAVITY * dt
      s.y += s.vy * dt
      s.x += s.vx * dt
      s.z += s.vz * dt
    }
    if (s.y <= 0) {
      s.y = 0
      s.vy = 0
      s.vx *= 0.82
      s.vz *= 0.82
      s.roll *= 0.84
      s.pitch *= 0.84
      s.p = s.q = s.r = 0
    }
    return s
  }

  s.flightTime += dt

  let desiredPitch = 0
  let desiredRoll = 0
  let desiredYawRate = input.yaw * 1.8
  let baseThrottle = clamp(input.throttle, 0, 1)

  const maxTilt = 0.34 // ~19.5° crisp autopilot bank

  // Helper: GPS position controller driving toward (tx, ty, tz)
  const flyTo = (tx: number, ty: number, tz: number, maxSpeed = 2.4, faceTarget = false) => {
    const dx = tx - s.x
    const dz = tz - s.z
    const dist = Math.hypot(dx, dz)

    // World velocity command
    const speed = Math.min(maxSpeed, dist * 1.35)
    const vxCmd = dist > 0.05 ? (dx / dist) * speed : 0
    const vzCmd = dist > 0.05 ? (dz / dist) * speed : 0

    // Convert world acceleration command into drone body frame (x = forward, z = right)
    const axWorld = clamp((vxCmd - s.vx) * 2.2, -4.2, 4.2)
    const azWorld = clamp((vzCmd - s.vz) * 2.2, -4.2, 4.2)
    const cy = Math.cos(s.yaw)
    const sy = Math.sin(s.yaw)
    const axLocal = axWorld * cy - azWorld * sy
    const azLocal = axWorld * sy + azWorld * cy

    desiredPitch = clamp(axLocal / GRAVITY, -maxTilt, maxTilt)
    desiredRoll = clamp(azLocal / GRAVITY, -maxTilt, maxTilt)

    if (faceTarget && dist > 0.35) {
      const targetYaw = Math.atan2(-dz, dx)
      const yawErr = wrapAngle(targetYaw - s.yaw)
      desiredYawRate = clamp(yawErr * 2.2, -1.6, 1.6)
    }

    // Altitude hold PID
    if (ty <= 0.02 && s.y < 0.06) {
      baseThrottle = 0.08
    } else {
      const altErr = ty - s.y
      const tiltComp = 1 / Math.max(0.75, Math.cos(s.roll) * Math.cos(s.pitch))
      baseThrottle = clamp(HOVER * tiltComp + altErr * 0.45 - s.vy * 0.36, 0.14, 0.94)
    }
    return dist
  }

  if (s.mode === 'auto' && s.waypoints.length > 0) {
    const wp = s.waypoints[s.wpIndex % s.waypoints.length]
    const dist = flyTo(wp.x, wp.y, wp.z, 2.5, true)
    if (dist < 0.28 && Math.abs(wp.y - s.y) < 0.25) {
      s.wpIndex = (s.wpIndex + 1) % s.waypoints.length
    }
  } else if (s.mode === 'rtl') {
    const homeDist = Math.hypot(s.x, s.z)
    if (s.rtlPhase === 'climb') {
      const safeAlt = Math.max(s.y, 2.4)
      flyTo(s.x, safeAlt, s.z, 0.5, false)
      if (s.y >= 2.25 || homeDist < 0.3) s.rtlPhase = 'return'
    } else if (s.rtlPhase === 'return') {
      const d = flyTo(0, 2.4, 0, 2.6, true)
      if (d < 0.25) s.rtlPhase = 'land'
    } else {
      flyTo(0, 0, 0, 0.8, false)
      if (s.y <= 0.05 && Math.abs(s.vy) < 0.15) {
        s.y = 0
        s.armed = false
        s.mode = 'loiter'
        s.rtlPhase = 'climb'
        return s
      }
    }
  } else if (s.mode === 'loiter') {
    // Pilot nudges GPS target when sticks move; otherwise locks position
    const stickAlt = (input.throttle - 0.5) * 2
    if (Math.abs(stickAlt) > 0.12) s.targetY = clamp(s.targetY + stickAlt * 1.8 * dt, 0, MAX_ALT)

    if (Math.abs(input.pitch) > 0.05 || Math.abs(input.roll) > 0.05) {
      const cy = Math.cos(s.yaw)
      const sy = Math.sin(s.yaw)
      const worldDx = (input.pitch * cy + input.roll * sy) * 2.5 * dt
      const worldDz = (-input.pitch * sy + input.roll * cy) * 2.5 * dt
      s.targetX = clamp(s.targetX + worldDx, -ARENA_R, ARENA_R)
      s.targetZ = clamp(s.targetZ + worldDz, -ARENA_R, ARENA_R)
    }
    flyTo(s.targetX, s.targetY, s.targetZ, 2.4, false)
  } else {
    // STABILIZE
    desiredPitch = input.pitch * maxTilt
    desiredRoll = input.roll * maxTilt
  }

  // Attitude PID
  const kp = 7.2
  const kd = 1.9
  const rollTorque = (desiredRoll - s.roll) * kp - s.p * kd
  const pitchTorque = (desiredPitch - s.pitch) * kp - s.q * kd
  const yawTorque = (desiredYawRate - s.r) * 3.6

  const rMix = clamp(rollTorque * 0.075, -0.22, 0.22)
  const pMix = clamp(pitchTorque * 0.075, -0.22, 0.22)
  const yMix = clamp(yawTorque * 0.055, -0.16, 0.16)

  const m1 = clamp(baseThrottle + rMix - pMix + yMix, 0.06, 1)
  const m2 = clamp(baseThrottle - rMix - pMix - yMix, 0.06, 1)
  const m3 = clamp(baseThrottle + rMix + pMix - yMix, 0.06, 1)
  const m4 = clamp(baseThrottle - rMix + pMix + yMix, 0.06, 1)
  s.motors = [m1, m2, m3, m4]

  if (s.y > 0.02 || baseThrottle > HOVER * 0.85) {
    s.p += rollTorque * dt
    s.q += pitchTorque * dt
    s.r += yawTorque * dt
    s.roll = clamp(s.roll + s.p * dt, -0.85, 0.85)
    s.pitch = clamp(s.pitch + s.q * dt, -0.85, 0.85)
    s.yaw = wrapAngle(s.yaw + s.r * dt)
  } else {
    s.roll *= 0.85
    s.pitch *= 0.85
    s.p = s.q = s.r = 0
  }

  const avgMotor = (m1 + m2 + m3 + m4) * 0.25
  const thrust = avgMotor * MAX_THRUST
  const localAx = Math.sin(s.pitch) * thrust
  const localAz = Math.sin(s.roll) * Math.cos(s.pitch) * thrust
  const ay = Math.cos(s.roll) * Math.cos(s.pitch) * thrust - GRAVITY

  const cy = Math.cos(s.yaw)
  const sy = Math.sin(s.yaw)
  const ax = localAx * cy + localAz * sy
  const az = -localAx * sy + localAz * cy

  s.vx += (ax - s.vx * 1.35) * dt
  s.vy += (ay - s.vy * 0.72) * dt
  s.vz += (az - s.vz * 1.35) * dt

  s.x = clamp(s.x + s.vx * dt, -ARENA_R, ARENA_R)
  s.y = clamp(s.y + s.vy * dt, 0, MAX_ALT)
  s.z = clamp(s.z + s.vz * dt, -ARENA_R, ARENA_R)

  if (s.y <= 0) {
    s.y = 0
    if (s.vy < 0) s.vy = 0
    s.vx *= 0.84
    s.vz *= 0.84
  }

  // 3S LiPo current & voltage simulation
  s.currentA = 1.2 + avgMotor * 24.5
  s.batteryPct = Math.max(0, s.batteryPct - (0.025 + avgMotor * 0.14) * dt)
  s.voltage = 10.6 + (s.batteryPct / 100) * 2.0 - avgMotor * 0.25

  return s
}
