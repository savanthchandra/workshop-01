// Cables for the three 3D models: what plugs into what, and the path each cable takes.
// Paths are in each model's own coordinates (x = forward, y = up, z = side), assembled position.
// When the model explodes, each end of a cable moves with its part and the cable fades out.

export type V3 = [number, number, number]

export interface Cable {
  /** part the cable starts at (its end moves with this part when exploded) */
  from: string
  /** part the cable ends at */
  to: string
  label: string
  /** one colour per wire; several wires run side by side */
  colors: string[]
  /** wire thickness */
  r: number
  points: V3[]
}

export interface WireStep {
  id: string
  name: string
  step: string
  cables: Cable[]
}

// wire colours (bright enough to read on the dark hologram)
export const WIRE = {
  red: '#ff4d5e',
  black: '#5f7080',
  orange: '#ffb547',
  yellow: '#ffe066',
  green: '#3dffa8',
  blue: '#4da6ff',
  purple: '#b46bff',
  white: '#e6f2fa',
  brown: '#b07a4a',
}
const { red, black, orange, yellow, green, blue, purple, white, brown } = WIRE
const SERVO = [brown, red, orange] // GND, +, signal

// ---------------------------------------------------------------- PiCar-B rover

// Motor HAT terminal / header spots on the simple model
const HAT_SERVO: V3[] = [
  [-0.08, 1.42, 0.19],
  [-0.12, 1.42, 0.19],
  [-0.16, 1.42, 0.19],
]

