// ArduPilot / PX4-class Autonomous GPS Quadcopter physics, waypoint missions,
// live parameters, wind/failsafes, and MAVLink telemetry log.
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

export interface F450Params {
  WPNAV_SPEED: number // m/s (0.8..5.0)
  RTL_ALT: number // m (1.2..4.0)
  ATC_ANG_RLL_P: number // attitude P gain (3.0..12.0)
  ATC_RAT_D: number // rate D damping (0.6..3.5)
  BATT_LOW_VOLT: number // V (10.6..12.2) triggers auto RTL failsafe
}

export interface F450Env {
  windSpeed: number // m/s (0..4.5)
  windDirDeg: number // 0..360 deg
  gpsLost: boolean
}

export interface MavMsg {
  id: number
  time: string
  type: 'STATUSTEXT' | 'HEARTBEAT' | 'ATTITUDE' | 'GPS' | 'WARN'
  text: string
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
  /** ArduPilot params, environment & MAVLink log */
  params: F450Params
  env: F450Env
  failsafeActive: string | null
  mavLog: MavMsg[]
  mavTimer: number
  mavSeq: number
  battFailsafeTripped: boolean
}

export const DEFAULT_F450_PARAMS: F450Params = {
  WPNAV_SPEED: 2.5,
  RTL_ALT: 2.4,
  ATC_ANG_RLL_P: 7.2,
  ATC_RAT_D: 1.9,
  BATT_LOW_VOLT: 11.1,
}

export const DEFAULT_F450_ENV: F450Env = {
  windSpeed: 0,
  windDirDeg: 45,
  gpsLost: false,
}

export const MISSIONS: Record<string, { label: string; waypoints: Waypoint[] }> = {
  square: {
    label: 'SQUARE',
    waypoints: [
      { id: 'wp1', label: 'WP1', x: 2.6, y: 2.0, z: -2.6 },
      { id: 'wp2', label: 'WP2', x: 2.6, y: 2.3, z: 2.6 },
      { id: 'wp3', label: 'WP3', x: -2.6, y: 2.3, z: 2.6 },
      { id: 'wp4', label: 'WP4', x: -2.6, y: 2.0, z: -2.6 },
    ],
  },
  orbit: {
    label: 'ORBIT',
    waypoints: [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2
      return { id: `orb${i + 1}`, label: `WP${i + 1}`, x: Number((Math.cos(a) * 2.8).toFixed(2)), y: 2.1, z: Number((Math.sin(a) * 2.8).toFixed(2)) }
    }),
  },
  climb: {
    label: 'ALTITUDE',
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
export const ARENA_R = 4.6

const nowStamp = () => new Date().toTimeString().slice(0, 8)

export function pushMav(s: F450State, type: MavMsg['type'], text: string) {
  s.mavSeq += 1
  s.mavLog.push({ id: s.mavSeq, time: nowStamp(), type, text })
  if (s.mavLog.length > 48) s.mavLog.splice(0, s.mavLog.length - 48)
}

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
  waypoints: MISSIONS.square.waypoints.map((w) => ({ ...w })),
  wpIndex: 0,
  rtlPhase: 'climb',
  batteryPct: 96,
  voltage: 12.5,
  currentA: 0.8,
  sats: 14,
  flightTime: 0,
  params: { ...DEFAULT_F450_PARAMS },
  env: { ...DEFAULT_F450_ENV },
  failsafeActive: null,
  mavLog: [
    { id: 1, time: nowStamp(), type: 'STATUSTEXT', text: 'ArduCopter V4.5 (Browser SITL) ready' },
    { id: 2, time: nowStamp(), type: 'STATUSTEXT', text: 'EKF3 IMU0 is using GPS (14 sats · 3D FIX)' },
  ],
  mavTimer: 0,
  mavSeq: 2,
  battFailsafeTripped: false,
})

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const wrapAngle = (a: number) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI

