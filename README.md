# Workshop 01

**Live:** https://savanthchandra.github.io/workshop-01/ (starter data; Holo-Sim runs online with an in-browser compiler; photo uploads need the local version)

Personal holographic garage-lab for prototyping electronics projects on the laptop before building them.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## Layers
1. **Shell + Armory** ✅ boot intro, hub, parts wall (60 parts), add/edit/delete, status, export/import
2. **Workbench** ✅ projects (Idea → Simulated → Built), holographic Arduino Uno, drag parts in, click pin → pin to wire, code editor, one-click export to Wokwi (diagram.json + sketch + libraries), 4 starter projects
2.5 **Holo-Sim** ✅ our own simulator: ▶ RUN compiles the sketch with arduino-cli and runs the real program on an emulated ATmega328P (avr8js) at real time. LEDs glow (incl. PWM colour mixing), buzzers play the real tone, ultrasonic/analog sensors get sliders, buttons/switches are holdable, servos show their angle, DHT11/22 (real one-wire timing, temp/humidity sliders), SD card (SPI + 8 MB FAT16 card, files listed and downloadable), IR receiver (NEC remote keypad), Serial Monitor shows output
3. **Project Bay** ✅ any project on the 3D turntable: Workbench projects become a holographic scene (Arduino, parts with floating pictures, 3D wires with pulses) with an auto-generated wiring guide; plus the 3D holographic PiCar-B (Three.js / React Three Fiber): orbit + zoom, explode slider, tap a part for its Armory card, 18-step assembly guide, Go-Live mock-up (simulated camera feed, drive pad / WASD, head pan & tilt, LED colour, battery). Detailed model made in Blender (`public/models/picar-b.glb`, source `art-originals/picar-b.blend`) with DETAILED/SIMPLE and HOLO/REAL toggles; falls back to the code-built model if the file can't load. Loads lazily so the rest of the site stays light
4. **Mission Control** ✅ stats screens (projects per stage, parts-tested gauge, build streak, latest log), Idea → Simulated → Built board (drag or ‹ › to move; stage changes are logged), per-project mission log with notes + photos. Photos are saved to `public/photos/<project>/` by the dev server (shrunk to max 1600 px)
5. Live rover control: needs the Raspberry Pi 3B+

## Data
- Seed list: `src/data/parts.ts`. 45-in-1 entries are a typical kit list marked `verify: true` (the "?" on cards): check them against your real box.
- Your edits save in the browser (localStorage keys `workshop-01` for parts, `workshop-01-bench` for projects). Use **Export** in the Armory and the Workbench to back them up as JSON, and **Import** to restore.

## Holo-Sim compilers
- **Live site:** code compiles **in the browser** with [nano-dock-compiler](https://github.com/P3n3I0p3/nano-dock-compiler) (clang/lld as WebAssembly, ~27.6 MB, downloaded once on first ▶ RUN). Files in `public/compiler/`, adapted for the Uno with English messages; licences alongside. Programs come out 30–90% larger than avr-gcc's.
- **Local lab:** the official compiler on this Mac (arduino-cli) via the dev server; falls back to the browser compiler if arduino-cli is missing.

## Holo-Sim setup (once)
```bash
brew install arduino-cli
arduino-cli core install arduino:avr
```
Libraries used by the starters (installed 2026-11-30): `arduino-cli lib install "SD" "DHT sensor library" "IRremote"`.
Holo-Sim only works under `npm run dev` (it compiles on this Mac). Parts it can't simulate yet (MPU6050, rotary encoder, WS2812, DS18B20) show "USE WOKWI".

## Shortcuts
- Boot: `Enter` opens the shutter, `Space`/`Esc` skips. Replay with **⟲ INTRO** in the HUD.