export const ROVER_WIRING: WireStep[] = [
  {
    id: 'w-power',
    name: 'Wire: battery → HAT power',
    step: 'Run the battery holder leads up through the plate into the Motor HAT power terminal: red to +, black to −. Keep the switch OFF and the cells out while you wire. The HAT powers the Pi through the 40-pin header, so the Pi needs no USB cable.',
    cables: [
      {
        from: 'battery',
        to: 'hat',
        label: 'Battery + / − → HAT power in',
        colors: [red, black],
        r: 0.014,
        points: [
          [-0.62, 0.74, -0.18],
          [-0.78, 0.82, -0.32],
          [-0.8, 1.0, -0.4],
          [-0.74, 1.22, -0.34],
          [-0.64, 1.5, -0.28],
          [-0.615, 1.41, -0.2],
        ],
      },
    ],
  },
  {
    id: 'w-motor',
    name: 'Wire: drive motor → HAT',
    step: 'Route the gear motor leads forward between the rear wheels and up to the HAT motor terminal. If the rover later drives backwards when told to go forward, swap these two wires.',
    cables: [
      {
        from: 'motor',
        to: 'hat',
        label: 'Gear motor → HAT motor output',
        colors: [yellow, blue],
        r: 0.012,
        points: [
          [-0.72, 0.45, 0.3],
          [-0.42, 0.48, 0.45],
          [-0.3, 0.64, 0.62],
          [-0.3, 0.95, 0.62],
          [-0.34, 1.18, 0.46],
          [-0.46, 1.48, 0.08],
          [-0.475, 1.41, -0.2],
        ],
      },
    ],
  },
  {
    id: 'w-servos',
    name: 'Wire: servos → HAT',
    step: 'Plug the steering, pan and tilt servo leads into the HAT servo header: brown = GND, red = +, orange = signal. Which numbered port each servo uses is set in the Adeept code, so check the manual for the exact port numbers.',
    cables: [
      {
        from: 'steer',
        to: 'hat',
        label: 'Steering servo → servo header',
        colors: SERVO,
        r: 0.007,
        points: [
          [0.72, 0.72, 0.1],
          [0.55, 0.78, 0.32],
          [0.45, 0.95, 0.56],
          [0.35, 1.16, 0.46],
          [0.1, 1.46, 0.28],
          HAT_SERVO[0],
        ],
      },
      {
        from: 'pan',
        to: 'hat',
        label: 'Pan servo → servo header',
        colors: SERVO,
        r: 0.007,
        points: [
          [0.6, 1.16, 0.1],
          [0.4, 1.22, 0.2],
          [0.15, 1.44, 0.22],
          HAT_SERVO[1],
        ],
      },
      {
        from: 'tilt',
        to: 'hat',
        label: 'Tilt servo → servo header',
        colors: SERVO,
        r: 0.007,
        points: [
          [0.62, 1.5, 0.1],
          [0.55, 1.4, 0.16],
          [0.3, 1.47, 0.24],
          HAT_SERVO[2],
        ],
      },
    ],
  },
  {
    id: 'w-sensors',
    name: 'Wire: sensors → HAT',
    step: 'Connect the 3-channel line tracker (under the nose) and the ultrasonic sensor (in the head) to their HAT ports. Leave some slack in the ultrasonic lead so the head can pan and tilt freely.',
    cables: [
      {
        from: 'line',
        to: 'hat',
        label: 'Line tracker → HAT tracking port',
        colors: [red, black, green],
        r: 0.006,
        points: [
          [1.1, 0.5, 0.28],
          [0.8, 0.5, 0.4],
          [0.45, 0.52, 0.5],
          [0.42, 0.66, 0.62],
          [0.4, 0.95, 0.62],
          [0.3, 1.16, 0.5],
          [0.02, 1.42, 0.3],
          [-0.02, 1.37, 0.25],
        ],
      },
      {
        from: 'ultra',
        to: 'hat',
        label: 'Ultrasonic → HAT ultrasonic port',
        colors: [red, black, purple, blue],
        r: 0.0055,
        points: [
          [0.88, 1.58, -0.25],
          [0.74, 1.45, -0.26],
          [0.4, 1.32, -0.2],
          [0.06, 1.43, -0.16],
          [-0.02, 1.37, -0.14],
        ],
      },
    ],
  },
  {
    id: 'w-camera',
    name: 'Wire: camera ribbon → Pi',
    step: 'Feed the camera ribbon down from the head, through the slot in the HAT and into the Pi CSI port (blue side facing the USB ports). Never fold it sharply.',
    cables: [
      {
        from: 'camera',
        to: 'pi',
        label: 'Pi Camera ribbon → CSI port',
        colors: [white],
        r: 0.013,
        points: [
          [0.86, 1.8, 0],
          [0.74, 1.7, 0],
          [0.55, 1.42, 0],
          [0.2, 1.25, -0.05],
          [-0.1, 1.22, -0.05],
          [-0.33, 1.18, -0.05],
        ],
      },
    ],
  },
  {
    id: 'w-lights',
    name: 'Wire: lights → HAT',
    step: 'Connect the two rear RGB LED modules and the WS2812 strip to the HAT. The four WS2812 LEDs are chained: each DOUT goes to the next one\'s DIN.',
    cables: [
      {
        from: 'leds',
        to: 'hat',
        label: 'Right RGB LED → HAT',
        colors: [red, green, blue, black],
        r: 0.005,
        points: [
          [-1.04, 1.12, 0.38],
          [-0.92, 1.26, 0.33],
          [-0.76, 1.42, 0.24],
          [-0.7, 1.36, 0.22],
        ],
      },
      {
        from: 'leds',
        to: 'hat',
        label: 'Left RGB LED → HAT',
        colors: [red, green, blue, black],
        r: 0.005,
        points: [
          [-1.04, 1.12, -0.38],
          [-0.92, 1.26, -0.3],
          [-0.8, 1.42, -0.02],
          [-0.76, 1.36, 0.04],
        ],
      },
      {
        from: 'ws',
        to: 'hat',
        label: 'WS2812 strip → HAT',
        colors: [red, black, green],
        r: 0.006,
        points: [
          [-0.65, 1.02, 0.58],
          [-0.8, 1.1, 0.5],
          [-0.74, 1.3, 0.32],
          [-0.62, 1.36, 0.24],
        ],
      },
      ...[-0.6, -0.2, 0.2].map(
        (x): Cable => ({
          from: 'ws',
          to: 'ws',
          label: 'WS2812 DOUT → next DIN',
          colors: [green],
          r: 0.005,
          points: [
            [x + 0.05, 1.02, 0.585],
            [x + 0.2, 1.05, 0.6],
            [x + 0.35, 1.02, 0.585],
          ],
        }),
      ),
    ],
  },
]