const GRAVITY = 9.81
const MAX_THRUST = 19.2
const HOVER = GRAVITY / MAX_THRUST
const MAX_ALT = 4.5

export function stepF450(s: F450State, input: F450Input, dtRaw: number): F450State {
  const dt = Math.min(dtRaw, 0.04)

  // GPS satellite count reflects GPS loss simulation
  s.sats = s.env.gpsLost ? 0 : 14

  // Periodic MAVLink HEARTBEAT / ATTITUDE / GPS telemetry stream (~1 Hz)
  s.mavTimer += dt
  if (s.mavTimer >= 1.2) {
    s.mavTimer = 0
    const rDeg = ((s.roll * 180) / Math.PI).toFixed(1)
    const pDeg = ((s.pitch * 180) / Math.PI).toFixed(1)
    const hdg = Math.round(((s.yaw * 180) / Math.PI + 360) % 360)
    pushMav(
      s,
      'HEARTBEAT',
      `mode=${s.mode.toUpperCase()} armed=${s.armed ? 1 : 0} alt=${s.y.toFixed(1)}m bat=${s.voltage.toFixed(1)}V`,
    )
    if (s.armed) {
      pushMav(s, 'ATTITUDE', `roll=${rDeg}° pitch=${pDeg}° yaw=${hdg}° curr=${s.currentA.toFixed(1)}A`)
    }
  }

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

  // ---- Failsafe checks
  if (s.env.gpsLost && s.mode !== 'stabilize') {
    s.mode = 'stabilize'
    s.failsafeActive = 'GPS LOST → STABILIZE'
    pushMav(s, 'WARN', 'GPS Glitch: 0 sats (NO FIX) → fallback STABILIZE')
  } else if (!s.env.gpsLost && s.failsafeActive === 'GPS LOST → STABILIZE') {
    s.failsafeActive = null
    pushMav(s, 'STATUSTEXT', 'GPS lock restored (14 sats · 3D FIX)')
  }

  if (!s.battFailsafeTripped && s.voltage <= s.params.BATT_LOW_VOLT && !s.env.gpsLost) {
    s.battFailsafeTripped = true
    s.mode = 'rtl'
    s.rtlPhase = 'climb'
    s.failsafeActive = `LOW BATT (${s.voltage.toFixed(1)}V) → RTL`
    pushMav(s, 'WARN', `Battery Failsafe (${s.voltage.toFixed(1)}V ≤ ${s.params.BATT_LOW_VOLT.toFixed(1)}V) → RTL`)
  }

  let desiredPitch = 0
  let desiredRoll = 0
  let desiredYawRate = input.yaw * 1.8
  let baseThrottle = clamp(input.throttle, 0, 1)

  const maxTilt = 0.36 // ~20.6° autopilot bank

  const flyTo = (tx: number, ty: number, tz: number, maxSpeed = s.params.WPNAV_SPEED, faceTarget = false) => {
    const dx = tx - s.x
    const dz = tz - s.z
    const dist = Math.hypot(dx, dz)

    const speed = Math.min(maxSpeed, dist * 1.4)
    const vxCmd = dist > 0.05 ? (dx / dist) * speed : 0
    const vzCmd = dist > 0.05 ? (dz / dist) * speed : 0

    const axWorld = clamp((vxCmd - s.vx) * 2.3, -4.6, 4.6)
    const azWorld = clamp((vzCmd - s.vz) * 2.3, -4.6, 4.6)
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
    const dist = flyTo(wp.x, wp.y, wp.z, s.params.WPNAV_SPEED, true)
    if (dist < 0.28 && Math.abs(wp.y - s.y) < 0.25) {
      pushMav(s, 'STATUSTEXT', `Mission: reached ${wp.label} (${wp.x.toFixed(1)}, ${wp.z.toFixed(1)}, ${wp.y.toFixed(1)}m)`)
      s.wpIndex = (s.wpIndex + 1) % s.waypoints.length
    }
  } else if (s.mode === 'rtl') {
    const homeDist = Math.hypot(s.x, s.z)
    const rtlAlt = s.params.RTL_ALT
    if (s.rtlPhase === 'climb') {
      const safeAlt = Math.max(s.y, rtlAlt)
      flyTo(s.x, safeAlt, s.z, 0.6, false)
      if (s.y >= rtlAlt - 0.15 || homeDist < 0.3) {
        s.rtlPhase = 'return'
        pushMav(s, 'STATUSTEXT', `RTL: returning home at ${rtlAlt.toFixed(1)}m`)
      }
    } else if (s.rtlPhase === 'return') {
      const d = flyTo(0, rtlAlt, 0, s.params.WPNAV_SPEED, true)
      if (d < 0.25) {
        s.rtlPhase = 'land'
        pushMav(s, 'STATUSTEXT', 'RTL: overhead home, descending to land')
      }
    } else {
      flyTo(0, 0, 0, 0.8, false)
      if (s.y <= 0.05 && Math.abs(s.vy) < 0.15) {
        s.y = 0
        s.armed = false
        s.mode = 'loiter'
        s.rtlPhase = 'climb'
        pushMav(s, 'STATUSTEXT', 'Landed safely — motors disarmed')
        return s
      }
    }
  } else if (s.mode === 'loiter') {
    const stickAlt = (input.throttle - 0.5) * 2
    if (Math.abs(stickAlt) > 0.12) s.targetY = clamp(s.targetY + stickAlt * 1.8 * dt, 0, MAX_ALT)

    if (Math.abs(input.pitch) > 0.05 || Math.abs(input.roll) > 0.05) {
      const cy = Math.cos(s.yaw)
      const sy = Math.sin(s.yaw)
      const worldDx = (input.pitch * cy + input.roll * sy) * s.params.WPNAV_SPEED * dt
      const worldDz = (-input.pitch * sy + input.roll * cy) * s.params.WPNAV_SPEED * dt
      s.targetX = clamp(s.targetX + worldDx, -ARENA_R, ARENA_R)
      s.targetZ = clamp(s.targetZ + worldDz, -ARENA_R, ARENA_R)
    }
    flyTo(s.targetX, s.targetY, s.targetZ, s.params.WPNAV_SPEED, false)
  } else {
    desiredPitch = input.pitch * maxTilt
    desiredRoll = input.roll * maxTilt
  }

  // Attitude PID using live ArduPilot parameters
  const kp = s.params.ATC_ANG_RLL_P
  const kd = s.params.ATC_RAT_D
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

  // Simulated wind + gusts when airborne
  let windAx = 0
  let windAz = 0
  if (s.y > 0.08 && s.env.windSpeed > 0.05) {
    const gust = 1 + 0.35 * Math.sin(s.flightTime * 2.1) + 0.2 * Math.cos(s.flightTime * 4.7)
    const wRad = (s.env.windDirDeg * Math.PI) / 180
    windAx = Math.cos(wRad) * s.env.windSpeed * gust * 0.65
    windAz = Math.sin(wRad) * s.env.windSpeed * gust * 0.65
  }

  s.vx += (ax + windAx - s.vx * 1.35) * dt
  s.vy += (ay - s.vy * 0.72) * dt
  s.vz += (az + windAz - s.vz * 1.35) * dt

  s.x = clamp(s.x + s.vx * dt, -ARENA_R, ARENA_R)
  s.y = clamp(s.y + s.vy * dt, 0, MAX_ALT)
  s.z = clamp(s.z + s.vz * dt, -ARENA_R, ARENA_R)

  if (s.y <= 0) {
    s.y = 0
    if (s.vy < 0) s.vy = 0
    s.vx *= 0.84
    s.vz *= 0.84
  }

  s.currentA = 1.2 + avgMotor * 24.5
  s.batteryPct = Math.max(0, s.batteryPct - (0.025 + avgMotor * 0.14) * dt)
  s.voltage = 10.6 + (s.batteryPct / 100) * 2.0 - avgMotor * 0.25

  return s
}
