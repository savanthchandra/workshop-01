import type { Category, Part, Pin } from '../types'

// Pin presets for the common module layouts in sensor kits
const P = (...pairs: [string, string][]): Pin[] => pairs.map(([name, desc]) => ({ name, desc }))
const SIG3 = P(['S', 'Signal'], ['+', 'VCC 5V'], ['-', 'GND'])
const DIG_ANA = P(['AO', 'Analog out'], ['GND', 'Ground'], ['+', 'VCC 5V'], ['DO', 'Digital out (threshold set by pot)'])
const DIG3 = P(['DO', 'Digital out'], ['VCC', '3.3–5V'], ['GND', 'Ground'])

const KIT = '45-in-1'
const ROVER = 'PiCar-B'

let n = 0
const s = (
  name: string,
  category: Category,
  pins: Pin[],
  description: string,
  voltage = '5V',
  usedIn: string[] = [],
): Part => ({
  id: `k${String(++n).padStart(2, '0')}`,
  name,
  kit: KIT,
  category,
  pins,
  voltage,
  description,
  status: 'untested',
  notes: '',
  usedIn,
  verify: true,
})

// Typical 45-in-1 Arduino sensor kit contents. Kits differ by brand:
// check each card against the real module and edit or delete as needed.
const sensorKit: Part[] = [
  s('RGB LED', 'output', P(['R', 'Red (PWM)'], ['G', 'Green (PWM)'], ['B', 'Blue (PWM)'], ['-', 'GND']), 'Three LEDs in one package. Mix colours with analogWrite() on each leg.', '5V', ['IR colour remote']),
  s('SMD RGB LED', 'output', P(['R', 'Red (PWM)'], ['G', 'Green (PWM)'], ['B', 'Blue (PWM)'], ['-', 'GND']), 'Surface-mount RGB LED module, brighter and flatter than the 5 mm one.'),
  s('Two-colour LED (5 mm)', 'output', P(['R', 'Red'], ['G', 'Green'], ['-', 'GND']), 'Red/green LED pair in one bulb, good for status lights.'),
  s('Mini two-colour LED', 'output', P(['R', 'Red'], ['G', 'Green'], ['-', 'GND']), '3 mm red/green LED module.'),
  s('7-colour flash LED', 'output', SIG3, 'LED with a built-in chip that cycles colours by itself when powered.'),
  s('Laser emitter', 'output', SIG3, 'Small red laser diode. Never point it at eyes.'),
  s('Active buzzer', 'output', SIG3, 'Beeps at a fixed tone when the signal pin is HIGH. No code tricks needed.', '5V'),
  s('Passive buzzer', 'output', SIG3, 'Plays any frequency with tone(). Makes melodies and parking-sensor beeps.', '5V', ['Parking sensor']),
  s('Relay module', 'output', P(['S', 'Control signal'], ['+', 'VCC 5V'], ['-', 'GND'], ['COM/NO/NC', 'Switched contacts']), 'Lets the Arduino switch a separate circuit. Do NOT connect mains 230 V while learning.'),
  s('Push button', 'input', SIG3, 'Momentary switch. Read it with digitalRead(); watch out for bounce.'),
  s('Joystick', 'input', P(['GND', 'Ground'], ['+5V', 'VCC'], ['VRx', 'X axis (analog)'], ['VRy', 'Y axis (analog)'], ['SW', 'Press button']), 'Two potentiometers plus a click button. Great for game controllers.', '5V', ['Game controller']),
  s('Rotary encoder', 'input', P(['CLK', 'Pulse A'], ['DT', 'Pulse B'], ['SW', 'Press button'], ['+', 'VCC'], ['GND', 'Ground']), 'Endless knob that counts clicks in either direction.'),
  s('Touch sensor', 'input', DIG_ANA, 'Detects a finger touching the metal lead.'),
  s('Tilt switch (ball)', 'input', SIG3, 'A metal ball closes the contact when the module tilts.'),
  s('Mercury tilt switch', 'input', SIG3, 'Tilt switch using a drop of mercury. Do not break the glass.'),
  s('Reed switch', 'input', SIG3, 'Closes when a magnet comes near. Door/window sensor.'),
  s('Mini reed switch', 'input', SIG3, 'Smaller reed switch module.'),
  s('Magic light cup', 'input', P(['S', 'Tilt signal'], ['L', 'LED'], ['+', 'VCC'], ['-', 'GND']), 'Tilt switch with LED. Used in pairs to "pour" light between cups.'),
  s('Photoresistor (LDR)', 'sensor', SIG3, 'Resistance drops in light. Read brightness with analogRead().'),
  s('Light-blocking sensor', 'sensor', SIG3, 'U-shaped photo-interrupter. Detects anything passing through the slot.'),
  s('Analog temperature sensor', 'sensor', SIG3, 'Thermistor whose resistance changes with temperature.'),
  s('Digital temperature sensor', 'sensor', DIG_ANA, 'Thermistor with comparator. DO switches at a set temperature.'),
  s('DS18B20 temperature', 'sensor', SIG3, 'Accurate one-wire digital thermometer. Needs the OneWire + DallasTemperature libraries.'),
  s('DHT11 temp & humidity', 'sensor', SIG3, 'Reads air temperature and humidity once a second. Needs the DHT library.', '3.3–5V', ['Hostel climate logger']),
  s('Ultrasonic HC-SR04', 'sensor', P(['VCC', '5V supply'], ['TRIG', 'Trigger pulse in'], ['ECHO', 'Echo pulse out'], ['GND', 'Ground']), 'Measures distance (2–400 cm) by timing an ultrasonic echo.', '5V', ['Parking sensor']),
  s('IR receiver', 'sensor', SIG3, 'Decodes TV-remote signals. Needs the IRremote library.', '5V', ['IR colour remote']),
  s('IR transmitter', 'output', SIG3, 'Infrared LED for sending remote-control codes.'),
  s('IR obstacle avoidance', 'sensor', P(['OUT', 'LOW when obstacle'], ['GND', 'Ground'], ['+', 'VCC'], ['EN', 'Enable']), 'IR LED + receiver pair that detects objects a few cm away.'),
  s('IR line tracking', 'sensor', SIG3, 'Sees black vs white on the floor. Used for line-following robots.'),
  s('Flame sensor', 'sensor', DIG_ANA, 'IR sensor tuned to the flicker of a flame.', '5V', ['Mars explorer']),
  s('Big sound sensor', 'sensor', DIG_ANA, 'Large microphone with amplifier. Detects claps and loud noise.'),
  s('Small sound sensor', 'sensor', DIG_ANA, 'Small microphone module, less sensitive.'),
  s('Knock sensor', 'sensor', SIG3, 'Spring sensor that triggers on a tap.'),
  s('Shock / vibration sensor', 'sensor', SIG3, 'Triggers when shaken.'),
  s('Heartbeat sensor', 'sensor', SIG3, 'IR LED + phototransistor that detects pulse through a fingertip.'),
  s('Hall magnetic sensor', 'sensor', SIG3, 'Digital Hall sensor. Detects a magnet\'s presence.'),
  s('Linear Hall sensor', 'sensor', DIG_ANA, 'Analog Hall sensor. Measures magnetic field strength.'),
  s('Analog Hall sensor', 'sensor', SIG3, 'Analog-only Hall effect module.'),
  s('Gas sensor MQ-2', 'sensor', DIG_ANA, 'Detects smoke, LPG and other combustible gases. Heater needs ~1 min warm-up.', '5V', ['Mars explorer']),
  s('PIR motion sensor', 'sensor', DIG3, 'Detects people moving by their body heat (HC-SR501).'),
  s('Soil moisture sensor', 'sensor', DIG_ANA, 'Two probes measure how wet soil is.'),
  s('Rain / water drop sensor', 'sensor', DIG_ANA, 'Detects water drops on the board.'),
  s('Water level sensor', 'sensor', SIG3, 'Analog depth sensor for a cup or tank.'),
  s('MPU6050 gyro + accel', 'sensor', P(['VCC', '3.3–5V'], ['GND', 'Ground'], ['SCL', 'I²C clock'], ['SDA', 'I²C data'], ['INT', 'Interrupt']), '6-axis motion sensor: tilt, rotation and acceleration over I²C.', '3.3–5V', ['Game controller']),
  s('SD card module', 'board', P(['CS', 'Chip select'], ['SCK', 'SPI clock'], ['MOSI', 'SPI data in'], ['MISO', 'SPI data out'], ['VCC', '5V'], ['GND', 'Ground']), 'Reads and writes a micro-SD card over SPI. Perfect for data loggers.', '5V', ['Hostel climate logger']),
]

