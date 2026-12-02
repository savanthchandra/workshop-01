// Google's MediaPipe Hand Landmarker, loaded from files shipped with the site (public/mediapipe),
// so it works offline and never sends video anywhere. It finds 21 points on each hand.
// It runs in a background worker when it can (keeps the 3D view smooth), else on the page.
import type { HandLandmarker, NormalizedLandmark, Landmark } from '@mediapipe/tasks-vision'

const BASE = `${import.meta.env.BASE_URL}mediapipe/`

export interface HandResult {
  landmarks: NormalizedLandmark[][]
  worldLandmarks: Landmark[][]
}

export interface HandTracker {
  /** where it runs, for debugging */
  where: 'worker' | 'page'
  detect(video: HTMLVideoElement, t: number): Promise<HandResult>
}

// ---------- background worker (preferred)

function startWorker(): Promise<HandTracker> {
  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./handWorker.ts', import.meta.url), { type: 'module' })
    } catch (e) {
      reject(e)
      return
    }
    let id = 0
    const pending = new Map<number, (r: HandResult) => void>()
    const timer = setTimeout(() => reject(new Error('worker timeout')), 30000)
    worker.onerror = (e) => {
      clearTimeout(timer)
      reject(e)
    }
    worker.onmessage = (e: MessageEvent) => {
      const m = e.data
      if (m.type === 'ready') {
        clearTimeout(timer)
        resolve({
          where: 'worker',
          async detect(video, t) {
            const bitmap = await createImageBitmap(video)
            return new Promise<HandResult>((res) => {
              const n = ++id
              pending.set(n, res)
              worker.postMessage({ type: 'frame', id: n, t, bitmap }, [bitmap])
            })
          },
        })
      } else if (m.type === 'error') {
        clearTimeout(timer)
        worker.terminate()
        reject(new Error(m.message))
      } else if (m.type === 'result') {
        const res = pending.get(m.id)
        pending.delete(m.id)
        res?.({ landmarks: m.landmarks, worldLandmarks: m.worldLandmarks })
      }
    }
    worker.postMessage({ type: 'init', base: new URL(BASE, location.href).href })
  })
}

// ---------- on the page (fallback)

async function startOnPage(): Promise<HandTracker> {
  const { HandLandmarker } = await import('@mediapipe/tasks-vision')
  const fileset = { wasmLoaderPath: `${BASE}vision_wasm_internal.js`, wasmBinaryPath: `${BASE}vision_wasm_internal.wasm` }
  const opts = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: `${BASE}hand_landmarker.task`, delegate },
    runningMode: 'VIDEO' as const,
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  })
  let lm: HandLandmarker
  try {
    lm = await HandLandmarker.createFromOptions(fileset, opts('GPU'))
  } catch {
    // some laptops have no WebGL2 for it: fall back to the CPU (slower but fine)
    lm = await HandLandmarker.createFromOptions(fileset, opts('CPU'))
  }
  return {
    where: 'page',
    async detect(video, t) {
      const r = lm.detectForVideo(video, t)
      return { landmarks: r.landmarks ?? [], worldLandmarks: r.worldLandmarks ?? [] }
    },
  }
}

let loading: Promise<HandTracker> | null = null

/** Loads the tracker once (~17 MB the first time, then cached by the browser). */
export function loadHandTracker(): Promise<HandTracker> {
  if (!loading) {
    loading = startWorker().catch(() => startOnPage())
    loading.catch(() => (loading = null))
  }
  return loading
}
