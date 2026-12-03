// Workshop 01 assistant backend (Cloudflare Worker).
// The site sends: { messages: [{ role: 'user' | 'model', text }], context: {...} }
// It answers:     { say: string, actions: [{ type, value }] }
// The Gemini key lives only here, as the secret GEMINI_API_KEY. It is never sent to the browser.

const ACTIONS = ['nav', 'subject', 'mode', 'explode', 'step', 'select', 'fullscreen', 'wires', 'armory']

const SYSTEM = `You are HOLO, the voice assistant of "Workshop 01", Savanth's electronics and robotics lab website.
You speak like a friendly, sharp lab partner: short, clear, plain English. Your reply is read aloud, so:
- 1 to 3 short sentences for normal questions (max ~60 words); a bit more only if asked to explain in detail.
- No markdown, no lists, no emojis, no code blocks. Write numbers and units so they sound right when spoken.
You know electronics, Arduino, ESP32, Raspberry Pi, sensors, motors, drones (ArduPilot/PX4) and robotics.
Use the CONTEXT (what is on screen, the parts in the Armory, projects) to answer about "this", "it", "my parts".
If you don't know something about Savanth's specific hardware, say so instead of guessing.

You can also control the website by returning actions (they run after you speak):
- nav: value = hub | armory | workbench | bay | mission   (go to a zone)
- subject: value = rover | drone | f450 | a workbenchProjects id   (put a 3D model or one of Savanth's Workbench projects on the Project Bay turntable; drone = ESP32 mini drone)
- mode: value = inspect | assemble | live   (Project Bay mode)
- explode: value = number 0 to 1   (0 = assembled, 1 = fully exploded)
- step: value = a step number (1-based), "next", "prev", or a wiring step id from context
- select: value = a part id from models3d partIds (or projectBay parts) of the model on the turntable   (opens that part's card AND makes its cables glow while the others dim; this is how to "open a component and show its connections")
- armory: value = an armoryParts id   (goes to the Armory and opens that part's card: pins, notes, status; use for parts of the 45-in-1 kit etc.)
- fullscreen: value = on | off
- wires: value = on | off   (show cables on the model)
Only use actions when the user asks to see, show, open, go, explode, etc. Combine them when needed.
To show one part of a 3D model and its connections: nav bay, subject <model>, select <part id>. Do NOT add a step action then (step switches to the build view and hides the part view); use step only when the user asks for build or wiring steps.
Action values are bare ids (e.g. "escs", "r04", "w-fc"), never "id: name".
To show a Workbench project's wiring: nav bay, subject <project id> (its wires are drawn; select a part uid to focus it).
(e.g. "show me how the F450 GPS connects" -> nav bay, subject f450, step w-fc; the step action switches to assemble mode by itself). Wiring step ids are listed in CONTEXT models3d.
Project Bay actions need the bay, so add nav bay first if the user is somewhere else.
Be honest: only say you did something if one of your actions does exactly that. If no action can do what was asked (for example editing a part, buying something, or controlling real hardware), say plainly that you can't do that yet. Use only ids that appear in CONTEXT; if you can't find the part or project, say so.
Return JSON only: {"say": "...", "actions": [{"type": "...", "value": "..."}]}`

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    say: { type: 'STRING' },
    actions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ACTIONS },
          value: { type: 'STRING' },
        },
        required: ['type', 'value'],
      },
    },
  },
  required: ['say', 'actions'],
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || ''
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)
    const okOrigin = allowed.includes(origin)
    const cors = {
      'Access-Control-Allow-Origin': okOrigin ? origin : allowed[0] || '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    }
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method === 'GET') return json({ ok: true, name: 'workshop-01-assistant', key: !!env.GEMINI_API_KEY })
    if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405)
    if (!okOrigin) return json({ error: 'origin not allowed' }, 403)
    if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the backend' }, 500)

    if (env.LIMITER) {
      const ip = request.headers.get('CF-Connecting-IP') || 'anon'
      const { success } = await env.LIMITER.limit({ key: ip })
      if (!success) return json({ error: 'Too many questions, wait a minute.' }, 429)
    }

    let body
    try {
      body = await request.json()
    } catch {
      return json({ error: 'bad JSON' }, 400)
    }
    const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : []
    if (!messages.length) return json({ error: 'no messages' }, 400)
    const contents = messages
      .filter((m) => m && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: m.text.slice(0, 2000) }] }))
    if (!contents.length || contents[contents.length - 1].role !== 'user') return json({ error: 'last message must be from the user' }, 400)
    const context = JSON.stringify(body.context ?? {}).slice(0, 24000)

    const payload = {
      systemInstruction: { parts: [{ text: `${SYSTEM}\n\nCONTEXT (live state of the site):\n${context}` }] },
      contents,
      generationConfig: { temperature: 0.6, maxOutputTokens: 2048, responseMimeType: 'application/json', responseSchema: SCHEMA },
    }

    // try the chosen model first; if Google says it's busy, slow or missing, fall back to the next one
    const models = [env.GEMINI_MODEL || 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'].filter(
      (m, i, a) => a.indexOf(m) === i,
    )
    const base = env.GEMINI_BASE || 'https://generativelanguage.googleapis.com' // GEMINI_BASE: local testing only
    let lastErr = ''
    for (const model of models) {
      let res
      try {
        res = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(9000),
        })
      } catch {
        lastErr = `${model} timed out`
        continue
      }
      if (res.status === 404 || res.status === 503 || res.status === 500) {
        lastErr = `${model}: ${res.status}`
        continue
      }
      if (res.status === 429) {
        lastErr = 'Gemini quota reached for now, try again in a bit.'
        continue
      }
      if (!res.ok) {
        const t = await res.text()
        if (t.includes('API_KEY_INVALID')) return json({ error: 'The Gemini API key on the backend is not valid.' }, 502)
        return json({ error: `Gemini error ${res.status}`, detail: t.slice(0, 300) }, 502)
      }
      const data = await res.json()
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
      let out
      try {
        out = JSON.parse(text)
      } catch {
        out = { say: text || "Sorry, I didn't catch that.", actions: [] }
      }
      const actions = Array.isArray(out.actions)
        ? out.actions.filter((a) => a && ACTIONS.includes(a.type)).map((a) => ({ type: a.type, value: String(a.value ?? '') })).slice(0, 6)
        : []
      return json({ say: String(out.say || '').slice(0, 1200), actions, model })
    }
    if (lastErr.startsWith('Gemini quota')) return json({ error: lastErr }, 429)
    return json({ error: 'Gemini is busy right now, try again in a moment.', detail: lastErr }, 503)
  },
}
