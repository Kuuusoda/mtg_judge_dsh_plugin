/** Small pure helpers shared by every tool implementation. */

/**
 * Normalize a card or rule name the way the index sources do: lowercase, then keep
 * only ASCII letters, digits, and CJK ideographs. Apostrophes, commas, and accents
 * therefore never prevent a match.
 * @param {string} name
 * @returns {string}
 */
export function normalizeName(name) {
  if (typeof name !== 'string' || name.length === 0) return ''
  return name.toLowerCase().trim().replace(/[^a-z0-9\u4e00-\u9fff]/gu, '')
}

/**
 * Decide whether text is predominantly Chinese, matching the source tooling.
 * @param {string} text
 * @returns {'zh' | 'en'}
 */
export function detectLanguage(text) {
  const source = typeof text === 'string' ? text : ''
  const cjk = (source.match(/[\u4e00-\u9fff]/gu) ?? []).length
  const total = source.trim().length
  return total > 0 && cjk / total > 0.5 ? 'zh' : 'en'
}

/**
 * Levenshtein distance with an early exit once the best possible row exceeds `limit`.
 * @param {string} a
 * @param {string} b
 * @param {number} limit
 * @returns {number} the distance, or `limit + 1` when it certainly exceeds `limit`
 */
export function boundedLevenshtein(a, b, limit) {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  const previous = new Array(b.length + 1)
  const current = new Array(b.length + 1)
  for (let j = 0; j <= b.length; j++) previous[j] = j
  for (let i = 1; i <= a.length; i++) {
    current[0] = i
    let rowMin = current[0]
    const charA = a[i - 1]
    for (let j = 1; j <= b.length; j++) {
      const cost = charA === b[j - 1] ? 0 : 1
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost)
      if (current[j] < rowMin) rowMin = current[j]
    }
    if (rowMin > limit) return limit + 1
    for (let j = 0; j <= b.length; j++) previous[j] = current[j]
  }
  return previous[b.length]
}

const HTML_ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
}

/**
 * Remove inline HTML (the rules corpus marks up rule anchors) and decode the few
 * entities it uses, so results read as plain rules text.
 * @param {string} text
 * @returns {string}
 */
export function stripMarkup(text) {
  if (typeof text !== 'string') return ''
  return text
    .replace(/<[^>]*>/gu, '')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/gu, entity => HTML_ENTITIES[entity] ?? entity)
    .replace(/\u00a0/gu, ' ')
    .trim()
}

/**
 * Cut text at a character budget without splitting a surrogate pair.
 * @param {string} text
 * @param {number} max
 * @returns {{ text: string, truncated: boolean }}
 */
export function truncate(text, max) {
  const source = typeof text === 'string' ? text : ''
  if (source.length <= max) return { text: source, truncated: false }
  let end = Math.max(0, max)
  const code = source.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) end -= 1
  return { text: `${source.slice(0, end)}…`, truncated: true }
}

/**
 * Collapse runs of whitespace so snippets stay on one logical line.
 * @param {string} text
 * @returns {string}
 */
export function oneLine(text) {
  return (typeof text === 'string' ? text : '').replace(/\s+/gu, ' ').trim()
}

/**
 * Build a short window around the first occurrence of a needle.
 * @param {string} text
 * @param {number} index
 * @param {number} radius
 * @returns {string}
 */
export function excerptAround(text, index, radius = 90) {
  const start = Math.max(0, index - radius)
  const end = Math.min(text.length, index + radius)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return `${prefix}${oneLine(text.slice(start, end))}${suffix}`
}