let r = 0
const rv = (
  name: string,
  category: Category,
  pins: Pin[],
  description: string,
  voltage = '5V',
): Part => ({
  id: `r${String(++r).padStart(2, '0')}`,
  name,
  kit: ROVER,
  category,
  pins,
  voltage,
  description,
  status: 'untested',
  notes: '',
  usedIn: ['PiCar-B Rover'],
})

// Adeept PiCar-B (older Motor HAT V2.0 version), from the kit parts list
const roverKit: Part[] = [
  rv('Motor HAT V2.0', 'board', P(['40-pin', 'Sits on the Pi GPIO header'], ['MOTOR', 'Drive motor output'], ['SERVO', 'Servo headers'], ['BAT', 'Battery input (2× 18650)']), 'Adeept driver board: powers the motor and servos and breaks out the sensor sockets. Keep it in its anti-static bag until assembly.', '7.4V in'),
  rv('Pi Camera module', 'sensor', P(['CSI', 'Ribbon cable to Pi camera port']), 'The rover\'s eye. Never crease the ribbon cable.', '3.3V'),
  rv('USB microphone', 'sensor', P(['USB', 'Plugs into the Pi']), 'Lets the rover hear voice commands.'),
  rv('Ultrasonic module', 'sensor', P(['VCC', '5V'], ['TRIG', 'Trigger'], ['ECHO', 'Echo'], ['GND', 'Ground']), 'Mounted on the pan-tilt head for obstacle avoidance.'),
  rv('RGB LED module ×2', 'output', P(['R', 'Red'], ['G', 'Green'], ['B', 'Blue'], ['GND', 'Ground']), 'Headlight / status LEDs.'),
  rv('WS2812 LED module ×4', 'output', P(['DIN', 'Data in'], ['VCC', '5V'], ['GND', 'Ground'], ['DOUT', 'Data out to next']), 'Individually addressable RGB LEDs, chained together.'),
  rv('3-ch line tracker', 'sensor', P(['L/M/R', 'Three IR sensors'], ['VCC', '5V'], ['GND', 'Ground']), 'Three IR sensors under the chassis for line following.'),
  rv('Steering servo', 'motion', P(['Signal', 'PWM (yellow)'], ['VCC', 'Red'], ['GND', 'Black/brown']), 'Turns the front wheels.'),
  rv('Pan servo', 'motion', P(['Signal', 'PWM (yellow)'], ['VCC', 'Red'], ['GND', 'Black/brown']), 'Rotates the camera head left/right.'),
  rv('Tilt servo', 'motion', P(['Signal', 'PWM (yellow)'], ['VCC', 'Red'], ['GND', 'Black/brown']), 'Tilts the camera head up/down.'),
  rv('Gear motor', 'motion', P(['M+', 'Motor +'], ['M-', 'Motor -']), 'Rear drive motor. Check it spins freely before assembly.', '6V'),
  rv('Acrylic chassis set', 'mech', [], 'Black acrylic plates for the body and head mount.', '—'),
  rv('Wheels, bearings & hardware', 'mech', [], 'Wheels, F687ZZ bearings, M3/M4 screws, brass standoffs, hex keys. Count all wheels.', '—'),
  rv('Raspberry Pi 3B+', 'board', P(['GPIO', '40-pin header'], ['CSI', 'Camera port'], ['USB', '4× USB 2.0'], ['PWR', 'micro-USB 5V/2.5A']), 'The rover\'s brain. Not owned yet: on the shopping list.', '5V'),
  rv('18650 batteries ×2', 'board', [], 'Rechargeable cells for the rover. Not owned yet: buy fresh ones with a charger.', '3.7V each'),
]

roverKit.find((p) => p.name.startsWith('Raspberry'))!.notes = 'TO BUY (~₹3,600)'
roverKit.find((p) => p.name.startsWith('18650'))!.notes = 'TO BUY'

export const SEED_PARTS: Part[] = [...sensorKit, ...roverKit]
export const SEED_VERSION = 1
