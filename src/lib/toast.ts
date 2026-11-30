import { create } from 'zustand'

interface ToastState {
  msg: string | null
  key: number
}

export const useToast = create<ToastState>(() => ({ msg: null, key: 0 }))

let timer: ReturnType<typeof setTimeout> | undefined

export function toast(msg: string) {
  clearTimeout(timer)
  useToast.setState((s) => ({ msg, key: s.key + 1 }))
  timer = setTimeout(() => useToast.setState({ msg: null }), 2600)
}
