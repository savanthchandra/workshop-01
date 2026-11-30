# Part images: ChatGPT guide

Each part card shows a picture if a file named after the part's **id** is in `src/assets/parts/`.
Examples: `k25.png`, `k25-ultrasonic.png`, `r01 motor hat.webp`. The name just has to **start with the id**.
PNG, JPG or WebP all work. Square, around 1024×1024, is ideal.

The site adds the hologram effect itself (cyan tint, scanlines, flicker, glow). It does this by making
**black transparent**, so the one rule that matters is: **pure black background**.

## The prompt (copy into ChatGPT)

### Best: restyle a photo of YOUR module (most accurate)
Take a phone photo of the real module, attach it, and send:

```
Turn this photo into a futuristic holographic product render of the same electronics module.
Keep its real shape, components and pin layout accurate.
Style: 3/4 top-down view, centred, glowing cyan and electric-blue edges, faint blueprint
wireframe lines, soft cyan rim light, slight glossy reflections.
Background: pure solid black (#000000), nothing else in the frame.
No text, no labels, no logos, no watermark. Square 1:1 image.
```

### Without a photo
```
Futuristic holographic product render of a [PART NAME] electronics module for Arduino
([ONE-LINE LOOK, e.g. "blue PCB with two silver ultrasonic transducer cylinders and 4 header pins"]).
Style: 3/4 top-down view, centred, glowing cyan and electric-blue edges, faint blueprint
wireframe lines, soft cyan rim light, slight glossy reflections.
Background: pure solid black (#000000), nothing else in the frame.
No text, no labels, no logos, no watermark. Square 1:1 image.
```

Tip: do several in one ChatGPT chat and say "same style as before" so they all match.

## Sending them to me
Save them anywhere (e.g. a folder in Downloads) and tell me where. I'll rename, shrink and drop
them in. Or put them straight into `src/assets/parts/` yourself. The page updates by itself.

**Size:** the site uses **512×512 WebP** (~25 KB each). Full-size originals are kept in
`art-originals/parts/` (not bundled into the site). To shrink a new one yourself:

```bash
cwebp -q 85 -resize 512 512 art-originals/parts/k25.webp -o src/assets/parts/k25.webp
```

One-off pictures can also be added on the site: open a part → **✎ EDIT PART** → **UPLOAD IMAGE**.

## Checklist

| Done | File name | Kit | Part |
|---|---|---|---|
| ✅ | `k01.webp` | 45-in-1 | RGB LED |
| ✅ | `k02.webp` | 45-in-1 | SMD RGB LED |
| ✅ | `k03.webp` | 45-in-1 | Two-colour LED (5 mm) |
| ✅ | `k04.webp` | 45-in-1 | Mini two-colour LED |
| ✅ | `k05.webp` | 45-in-1 | 7-colour flash LED |
| ✅ | `k06.webp` | 45-in-1 | Laser emitter |
| ✅ | `k07.webp` | 45-in-1 | Active buzzer |
| ✅ | `k08.webp` | 45-in-1 | Passive buzzer |
| ✅ | `k09.webp` | 45-in-1 | Relay module |
| ✅ | `k10.webp` | 45-in-1 | Push button |
| ✅ | `k11.webp` | 45-in-1 | Joystick |
| ✅ | `k12.webp` | 45-in-1 | Rotary encoder |
| ✅ | `k13.webp` | 45-in-1 | Touch sensor |
| ✅ | `k14.webp` | 45-in-1 | Tilt switch (ball) |
| ✅ | `k15.webp` | 45-in-1 | Mercury tilt switch |
| ✅ | `k16.webp` | 45-in-1 | Reed switch |
| ✅ | `k17.webp` | 45-in-1 | Mini reed switch |
| ✅ | `k18.webp` | 45-in-1 | Magic light cup |
| ✅ | `k19.webp` | 45-in-1 | Photoresistor (LDR) |
| ✅ | `k20.webp` | 45-in-1 | Light-blocking sensor |
| ✅ | `k21.webp` | 45-in-1 | Analog temperature sensor |
| ✅ | `k22.webp` | 45-in-1 | Digital temperature sensor |
| ✅ | `k23.webp` | 45-in-1 | DS18B20 temperature |
| ✅ | `k24.webp` | 45-in-1 | DHT11 temp & humidity |
| ✅ | `k25.webp` | 45-in-1 | Ultrasonic HC-SR04 |
| ✅ | `k26.webp` | 45-in-1 | IR receiver |
| ✅ | `k27.webp` | 45-in-1 | IR transmitter |
| ✅ | `k28.webp` | 45-in-1 | IR obstacle avoidance |
| ✅ | `k29.webp` | 45-in-1 | IR line tracking |
| ✅ | `k30.webp` | 45-in-1 | Flame sensor |
| ✅ | `k31.webp` | 45-in-1 | Big sound sensor |
| ✅ | `k32.webp` | 45-in-1 | Small sound sensor |
| ✅ | `k33.webp` | 45-in-1 | Knock sensor |
| ✅ | `k34.webp` | 45-in-1 | Shock / vibration sensor |
| ✅ | `k35.webp` | 45-in-1 | Heartbeat sensor |
| ✅ | `k36.webp` | 45-in-1 | Hall magnetic sensor |
| ✅ | `k37.webp` | 45-in-1 | Linear Hall sensor |
| ✅ | `k38.webp` | 45-in-1 | Analog Hall sensor |
| ✅ | `k39.webp` | 45-in-1 | Gas sensor MQ-2 |
| ✅ | `k40.webp` | 45-in-1 | PIR motion sensor |
| ✅ | `k41.webp` | 45-in-1 | Soil moisture sensor |
| ✅ | `k42.webp` | 45-in-1 | Rain / water drop sensor |
| ✅ | `k43.webp` | 45-in-1 | Water level sensor |
| ✅ | `k44.webp` | 45-in-1 | MPU6050 gyro + accel |
| ✅ | `k45.webp` | 45-in-1 | SD card module |
| ✅ | `r01.webp` | PiCar-B | Motor HAT V2.0 |
| ✅ | `r02.webp` | PiCar-B | Pi Camera module |
| ✅ | `r03.webp` | PiCar-B | USB microphone |
| ✅ | `r04.webp` | PiCar-B | Ultrasonic module |
| ✅ | `r05.webp` | PiCar-B | RGB LED module ×2 |
| ✅ | `r06.webp` | PiCar-B | WS2812 LED module ×4 |
| ✅ | `r07.webp` | PiCar-B | 3-ch line tracker |
| ✅ | `r08.webp` | PiCar-B | Steering servo |
| ✅ | `r09.webp` | PiCar-B | Pan servo (copy of r08) |
| ✅ | `r10.webp` | PiCar-B | Tilt servo (copy of r08) |
| ✅ | `r11.webp` | PiCar-B | Gear motor |
| ✅ | `r12.webp` | PiCar-B | Acrylic chassis set |
| ✅ | `r13.webp` | PiCar-B | Wheels, bearings & hardware |
| ✅ | `r14.webp` | PiCar-B | Raspberry Pi 3B+ |
| ✅ | `r15.webp` | PiCar-B | 18650 batteries ×2 |

Suggested first batch (they're the ones you'll use first): k25 ultrasonic, k24 DHT11, k26 IR receiver,
k01 RGB LED, k08 passive buzzer, k11 joystick, k44 MPU6050, r01 Motor HAT, r02 Pi camera, r08 servo.
