// Browser speech: recognition (Chrome / Edge / Safari) and text-to-speech (all modern browsers).
// Note: in Chrome, speech recognition is done by Google's servers, so audio leaves the computer while you talk.

interface SRResultEvent {
  resultIndex: number
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
}
interface SR {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((e: SRResultEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type SRCtor = new () => SR

const ctor = (): SRCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const canListen = () => !!ctor()
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

export interface ListenHandlers {
  onInterim: (text: string) => void
  onFinal: (text: string) => void
  onEnd: () => void
  onError: (msg: string) => void
}

/** Listens for one phrase (stops by itself after a pause). Returns a function that stops listening. */
export function listen(h: ListenHandlers): () => void {
  const C = ctor()
  if (!C) {
    h.onError('Speech recognition is not available in this browser. Try Chrome or Edge, or type instead.')
    h.onEnd()
    return () => {}
  }
  const r = new C()
  const lang = navigator.language || 'en-US'
  r.lang = lang.startsWith('en') ? lang : 'en-US'
  r.interimResults = true
  r.continuous = false
  r.maxAlternatives = 1
  let finalText = ''
  r.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]
      if (res.isFinal) finalText += res[0].transcript
      else interim += res[0].transcript
    }
    h.onInterim((finalText + interim).trim())
  }
  r.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return
    h.onError(e.error === 'not-allowed' ? 'Microphone permission was blocked. Allow it in the address bar and try again.' : `Speech error: ${e.error}`)
  }
  r.onend = () => {
    if (finalText.trim()) h.onFinal(finalText.trim())
    h.onEnd()
  }
  try {
    r.start()
  } catch {
    h.onEnd()
  }
  return () => {
    try {
      r.stop()
    } catch {
      /* already stopped */
    }
  }
}

let voice: SpeechSynthesisVoice | null = null
const pickVoice = () => {
  const vs = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'))
  const pref = [/Google UK English Female/, /Samantha/, /Karen/, /Moira/, /Google US English/, /Daniel/, /Microsoft (Aria|Jenny|Libby)/]
  for (const p of pref) {
    const v = vs.find((x) => p.test(x.name))
    if (v) return v
  }
  return vs[0] ?? null
}
if (canSpeak()) {
  voice = pickVoice()
  speechSynthesis.onvoiceschanged = () => (voice = pickVoice())
}

export function speak(text: string, onEnd?: () => void) {
  if (!canSpeak() || !text) {
    onEnd?.()
    return
  }
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  if (voice) u.voice = voice
  u.rate = 1.05
  u.pitch = 1
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  speechSynthesis.speak(u)
}

export const stopSpeaking = () => canSpeak() && speechSynthesis.cancel()
