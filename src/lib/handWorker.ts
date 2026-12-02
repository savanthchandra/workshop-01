/// <reference lib="webworker" />
// Runs MediaPipe's hand tracker in a background thread, so the 3D view never waits for it.
// The page sends one webcam frame at a time (as an ImageBitmap) and gets the 21 hand points back.
import type { HandLandmarker } from '@mediapipe/tasks-vision'

// MediaPipe loads its WASM glue with importScripts(), which module workers don't allow.
// Same thing done by hand: fetch the script synchronously and run it at global scope.
;(self as unknown as { importScripts: (...urls: string[]) => void }).importScripts = (...urls: string[]) => {
  for (const url of urls) {
    const xhr = new XMLHttpRequest()
    xhr.open('GET', url, false)
    xhr.send()
    if (xhr.status !== 200) throw new Error(`load failed: ${url}`)
    ;(0, eval)(xhr.responseText)
  }
}

let tracker: HandLandmarker | null = null

async function init(base: string) {
  const { HandLandmarker } = await import('@mediapipe/tasks-vision')
  const fileset = { wasmLoaderPath: `${base}vision_wasm_internal.js`, wasmBinaryPath: `${base}vision_wasm_internal.wasm` }
  const opts = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: `${base}hand_landmarker.task`, delegate },
    runningMode: 'VIDEO' as const,
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  })
  try {
    tracker = await HandLandmarker.createFromOptions(fileset, opts('GPU'))
  } catch {
    tracker = await HandLandmarker.createFromOptions(fileset, opts('CPU'))
  }
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data
  if (m.type === 'init') {
    try {
      await init(m.base)
      self.postMessage({ type: 'ready' })
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err) })
    }
  } else if (m.type === 'frame') {
    const bmp: ImageBitmap = m.bitmap
    try {
      const r = tracker!.detectForVideo(bmp, m.t)
      self.postMessage({ type: 'result', id: m.id, landmarks: r.landmarks ?? [], worldLandmarks: r.worldLandmarks ?? [] })
    } catch (err) {
      self.postMessage({ type: 'result', id: m.id, landmarks: [], worldLandmarks: [], error: String(err) })
    } finally {
      bmp.close()
    }
  }
}
