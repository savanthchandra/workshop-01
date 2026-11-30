// ESP32 Mini Drone (1S brushed/micro quadcopter) broken into inspectable & buildable parts.
// x = forward, y = up, z = right. Units ≈ 10 cm.

export interface DronePartDef {
  id: string
  name: string
  voltage: string
  description: string
  pins: { name: string; desc: string }[]
  /** direction (and distance) the part moves when the drone is exploded */
  explode: [number, number, number]
  /** suggested assembly step text */
  step: string
}

export const DRONE_PARTS: DronePartDef[] = [
  {
    id: 'frame',
    name: 'X-Frame micro chassis',
    voltage: 'Mechanical',
    description: 'Lightweight 110 mm diagonal X-frame with four motor mounts and central flight-controller deck.',
    pins: [],
    explode: [0, -0.9, 0],
    step: 'Inspect the X-frame arms for cracks and mark the front two arms so orientation stays obvious during wiring.',
  },
  {
    id: 'motors',
    name: '4× 8520 coreless motors',
    voltage: '3.7V DC',
    description: 'High-RPM 8.5 × 20 mm brushed motors: two clockwise (M1, M4) and two counter-clockwise (M2, M3) to cancel torque.',
    pins: [
      { name: 'M1 (FL)', desc: 'CW · Red/Blue leads → GPIO 12' },
      { name: 'M2 (FR)', desc: 'CCW · Black/White leads → GPIO 13' },
      { name: 'M3 (RL)', desc: 'CCW · Black/White leads → GPIO 14' },
      { name: 'M4 (RR)', desc: 'CW · Red/Blue leads → GPIO 15' },
    ],
    explode: [0, -0.35, 0],
    step: 'Press-fit the four 8520 motors into the arm pods: CW motors diagonally on front-left & rear-right, CCW on front-right & rear-left.',
  },
  {
    id: 'mosfets',
    name: '4× SI2302 MOSFET driver board',
    voltage: '3.3V logic / 3.7V load',
    description: 'Low-side N-channel MOSFET power stage with 1N5819 flyback diodes and 10 kΩ pull-downs so ESP32 PWM safely drives 2 A+ per motor.',
    pins: [
      { name: 'G1–G4', desc: '3.3V PWM gates (20 kHz LEDC)' },
      { name: 'VBAT', desc: 'Direct 1S LiPo +3.7V rail' },
      { name: 'GND', desc: 'Common power & logic ground' },
    ],
    explode: [0, 0.35, 0],
    step: 'Mount the MOSFET driver board on the lower deck and solder the four motor leads + flyback diodes across each output.',
  },
  {
    id: 'esp32',
    name: 'ESP32-WROOM-32 flight controller',
    voltage: '3.3V (via LDO)',
    description: 'Dual-core 240 MHz microcontroller running a 500 Hz PID stabilization loop on Core 1 and Wi-Fi / ESP-NOW telemetry on Core 0.',
    pins: [
      { name: 'GPIO 12–15', desc: '4× LEDC PWM motor outputs' },
      { name: 'GPIO 21 / 22', desc: 'I²C SDA / SCL (IMU + Baro)' },
      { name: '3V3 / GND', desc: 'Regulated 3.3V logic power' },
    ],
    explode: [0, 1.15, 0],
    step: 'Mount the ESP32 centered on vibration-damping foam pads with the antenna facing the rear and connect PWM pins to the MOSFET gates.',
  },
  {
    id: 'imu',
    name: 'MPU6050 6-axis IMU',
    voltage: '3.3V (I²C 0x68)',
    description: '3-axis gyroscope + 3-axis accelerometer providing real-time roll, pitch, and yaw angular rates for the PID flight controller.',
    pins: [
      { name: 'VCC / GND', desc: '3.3V power & ground' },
      { name: 'SDA / SCL', desc: 'ESP32 GPIO 21 / 22 (400 kHz I²C)' },
      { name: 'INT', desc: 'Data-ready interrupt → GPIO 4' },
    ],
    explode: [0.6, 1.75, 0.5],
    step: 'Align the MPU6050 arrow with the nose (+X) at the exact centre of gravity and keep it flat so hover calibration is accurate.',
  },
  {
    id: 'baro',
    name: 'BMP280 barometer',
    voltage: '3.3V (I²C 0x76)',
    description: 'Precision barometric pressure sensor used in ALT HOLD mode to measure vertical climb rate and lock hover altitude.',
    pins: [
      { name: 'VCC / GND', desc: '3.3V power & ground' },
      { name: 'SDA / SCL', desc: 'Shared I²C bus (GPIO 21 / 22)' },
    ],
    explode: [-0.6, 1.75, -0.5],
    step: 'Attach the BMP280 beside the IMU and cover its tiny pressure port with breathable open-cell foam to block prop wash.',
  },
  {
    id: 'camera',
    name: 'Micro FPV camera',
    voltage: '3.3V',
    description: 'Forward-facing micro camera module mounted at a 10° tilt on the nose for first-person flight telemetry.',
    pins: [
      { name: '3V3 / GND', desc: 'Filtered 3.3V supply' },
      { name: 'CAM', desc: 'Parallel / UART stream to ESP32' },
    ],
    explode: [1.55, 0.7, 0],
    step: 'Clip the micro camera into the nose mount with a slight upward tilt and keep its ribbon clear of the front propellers.',
  },
  {
    id: 'leds',
    name: 'Navigation LEDs (Front/Rear)',
    voltage: '3.3V',
    description: 'Green forward orientation LEDs and red tail status LEDs for line-of-sight flying and armed/low-battery alerts.',
    pins: [
      { name: 'LED_F', desc: 'Front green pair → GPIO 2' },
      { name: 'LED_R', desc: 'Rear red pair → GPIO 5' },
    ],
    explode: [-1.4, 0.55, 0],
    step: 'Wire green LEDs at the nose and red LEDs at the tail with 220 Ω current-limiting resistors.',
  },
  {
    id: 'battery',
    name: '3.7V 600 mAh 1S LiPo',
    voltage: '3.7V nominal (4.2V full)',
    description: 'High-discharge 25C single-cell LiPo battery strapped under the centre of gravity, giving ~6–8 minutes of hover.',
    pins: [
      { name: 'JST-PH +', desc: 'Red +3.7V to MOSFET VBAT & LDO' },
      { name: 'JST-PH −', desc: 'Black ground' },
    ],
    explode: [0, -1.65, 0],
    step: 'Strap the 1S LiPo underneath the centre deck so the drone balances evenly across all four arms. Leave unplugged until prop check.',
  },
  {
    id: 'props',
    name: '4× 55 mm propellers',
    voltage: 'Mechanical',
    description: 'Matched 2× CW and 2× CCW high-efficiency micro props generating ~160 g total thrust at full throttle.',
    pins: [],
    explode: [0, 1.35, 0],
    step: 'Install propellers LAST: match each prop blade pitch to its motor spin direction so all four blow air downward.',
  },
]
