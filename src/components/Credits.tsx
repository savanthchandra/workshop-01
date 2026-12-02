import { useEffect } from 'react'

const BASE = import.meta.env.BASE_URL

interface Credit {
  name: string
  what: string
  license: string
  url: string
}

// Open-source pieces Workshop 01 is built on. Required notices for the bundled compiler
// live next to it in /compiler (LICENSE, NOTICE, THIRD_PARTY_LICENSES.txt).
const COMPILER: Credit[] = [
  { name: 'nano-dock-compiler', what: 'Arduino compiler running in the browser (clang + lld as WebAssembly). Adapted here for the Uno with English messages.', license: 'Apache-2.0', url: 'https://github.com/P3n3I0p3/nano-dock-compiler' },
  { name: 'LLVM (clang, lld)', what: 'The compiler inside it', license: 'Apache-2.0 with LLVM Exceptions', url: 'https://llvm.org' },
  { name: 'Arduino AVR core 1.8.8', what: 'Arduino functions (digitalWrite, Serial…), Wire, SPI, EEPROM, SoftwareSerial', license: 'LGPL-2.1', url: 'https://github.com/arduino/ArduinoCore-avr/tree/1.8.8' },
  { name: 'avr-libc', what: 'C standard library for AVR chips', license: 'BSD-3-Clause', url: 'https://github.com/avrdudes/avr-libc' },
  { name: 'libgcc', what: 'Low-level maths helpers', license: 'GPL-3.0 with GCC Runtime Library Exception', url: 'https://gcc.gnu.org' },
  { name: 'Sensor & display libraries', what: 'DHT, Adafruit Sensor, IRremote, SD, Servo, OneWire, DallasTemperature, NeoPixel, MPU6050 and more', license: 'BSD / MIT / LGPL (see full list)', url: `${BASE}compiler/THIRD_PARTY_LICENSES.txt` },
]

const SITE: Credit[] = [
  { name: 'avr8js', what: 'ATmega328P chip emulator behind Holo-Sim', license: 'MIT', url: 'https://github.com/wokwi/avr8js' },
  { name: 'Three.js · React Three Fiber · drei', what: '3D Project Bay', license: 'MIT', url: 'https://threejs.org' },
  { name: 'MediaPipe Hand Landmarker', what: 'Hand tracking for Project Bay hand control (runs in your browser; video never leaves your computer)', license: 'Apache-2.0', url: 'https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker' },
  { name: 'React · Zustand · Vite', what: 'App framework, state, build tool', license: 'MIT', url: 'https://react.dev' },
  { name: 'GSAP', what: 'Boot-sequence animation', license: 'GSAP Standard License (free)', url: 'https://gsap.com/standard-license' },
  { name: 'Orbitron · Rajdhani · JetBrains Mono', what: 'Fonts', license: 'SIL Open Font License 1.1', url: 'https://fonts.google.com' },
  { name: 'Arduino CLI', what: 'Official compiler used in the local lab', license: 'GPL-3.0 (not shipped with the site)', url: 'https://github.com/arduino/arduino-cli' },
]

export function Credits({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const list = (items: Credit[]) => (
    <div className="credit-list">
      {items.map((c) => (
        <div key={c.name} className="credit">
          <a href={c.url} target="_blank" rel="noreferrer">
            {c.name} ↗
          </a>
          <span className="credit-what">{c.what}</span>
          <span className="credit-lic mono">{c.license}</span>
        </div>
      ))}
    </div>
  )

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel corners modal credits" role="dialog" aria-modal="true" aria-label="Credits and licences">
        <span className="cnr" />
        <h2>CREDITS & LICENCES</h2>
        <p className="dim" style={{ marginBottom: 14 }}>
          Workshop 01 is built on open-source software. Thank you to everyone below.
        </p>
        <div className="label">In-browser compiler</div>
        {list(COMPILER)}
        <p className="mono dim" style={{ fontSize: 11, margin: '8px 0 0' }}>
          Licence texts shipped with the compiler:{' '}
          <a href={`${BASE}compiler/LICENSE`} target="_blank" rel="noreferrer">LICENSE</a> ·{' '}
          <a href={`${BASE}compiler/NOTICE`} target="_blank" rel="noreferrer">NOTICE</a> ·{' '}
          <a href={`${BASE}compiler/THIRD_PARTY_LICENSES.txt`} target="_blank" rel="noreferrer">THIRD_PARTY_LICENSES</a>
        </p>
        <div className="label" style={{ marginTop: 18 }}>The rest of the site</div>
        {list(SITE)}
        <p className="mono dim" style={{ fontSize: 11, marginTop: 14 }}>
          Original design. Part images generated with AI. Not affiliated with Arduino, Adeept, Wokwi or any film studio.
        </p>
        <div className="modal-actions">
          <button className="btn solid" onClick={onClose}>
            CLOSE
          </button>
        </div>
      </div>
    </div>
  )
}
