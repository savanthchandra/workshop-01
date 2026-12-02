import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'

// Explode values arrive in steps (slider ticks, ~30 webcam frames a second).
// These ease towards the latest value every screen frame, so parts glide instead of jumping.

const ease = (v: number, target: number, dt: number, speed: number) => {
  const n = v + (target - v) * (1 - Math.exp(-dt * speed))
  return Math.abs(target - n) < 1e-4 ? target : n
}

/** Smoothed value in a ref, for models that move parts inside useFrame. Call it before the model's own useFrame. */
export function useGlide(target: number, speed = 12) {
  const v = useRef(target)
  useFrame((_, dt) => {
    v.current = ease(v.current, target, Math.min(dt, 0.1), speed)
  })
  return v
}

/** Smoothed value as React state, for models whose layout is built in render. */
export function useGlideState(target: number, speed = 12) {
  const v = useRef(target)
  const [shown, setShown] = useState(target)
  useFrame((_, dt) => {
    v.current = ease(v.current, target, Math.min(dt, 0.1), speed)
    if (Math.abs(v.current - shown) > 0.002 || (v.current === target && shown !== target)) setShown(v.current)
  })
  return shown
}
