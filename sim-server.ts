// Dev-server plugin: compiles Arduino sketches locally with arduino-cli for Holo-Sim.
// Only active under `npm run dev` (Vite binds to localhost), never in the production build.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

const LIBS: Record<string, string> = {
  DHT: 'DHT sensor library',
  IRremote: 'IRremote',
  Adafruit_NeoPixel: 'Adafruit NeoPixel',
  MPU6050: 'MPU6050',
  OneWire: 'OneWire',
  DallasTemperature: 'DallasTemperature',
  SD: 'SD',
}

const BUILD_ROOT = join(tmpdir(), 'workshop01-holosim')
const MAX_BODY = 200_000

function run(cmd: string, args: string[], timeout = 90_000): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 4_000_000 }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0
      resolve({ code, out: `${stdout}${stderr}` })
    })
  })
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error('sketch too large'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

/** Make compiler output readable: drop temp paths so errors point at "sketch.ino:12". */
const tidy = (out: string) =>
  out
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/\S*\/workshop01-holosim\/[0-9a-f]+\/sketch\//g, '')
    .split('\n')
    .filter((l) => !/^(Used platform|arduino:avr\s|Used library|\s*$)/.test(l) && !/^\S+\s+[\d.]+\s+\S*\/libraries\//.test(l))
    .join('\n')

export function holoSim(): Plugin {
  let cli: string | null = null
  return {
    name: 'workshop01-holosim',
    apply: 'serve',
    async configureServer(server) {
      const which = await run('/usr/bin/which', ['arduino-cli'], 5000)
      cli = which.code === 0 ? which.out.trim() : null

      server.middlewares.use('/api/sim/status', (_req, res) => json(res, 200, { ok: !!cli }))

      server.middlewares.use('/api/sim/compile', async (req, res) => {
        if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'POST only' })
        if (!cli) return json(res, 503, { ok: false, error: 'arduino-cli is not installed' })
        try {
          const { code } = JSON.parse(await readBody(req)) as { code?: string }
          if (typeof code !== 'string' || !code.trim()) return json(res, 400, { ok: false, error: 'no code' })

          const hash = createHash('sha256').update(code).digest('hex').slice(0, 16)
          const dir = join(BUILD_ROOT, hash, 'sketch')
          const hexPath = join(BUILD_ROOT, hash, 'out', 'sketch.ino.hex')
          if (existsSync(hexPath)) return json(res, 200, { ok: true, hex: await readFile(hexPath, 'utf8'), cached: true, output: '' })

          await mkdir(dir, { recursive: true })
          await writeFile(join(dir, 'sketch.ino'), code)
          const r = await run(cli, ['compile', '--no-color', '--fqbn', 'arduino:avr:uno', '--output-dir', join(BUILD_ROOT, hash, 'out'), dir])
          let output = tidy(r.out)
          const missing = output.match(/fatal error: ([\w/]+)\.h(pp)?: No such file/)
          if (missing) {
            const lib = LIBS[missing[1]] ?? missing[1]
            output =
              `Missing library: ${missing[1]}.h\n` +
              `Install it once in Terminal:  arduino-cli lib install "${lib}"\n` +
              `(Note: Holo-Sim doesn't simulate every sensor yet. If a part says "USE WOKWI", run this project in Wokwi.)\n\n` +
              output
          }
          if (r.code !== 0 || !existsSync(hexPath)) return json(res, 200, { ok: false, output })
          return json(res, 200, { ok: true, hex: await readFile(hexPath, 'utf8'), output })
        } catch (e) {
          return json(res, 500, { ok: false, error: (e as Error).message })
        }
      })
    },
  }
}
