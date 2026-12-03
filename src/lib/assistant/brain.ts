// Talks to the Workshop 01 backend (Cloudflare Worker in /worker), which holds the Gemini key.
import type { Action } from './bridge'

// The deployed Worker's address. Can also be set from the assistant's settings (saved in this browser).
export const DEFAULT_BACKEND = 'https://workshop-01-assistant.savanth.workers.dev'

const URL_KEY = 'workshop-01-assistant-url'

export function getBackend(): string {
  try {
    return localStorage.getItem(URL_KEY) || DEFAULT_BACKEND
  } catch {
    return DEFAULT_BACKEND
  }
}

export function setBackend(url: string) {
  try {
    if (url.trim()) localStorage.setItem(URL_KEY, url.trim().replace(/\/+$/, ''))
    else localStorage.removeItem(URL_KEY)
  } catch {
    /* private mode */
  }
}

export interface Turn {
  role: 'user' | 'model'
  text: string
}

export interface BrainReply {
  say: string
  actions: Action[]
}

export async function askBrain(history: Turn[], context: unknown): Promise<BrainReply> {
  const url = getBackend()
  if (!url) throw new Error("My AI brain isn't connected yet. Basic commands still work, like explode, next step, or go to armory.")
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 45000)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history.slice(-12), context }),
      signal: ctrl.signal,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `The AI backend answered ${res.status}.`)
    return { say: String(data.say ?? ''), actions: Array.isArray(data.actions) ? data.actions : [] }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('The AI took too long to answer. Try again.')
    if (e instanceof TypeError) throw new Error("Couldn't reach the AI backend. Check the backend address in settings.")
    throw e
  } finally {
    clearTimeout(timer)
  }
}

/** Quick check used by the settings panel. */
export async function pingBrain(url: string): Promise<string> {
  try {
    const res = await fetch(url.replace(/\/+$/, ''))
    const d = await res.json()
    if (!d.ok) return 'Reached something, but it is not the Workshop backend.'
    return d.key ? 'Connected. Backend is up and the Gemini key is set.' : 'Backend is up, but the GEMINI_API_KEY secret is missing.'
  } catch {
    return "Can't reach that address."
  }
}
