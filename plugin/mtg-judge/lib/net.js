/** Minimal Scryfall client: one request at a time, polite spacing, hard timeout. */

const BASE = 'https://api.scryfall.com'
const USER_AGENT = 'dsh-mtg-judge/1.2 (MTG Judge Handbook)'
const SPACING_MS = 120
const TIMEOUT_MS = 20_000

let chain = Promise.resolve()
let lastCall = 0

/** Serialize Scryfall calls so a burst of tool calls stays inside the rate limit. */
function scheduled(operation) {
  const run = chain.then(async () => {
    const wait = SPACING_MS - (Date.now() - lastCall)
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
    lastCall = Date.now()
    return operation()
  })
  chain = run.catch(() => undefined)
  return run
}

/**
 * GET a Scryfall endpoint and return parsed JSON, or `undefined` on any failure.
 * @param {string} endpoint path beginning with `/`
 * @param {Record<string, string>} [params]
 * @returns {Promise<any | undefined>}
 */
export function scryfallGet(endpoint, params) {
  const url = new URL(BASE + endpoint)
  for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value)
  return scheduled(async () => {
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal,
      })
      if (!response.ok) return undefined
      const body = await response.json()
      if (body === null || typeof body !== 'object') return undefined
      if (body.object === 'error') return undefined
      return body
    } catch {
      return undefined
    }
  })
}
