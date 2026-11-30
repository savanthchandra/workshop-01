// PiCar-B rover (Motor HAT V2.0 version) broken into the pieces shown in the Project Bay.
// x = forward, y = up, z = left/right. Units ≈ 10 cm.

export interface RoverPartDef {
  id: string
  name: string
  /** matching card in the Armory */
  armoryId: string
  /** direction (and distance) the part moves when the rover is exploded */
  explode: [number, number, number]
  /** suggested assembly step text */
  step: string
}

// Suggested build order. The official Adeept manual is the source of truth for real assembly.
export const ROVER_PARTS: RoverPartDef[] = [
  { id: 'chassis', name: 'Lower chassis plate', armoryId: 'r12', explode: [0, -0.9, 0], step: 'Lay the lower acrylic plate flat. Peel off the protective film first.' },
  { id: 'motor', name: 'Gear motor + rear axle', armoryId: 'r11', explode: [-1.3, -0.7, 0], step: 'Screw the gear motor under the rear of the plate and push the axle through.' },
  { id: 'wheelsRear', name: 'Rear wheels', armoryId: 'r13', explode: [0, 0, 1.4], step: 'Press the two rear wheels onto the axle until they spin freely.' },
  { id: 'steer', name: 'Steering servo', armoryId: 'r08', explode: [1.2, -0.6, 0], step: 'Centre the servo (90°) BEFORE fixing it, then mount it at the front with the steering linkage.' },
  { id: 'wheelsFront', name: 'Front wheels + bearings', armoryId: 'r13', explode: [0.4, 0, 1.6], step: 'Fit the F687ZZ bearings into the front wheels and attach them to the steering knuckles.' },
  { id: 'line', name: '3-channel line tracker', armoryId: 'r07', explode: [1.3, -1.2, 0], step: 'Mount the line tracker under the front, sensors facing the floor.' },
  { id: 'battery', name: '18650 battery holder', armoryId: 'r15', explode: [0, 0.2, -1.8], step: 'Fix the battery holder on the lower plate. Leave the cells out until the end.' },
  { id: 'top', name: 'Upper chassis plate', armoryId: 'r12', explode: [0, 1.0, 0], step: 'Screw in the brass standoffs and fit the upper plate on top.' },
  { id: 'pi', name: 'Raspberry Pi 3B+', armoryId: 'r14', explode: [-0.6, 1.7, 0], step: 'Mount the Raspberry Pi on the upper plate with standoffs (SD card slot facing the rear).' },
  { id: 'hat', name: 'Motor HAT V2.0', armoryId: 'r01', explode: [-0.6, 2.5, 0], step: 'Press the Motor HAT onto the Pi\'s 40-pin header. Line up every pin before pushing.' },
  { id: 'pan', name: 'Pan servo', armoryId: 'r09', explode: [1.0, 1.3, 0], step: 'Centre and mount the pan servo at the front of the upper plate.' },
  { id: 'tilt', name: 'Tilt servo + head bracket', armoryId: 'r10', explode: [1.3, 2.0, 0], step: 'Attach the head bracket and tilt servo on top of the pan servo.' },
  { id: 'camera', name: 'Pi Camera', armoryId: 'r02', explode: [2.0, 2.3, 0.6], step: 'Fix the camera to the head and route its ribbon to the Pi CSI port. Don\'t crease it.' },
  { id: 'ultra', name: 'Ultrasonic sensor', armoryId: 'r04', explode: [2.2, 1.8, -0.4], step: 'Screw the ultrasonic "eyes" to the front of the head and plug in its cable.' },
  { id: 'leds', name: 'RGB LED modules', armoryId: 'r05', explode: [-1.6, 0.9, 0], step: 'Mount the two RGB LED modules at the rear and connect them to the HAT.' },
  { id: 'ws', name: 'WS2812 LED strip', armoryId: 'r06', explode: [0, 0.6, 1.6], step: 'Chain the four WS2812 LEDs along the sides (DOUT → DIN).' },
  { id: 'mic', name: 'USB microphone', armoryId: 'r03', explode: [-1.4, 1.6, -0.8], step: 'Plug the USB microphone into one of the Pi\'s USB ports.' },
  { id: 'cells', name: '18650 cells', armoryId: 'r15', explode: [0, 0.2, -2.6], step: 'Insert two charged 18650 cells, checking + and − against the holder markings.' },
]