// ---------------------------------------------------------------- ESP32 mini drone

// motor pods in the drone model: M1 FL, M2 FR, M3 RL, M4 RR
const DRONE_MOTORS: { x: number; z: number; name: string; cw: boolean; gpio: number }[] = [
  { x: 0.95, z: -0.95, name: 'M1 (FL)', cw: true, gpio: 12 },
  { x: 0.95, z: 0.95, name: 'M2 (FR)', cw: false, gpio: 13 },
  { x: -0.95, z: -0.95, name: 'M3 (RL)', cw: false, gpio: 14 },
  { x: -0.95, z: 0.95, name: 'M4 (RR)', cw: true, gpio: 15 },
]
const I2C = [red, black, green, purple] // 3V3, GND, SDA, SCL

export const DRONE_WIRING: WireStep[] = [
  {
    id: 'w-power',
    name: 'Wire: LiPo → driver board',
    step: 'Bring the LiPo JST-PH lead up past the deck to the MOSFET board VBAT/GND pads: red to VBAT, black to GND. Double-check polarity, because reversing a LiPo kills the board instantly. Leave it unplugged for now.',
    cables: [
      {
        from: 'battery',
        to: 'mosfets',
        label: 'JST-PH + / − → VBAT / GND',
        colors: [red, black],
        r: 0.011,
        points: [
          [-0.44, 0.3, 0.12],
          [-0.56, 0.36, 0.15],
          [-0.58, 0.52, 0.15],
          [-0.44, 0.585, 0.12],
          [-0.36, 0.575, 0.12],
        ],
      },
    ],
  },
  {
    id: 'w-motors',
    name: 'Wire: motors → driver board',
    step: 'Run each motor lead along its arm to its MOSFET output and solder it. CW motors (M1, M4) have red/blue leads and CCW motors (M2, M3) have black/white. Swapping a pair reverses that motor.',
    cables: DRONE_MOTORS.map(({ x, z, name, cw }) => ({
      from: 'motors',
      to: 'mosfets',
      label: `${name} → MOSFET output`,
      colors: cw ? [red, blue] : [black, white],
      r: 0.008,
      points: [
        [x * 0.86, 0.32, z * 0.86],
        [x * 0.8, 0.45, z * 0.8],
        [x * 0.7, 0.53, z * 0.7],
        [x * 0.45, 0.54, z * 0.45],
        [x * 0.3, 0.58, z * 0.3],
      ] as V3[],
    })),
  },
  {
    id: 'w-pwm',
    name: 'Wire: ESP32 PWM → MOSFET gates',
    step: 'Connect ESP32 GPIO 12, 13, 14 and 15 to MOSFET gates G1–G4 (M1–M4). These carry the 20 kHz PWM that sets each motor speed.',
    cables: DRONE_MOTORS.map(({ x, z, name, gpio }) => {
      const sx = Math.sign(x)
      const sz = Math.sign(z)
      return {
        from: 'esp32',
        to: 'mosfets',
        label: `GPIO ${gpio} → gate ${name.slice(0, 2)}`,
        colors: [orange],
        r: 0.006,
        points: [
          [0.12 * sx, 0.68, 0.28 * sz],
          [0.2 * sx, 0.67, 0.37 * sz],
          [0.24 * sx, 0.6, 0.3 * sz],
        ] as V3[],
      }
    }),
  },
  {
    id: 'w-i2c',
    name: 'Wire: I²C sensors',
    step: 'Chain the MPU6050 and BMP280 on one I²C bus: 3V3, GND, SDA → GPIO 21 and SCL → GPIO 22. They have different addresses (0x68 and 0x76), so they can share the same two wires.',
    cables: [
      {
        from: 'esp32',
        to: 'imu',
        label: 'ESP32 I²C → MPU6050',
        colors: I2C,
        r: 0.005,
        points: [
          [0.36, 0.7, 0.27],
          [0.38, 0.77, 0.3],
          [0.3, 0.83, 0.27],
          [0.28, 0.83, 0.22],
        ],
      },
      {
        from: 'imu',
        to: 'baro',
        label: 'MPU6050 → BMP280 (same bus)',
        colors: I2C,
        r: 0.005,
        points: [
          [0.06, 0.83, 0.06],
          [0.0, 0.89, 0.0],
          [-0.08, 0.83, -0.08],
        ],
      },
    ],
  },
  {
    id: 'w-front',
    name: 'Wire: camera + nav LEDs',
    step: 'Plug the camera lead into the ESP32 and wire the green nose LEDs to GPIO 2 and the red tail LEDs to GPIO 5, each through a 220 Ω resistor.',
    cables: [
      {
        from: 'camera',
        to: 'esp32',
        label: 'Camera → ESP32',
        colors: [white],
        r: 0.01,
        points: [
          [0.52, 0.64, -0.06],
          [0.47, 0.73, -0.12],
          [0.38, 0.72, -0.14],
        ],
      },
      ...([
        [0.48, -0.22, green],
        [0.48, 0.22, green],
        [-0.48, -0.22, red],
        [-0.48, 0.22, red],
      ] as [number, number, string][]).map(
        ([x, z, c]): Cable => ({
          from: 'leds',
          to: 'esp32',
          label: x > 0 ? 'Front LED → GPIO 2' : 'Rear LED → GPIO 5',
          colors: [c, black],
          r: 0.005,
          points: [
            [x, 0.5, z],
            [x * 0.96, 0.6, z * 1.2],
            [x * 0.75, 0.69, z * 1.15],
          ],
        }),
      ),
    ],
  },
]

