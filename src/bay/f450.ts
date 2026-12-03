// Full-size F450 Autonomous GPS Quadcopter (Pixhawk + ArduPilot/PX4 class).
// x = forward, y = up, z = right.

export interface F450PartDef {
  id: string
  name: string
  voltage: string
  description: string
  pins: { name: string; desc: string }[]
  explode: [number, number, number]
  step: string
}

export const F450_PARTS: F450PartDef[] = [
  {
    id: 'pdb',
    name: 'F450 Power Distribution Plate',
    voltage: '11.1V (3S LiPo)',
    description: 'Fiberglass bottom plate with integrated copper power rails to distribute 3S LiPo current to all four 30A ESCs.',
    pins: [
      { name: 'BAT + / −', desc: 'XT60 input from Power Module' },
      { name: 'ESC 1–4', desc: '4× high-current +/− solder pads' },
    ],
    explode: [0, -0.95, 0],
    step: 'Tin the four pairs of ESC power pads and the main battery pads on the F450 bottom PDB plate before bolting on the arms.',
  },
  {
    id: 'arms',
    name: '4× F450 Nylon-Glass Arms',
    voltage: 'Mechanical',
    description: '450 mm wheelbase flamewheel arms: two front orientation arms and two rear arms for visual heading clarity.',
    pins: [],
    explode: [0, -0.35, 0],
    step: 'Bolt the two front arms and two rear arms to the bottom PDB plate with M2.5 screws and threadlocker.',
  },
  {
    id: 'gear',
    name: 'Tall Landing Skids',
    voltage: 'Mechanical',
    description: 'Wide high-clearance landing gear protecting the underslung 3S LiPo battery and optional camera gimbal on touchdown.',
    pins: [],
    explode: [0, -1.6, 0],
    step: 'Attach the tall landing skids under the frame arms so the bottom deck sits well clear of grass or uneven ground.',
  },
  {
    id: 'motors',
    name: '4× 2212 920KV Brushless Motors',
    voltage: '11.1V (3-phase AC)',
    description: 'High-torque 920KV brushless outrunners driving 10-inch propellers (~850 g thrust per motor on 3S LiPo).',
    pins: [
      { name: 'U / V / W', desc: '3-phase bullet connectors to 30A ESC (swap any 2 to reverse)' },
    ],
    explode: [0, 0.25, 0],
    step: 'Mount the four 2212 920KV motors at the arm tips: per the ArduPilot Quad-X table motors 1 (front-right) & 2 (rear-left) spin CCW and 3 (front-left) & 4 (rear-right) spin CW, checking screw length so they never touch stator windings.',
  },
  {
    id: 'escs',
    name: '4× 30A BLHeli_S ESCs',
    voltage: '11.1V in / 3-phase out',
    description: '30-amp brushless Electronic Speed Controllers converting Pixhawk PWM/DShot signals into 3-phase motor drive.',
    pins: [
      { name: 'MAIN 1–4', desc: 'Signal + GND to Pixhawk MAIN OUT 1–4' },
      { name: 'VBAT', desc: 'Soldered to F450 PDB power pads' },
    ],
    explode: [0, -0.7, 0],
    step: 'Solder all four 30A ESCs to the PDB pads, zip-tie them cleanly under each arm for prop-wash cooling, and route signal leads to the centre.',
  },
  {
    id: 'top',
    name: 'F450 Top Plate',
    voltage: 'Mechanical',
    description: 'Upper structural deck stiffening the frame and providing a clean mounting surface for Pixhawk, GPS mast, and radio.',
    pins: [],
    explode: [0, 0.85, 0],
    step: 'Bolt the top plate onto the four arms once all ESC power wiring and motor bullet connectors are tested.',
  },
  {
    id: 'pixhawk',
    name: 'Pixhawk 2.4.8 Flight Controller',
    voltage: '5.3V (via Power Module)',
    description: '32-bit STM32F427 autopilot running ArduPilot or PX4 with redundant IMUs, barometer, microSD blackbox, and MAVLink.',
    pins: [
      { name: 'MAIN 1–4', desc: 'ESC 1 (FR CCW), ESC 2 (RL CCW), ESC 3 (FL CW), ESC 4 (RR CW)' },
      { name: 'GPS / I2C', desc: 'M8N GPS UART + external compass I²C' },
      { name: 'TELEM 1', desc: 'SiK 915/433 MHz MAVLink radio' },
      { name: 'POWER', desc: '6-pin DF13 from Power Module' },
    ],
    explode: [0, 1.45, 0],
    step: 'Mount Pixhawk on anti-vibration foam at the exact centre of gravity with the forward arrow pointing to the nose (+X).',
  },
  {
    id: 'power',
    name: 'XT60 Power Module + Current Sensor',
    voltage: '11.1V → 5.3V / 3A BEC',
    description: 'Regulates clean 5.3V power to Pixhawk while measuring real-time pack voltage and current draw (amps) for battery failsafes.',
    pins: [
      { name: 'XT60 IN/OUT', desc: 'Inline between 3S LiPo and F450 PDB' },
      { name: 'DF13 6-pin', desc: '5.3V, GND, V_SENSE, I_SENSE → Pixhawk POWER' },
    ],
    explode: [-1.25, 0.65, 0],
    step: 'Connect the Power Module inline between the battery XT60 and the PDB, and plug its 6-pin cable into Pixhawk POWER.',
  },
  {
    id: 'gps',
    name: 'M8N GPS + External Compass Mast',
    voltage: '5V (UART + I²C)',
    description: 'u-blox M8N GNSS receiver + HMC5883L magnetometer elevated on a folding mast away from high-current ESC magnetic interference.',
    pins: [
      { name: 'GPS 6-pin', desc: '5V, TX, RX, GND → Pixhawk GPS port' },
      { name: 'I2C 4-pin', desc: 'SDA, SCL → Pixhawk I2C port' },
    ],
    explode: [0, 2.35, 0],
    step: 'Bolt the GPS mast to the top plate with the puck arrow aligned straight forward (+X) and calibrate compasses in ArduPilot/PX4.',
  },
  {
    id: 'telem',
    name: 'SiK Telemetry Radio (MAVLink)',
    voltage: '5V (UART 57600 baud)',
    description: 'Long-range 433/915 MHz bidirectional MAVLink transceiver streaming live attitude, GPS position, and waypoint missions to the ground station.',
    pins: [
      { name: 'TELEM 1', desc: '5V, TX, RX, CTS, RTS, GND → Pixhawk TELEM1' },
    ],
    explode: [0.95, 1.55, -0.95],
    step: 'Mount the telemetry radio on a rear standoff with the antenna vertical and plug it into Pixhawk TELEM1.',
  },
  {
    id: 'battery',
    name: '3S 11.1V 2200 mAh 35C LiPo',
    voltage: '11.1V nominal (12.6V full)',
    description: 'High-discharge 3-cell LiPo pack delivering ~12–15 minutes of autonomous waypoint flight with RTL low-voltage failsafe.',
    pins: [
      { name: 'XT60', desc: 'Main power plug to Power Module' },
      { name: 'JST-XH 4-pin', desc: '3S balance charging lead' },
    ],
    explode: [0, -1.25, 0],
    step: 'Strap the 3S LiPo centered under the bottom plate with dual Velcro straps so the CG sits directly under Pixhawk.',
  },
  {
    id: 'props',
    name: '4× 1045 (10-inch) Propellers',
    voltage: 'Mechanical',
    description: 'Balanced 10×4.5 inch propellers (2× CW, 2× CCW) providing quiet, efficient lift for heavy autonomous payloads.',
    pins: [],
    explode: [0, 1.3, 0],
    step: 'Install 1045 propellers ONLY AFTER ESC calibration and motor-direction checks are verified without props.',
  },
]
