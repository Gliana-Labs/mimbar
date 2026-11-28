/**
 * A full Byte run against the live server, playing the host the way Byte does: start, then read youCanNow and pick
 * a move from the closed list (wait / ask A-D / score pro|contra) until the state says the show is over.
 *   npx tsx scripts/byte-check.mts [--base https://mimbar.glianalabs.com]
 */
const i = process.argv.indexOf('--base')
const BASE = i > 0 ? process.argv[i + 1] : 'https://mimbar.glianalabs.com'
type State = { status: string; youCanNow: string[]; speechesThisRound?: Record<string, string> | null; questionOptions?: Record<string, string> | null; score?: unknown; result?: unknown; error?: string | null; motion?: string }
const call = async (path: string, key: string | null, body?: unknown) => {
  const r = await fetch(`${BASE}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: r.status, json: (await r.json()) as any }
}
const t0 = Date.now()
const log = (m: string) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s ${m}`)
const start = await call('/byte/start', null, { callsign: 'byte-check' })
log(`start ${start.status} run=${start.json.run?.id} status=${start.json.state?.status}`)
const key = start.json.apiKey as string
let s: State = start.json.state
let lastStatus = ''
let side = 0
for (let n = 0; n < 200 && !['over', 'cancelled'].includes(s.status); n++) {
  if (s.status !== lastStatus) log(`status=${s.status} can=${JSON.stringify(s.youCanNow)}${s.motion && !lastStatus ? ` motion="${s.motion}"` : ''}`)
  lastStatus = s.status
  if (s.error) log(`error: ${s.error}`)
  const can = s.youCanNow ?? ['wait']
  if (can.includes('ask_question')) { log(`ask A: ${s.questionOptions?.A}`); s = (await call('/byte/ask', key, { choice: 'A' })).json }
  else if (can.includes('score_round')) { const w = side++ % 2 ? 'contra' : 'pro'; log(`score ${w}`); s = (await call('/byte/score', key, { winner: w, because: 'better rebuttal' })).json }
  else s = (await call('/byte/wait', key, {})).json
}
log(`END status=${s.status} score=${JSON.stringify(s.score)} result=${JSON.stringify(s.result)}`)
const doc = await fetch(`${BASE}/byte/mimbar.md`)
log(`spec doc ${doc.status} ${(await doc.text()).length} chars`)