// ---------------------------------------------------------------- F450 GPS drone

// arm tips in the F450 model (index order there) and the ArduPilot Quad-X output each one uses
const F450_ARMS: { x: number; z: number; pos: string; main: number }[] = [
  { x: 1.35, z: -1.35, pos: 'front-left', main: 3 },
  { x: 1.35, z: 1.35, pos: 'front-right', main: 1 },
  { x: -1.35, z: -1.35, pos: 'rear-left', main: 2 },
  { x: -1.35, z: 1.35, pos: 'rear-right', main: 4 },
]

export const F450_WIRING: WireStep[] = [
  {
    id: 'w-power',
    name: 'Wire: LiPo → power module → PDB',
    step: 'Plug the 3S LiPo XT60 into the power module input and its output into the PDB battery pads. All the current for the four motors flows through these thick red/black leads.',
    cables: [
      {
        from: 'battery',
        to: 'power',
        label: '3S LiPo XT60 → power module IN',
        colors: [red, black],
        r: 0.022,
        points: [
          [-0.53, 0.6, 0.08],
          [-0.66, 0.62, 0.12],
          [-0.69, 0.78, 0.2],
          [-0.65, 0.88, 0.24],
          [-0.62, 0.88, 0.24],
        ],
      },
      {
        from: 'power',
        to: 'pdb',
        label: 'Power module OUT → PDB BAT + / −',
        colors: [red, black],
        r: 0.02,
        points: [
          [-0.28, 0.87, 0.3],
          [-0.15, 0.85, 0.34],
          [-0.05, 0.8, 0.3],
          [0.0, 0.79, 0.25],
        ],
      },
    ],
  },
  {
    id: 'w-escs',
    name: 'Wire: PDB → ESCs',
    step: 'Solder each ESC\'s red/black power leads to a pair of PDB pads (red to +). Check with a multimeter that + and − aren\'t shorted before plugging in any battery.',
    cables: F450_ARMS.map(({ x, z, pos }) => ({
      from: 'pdb',
      to: 'escs',
      label: `PDB → ${pos} ESC power`,
      colors: [red, black],
      r: 0.015,
      points: [
        [x * 0.36, 0.785, z * 0.36],
        [x * 0.42, 0.795, z * 0.42],
        [x * 0.47, 0.74, z * 0.47],
      ] as V3[],
    })),
  },
  {
    id: 'w-phases',
    name: 'Wire: ESCs → motors',
    step: 'Join the three motor wires (U/V/W) to the ESC with bullet connectors. Order doesn\'t matter yet: if a motor spins the wrong way during the motor test, swap any two of its three wires.',
    cables: F450_ARMS.map(({ x, z, pos }) => ({
      from: 'escs',
      to: 'motors',
      label: `${pos} ESC → motor U/V/W`,
      colors: [blue, yellow, black],
      r: 0.012,
      points: [
        [x * 0.76, 0.72, z * 0.76],
        [x * 0.84, 0.77, z * 0.84],
        [x * 0.91, 0.85, z * 0.91],
      ] as V3[],
    })),
  },
  {
    id: 'w-signal',
    name: 'Wire: ESC signals → Pixhawk MAIN',
    step: 'Plug each ESC signal lead into Pixhawk MAIN OUT using the ArduPilot Quad-X order: 1 = front-right, 2 = rear-left, 3 = front-left, 4 = rear-right. Signal pin on top, ground at the bottom. Getting this order wrong makes the drone flip on takeoff.',
    cables: F450_ARMS.map(({ x, z, pos, main }) => {
      const zEnd = (main - 2.5) * 0.05
      return {
        from: 'escs',
        to: 'pixhawk',
        label: `${pos} ESC → MAIN ${main}`,
        colors: [yellow, black],
        r: 0.012,
        points: [
          [x * 0.5, 0.73, z * 0.5],
          [x * 0.5, 0.95, z * 0.5],
          [x * 0.45, 1.12, z * 0.45],
          [0.0, 1.17, z * 0.3],
          [-0.5, 1.2, zEnd * 2],
          [-0.38, 1.19, zEnd],
        ] as V3[],
      }
    }),
  },
  {
    id: 'w-fc',
    name: 'Wire: Pixhawk power, GPS + telemetry',
    step: 'Plug the power module\'s 6-pin lead into Pixhawk POWER, the GPS 6-pin and compass 4-pin leads into GPS and I2C, and the telemetry radio into TELEM 1. Click every connector fully home, because a loose GPS plug means no position fix.',
    cables: [
      {
        from: 'power',
        to: 'pixhawk',
        label: 'Power module 6-pin → POWER',
        colors: [red, black, purple],
        r: 0.012,
        points: [
          [-0.5, 0.93, 0.33],
          [-0.6, 1.0, 0.37],
          [-0.55, 1.12, 0.3],
          [-0.37, 1.16, 0.18],
        ],
      },
      {
        from: 'gps',
        to: 'pixhawk',
        label: 'GPS 6-pin + compass I²C → GPS / I2C',
        colors: [green, purple],
        r: 0.01,
        points: [
          [0.29, 1.69, -0.2],
          [0.29, 1.45, -0.2],
          [0.29, 1.28, -0.19],
          [0.24, 1.25, -0.14],
        ],
      },
      {
        from: 'telem',
        to: 'pixhawk',
        label: 'SiK radio → TELEM 1',
        colors: [green],
        r: 0.011,
        points: [
          [-0.3, 1.18, -0.34],
          [-0.28, 1.3, -0.3],
          [-0.25, 1.25, -0.2],
        ],
      },
    ],
  },
]
