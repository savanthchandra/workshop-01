// Loads Google's MediaPipe Hand Landmarker from files shipped with the site (public/mediapipe),
// so it works offline and never sends video anywhere. It finds 21 points on each hand.
import type { HandLandmarker } from '@mediapipe/tasks-vision'

const BASE = `${import.meta.env.BASE_URL}mediapipe/`

let loading: Promise<HandLandmarker> | null = null

/** Loads the tracker once (~17 MB the first time, then cached by the browser). */
export function loadHandTracker(): Promise<HandLandmarker> {
  if (!loading) {
    loading = (async () => {
      const { HandLandmarker } = await import('@mediapipe/tasks-vision')
      const fileset = {
        wasmLoaderPath: `${BASE}vision_wasm_internal.js`,
        wasmBinaryPath: `${BASE}vision_wasm_internal.wasm`,
      }
      const opts = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: { modelAssetPath: `${BASE}hand_landmarker.task`, delegate },
        runningMode: 'VIDEO' as const,
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.5,
      })
      try {
        return await HandLandmarker.createFromOptions(fileset, opts('GPU'))
      } catch {
        // some laptops have no WebGL2 for it: fall back to the CPU (slower but fine)
        return await HandLandmarker.createFromOptions(fileset, opts('CPU'))
      }
    })()
    loading.catch(() => (loading = null))
  }
  return loading
}
