// In-browser Arduino compiler (nano-dock-compiler: clang/lld as WebAssembly), served from public/compiler/.
// Used on the live site, and locally when arduino-cli isn't available.
// The ~27.6 MB download happens once on first use; the browser's HTTP cache keeps it afterwards.

export interface CompileResult {
  ok: boolean
  hex?: string
  log: string
  flash?: number
  ram?: number
}

type Pending = { resolve: (r: CompileResult) => void; onProgress?: (text: string) => void }

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, Pending>()
let loading: Promise<void> | null = null

function getWorker() {
  if (worker) return worker
  // module worker straight from public/ (not bundled), so its relative imports and .gz files resolve
  worker = new Worker(`${import.meta.env.BASE_URL}compiler/compiler-worker.js`, { type: 'module' })
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      for (const p of pending.values()) p.onProgress?.(data.text)
      return
    }
    const p = pending.get(data.id)
    pending.delete(data.id)
    p?.resolve(data.result ?? { ok: true, log: '' })
  }
  worker.onerror = (e) => {
    for (const p of pending.values()) p.resolve({ ok: false, log: 'Compiler error: ' + (e.message || 'the compiler crashed') })
    pending.clear()
    worker?.terminate()
    worker = null
    loading = null
  }
  return worker
}

function send(msg: object, onProgress?: (text: string) => void): Promise<CompileResult> {
  const id = nextId++
  return new Promise((resolve) => {
    pending.set(id, { resolve, onProgress })
    getWorker().postMessage({ ...msg, id })
  })
}

/** Start downloading the compiler in the background (e.g. when the mouse nears ▶ RUN). */
export function prewarmCompiler() {
  loading ??= send({ type: 'load' }).then(() => undefined)
  return loading
}

export function compileInBrowser(code: string, onProgress?: (text: string) => void) {
  return send({ type: 'compile', code }, onProgress)
}
