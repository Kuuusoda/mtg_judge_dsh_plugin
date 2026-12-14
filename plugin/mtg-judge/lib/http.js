/**
 * The JSON API behind the right-Sidebar panel.
 *
 * One prefix route (`/mtg-judge/api`) serves what the panel needs: the document
 * inventory, one document section, a card with its rulings, keyword search, and
 * proxied card images (the page's own origin is the only allowed image source).
 */

import { makeBrief } from './brief.js'
import { truncate } from './text.js'

/** Largest section body the panel receives in one response. */
const MAX_SECTION_CHARS = 60_000

/** Bounds for the surrounding rule block returned with a CR lookup. */
const MAX_CONTEXT_BLOCKS = 80
const MAX_CONTEXT_CHARS = 40_000

/** Image proxies stay small: card art, not downloads. */
const MAX_IMAGE_BYTES = 3_000_000

/** Hosts the proxy may read card images from. */
const IMAGE_HOSTS = new Set(['images.mtgch.com', 'cards.scryfall.io', 'c1.scryfall.com', 'api.scryfall.com'])

/**
 * Scryfall's image CDN answers Node's default `node` User-Agent with 400, which
 * turned every proxied card image into a 502. Identify the reader instead.
 */
const IMAGE_USER_AGENT = 'dsh-mtg-judge/1.2.1 (+https://github.com/Kuusoda/mtg_judge_dsh_plugin)'

/** Document groups the panel lists. */
const DOC_GROUPS = [
  { key: 'cr', title: '万智牌完整规则', subtitle: 'Comprehensive Rules' },
  { key: 'mtr', title: '比赛规则 MTR', subtitle: 'Magic Tournament Rules' },
  { key: 'ipg', title: '违规处理方针 IPG', subtitle: 'Infraction Procedure Guide' },
  { key: 'reference', title: '裁判专题', subtitle: 'Judge topic guides' },
]

/** Build a JSON response. */
function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/**
 * Turn every bare rule number in CR text into a link the panel can follow.
 * Existing markdown links are left untouched.
 */
function linkRules(text, entries, self) {
  return text.replace(/\[[^\]]+\]\([^)]+\)|\b(\d{3}(?:\.\d+[a-z]*)?)\b/g, (part, number) =>
    number && number !== self && entries.has(number)
      ? `[${number}](/cr/${number[0]}/#cr${number.replace('.', '-')})`
      : part)
}

/**
 * The rule block a number belongs to: the closest enclosing heading, e.g.
 * 613.8a -> 613, 702.19b -> 702.19. Heading entries are the section titles.
 */
function headingGroup(entries, id) {
  let cursor = id
  while (cursor.length > 0) {
    if (entries.get(cursor)?.heading === true) return cursor
    // 702.19b belongs to the 702.19 heading, not to 702: drop the letter suffix
    // first, then fall back to the enclosing dotted section.
    const letterless = cursor.replace(/[a-z]+$/u, '')
    if (letterless !== cursor) {
      cursor = letterless
      continue
    }
    const cut = cursor.lastIndexOf('.')
    if (cut < 0) break
    cursor = cursor.slice(0, cut)
  }
  return id
}

/**
 * Build the API bound to the corpus services.
 * @param {{
 *   data: ReturnType<import('./data.js').createDataLayer>,
 *   rules: ReturnType<import('./rules.js').createRuleService>,
 *   cards: ReturnType<import('./cards.js').createCardService>,
 *   docs: ReturnType<import('./docs.js').createDocService>,
 *   rulings: ReturnType<import('./rulings.js').createRulingsService>,
 *   activity: ReturnType<import('./activity.js').createActivityLog>,
 * }} services
 */
export function createJudgeApi({ data, rules, cards, docs, rulings, activity }) {
  /** Inventory of every document the panel lists. */
  async function inventory() {
    const { files, sections } = await docs.index()
    const groups = []
    for (const group of DOC_GROUPS) {
      const listed = []
      if (group.key === 'cr') {
        listed.push(...(await rules.index()).files)
      } else {
        for (const file of files.filter(entry => entry.doc === group.key)) {
          listed.push({
            file: file.file,
            title: file.title,
            sections: sections
              .filter(section => section.file === file.file)
              .map(section => ({ id: section.id, title: section.title })),
          })
        }
      }
      groups.push({ ...group, files: listed })
    }
    const meta = (await data.cards()).meta
    const { version, status } = await rules.index()
    return { groups, meta: { version, status, offline:data.offline, cardCount: meta.cardCount, generatedAt: meta.generatedAt } }
  }

  /**
   * One Comprehensive Rules rule, plus the block it lives in. The block is the
   * enclosing section with all of its sibling rules, so a jump keeps the text
   * that gives the cited rule its meaning.
   */
  async function crSection(file, id) {
    const { entries, version, status } = await rules.index()
    const hit = entries.get(id)
    if (!hit || hit.file !== file) return undefined
    const body = hit.heading ? (await rules.query(id, 1000)).results.map(r => r.number + ' ' + r.text).join('\n\n') : hit.text
    const text = linkRules(body, entries, id)
    const group = headingGroup(entries, id)
    const blocks = []
    let used = 0
    let truncated = false
    for (const [number, rule] of entries) {
      const suffix = number.startsWith(group) ? number.slice(group.length) : undefined
      const inGroup = number === group || suffix?.startsWith('.') === true ||
        (suffix !== undefined && /^[a-z]+$/u.test(suffix))
      if (!inGroup) continue
      if (blocks.length >= MAX_CONTEXT_BLOCKS || used + rule.text.length > MAX_CONTEXT_CHARS) {
        truncated = true
        break
      }
      const body = linkRules(rule.text, entries, number)
      used += body.length
      blocks.push({ number, text: body, heading: rule.heading, target: number === id })
    }
    // A very long section may hit the budget before the cited rule; keep the
    // target so the jump still has something to highlight.
    if (!blocks.some(block => block.target) && hit !== undefined) {
      blocks.push({ number: id, text, heading: hit.heading, target: true })
    }
    return { id, title: 'CR ' + id, file, text, version, status,
      context: { id: group, blocks, truncated } }
  }

  /** One MTR / IPG / topic-guide section. */
  async function policySection(file, id) {
    const { sections } = await docs.index()
    const section = sections.find(candidate => candidate.file === file && String(candidate.id) === String(id))

    if (section === undefined) return undefined
    return { id: section.id, title: section.title, file: section.file, text: section.body, edition: section.doc==='mtr'?'2026-02-27':section.doc==='ipg'?'2024-09-23':'' }
  }

  /** Card lookup plus its official rulings, with a proxied image address. */
  async function card(name) {
    const result = await cards.lookup(name, { allowNetwork: true })
    if (!result.found || result.card === null) {
      return { found: false, card: null, candidates: result.candidates, rulings: [], note: result.note }
    }
    const picked = result.card
    const direct = picked.imageUrl.length > 0
      ? picked.imageUrl
      : picked.scryfallId.length > 0
        ? `https://cards.scryfall.io/normal/front/${picked.scryfallId[0]}/${picked.scryfallId[1]}/${picked.scryfallId}.jpg`
        : ''
    const rulingResult = await rulings.get(picked.name.length > 0 ? picked.name : name)
    return {
      found: true,
      card: {
        name: picked.name,
        chineseName: picked.chineseName,
        typeLine: picked.typeLine,
        manaCost: picked.manaCost,
        manaValue: picked.manaValue,
        oracleText: picked.oracleText,
        power: picked.power,
        toughness: picked.toughness,
        loyalty: picked.loyalty,
        keywords: picked.keywords,
        legalFormats: picked.legalFormats,
        bannedFormats: picked.bannedFormats,
        setName: picked.setName,
        rarity: picked.rarity,
        scryfallId: picked.scryfallId,
        faces: picked.faces,
        image: !data.offline && direct.length > 0 ? `/mtg-judge/api/image?u=${encodeURIComponent(direct)}` : '',
      },
      candidates: [],
      rulings: rulingResult.rulings, fetchedAt:rulingResult.fetchedAt, rulingStatus:rulingResult.source,
      note: [result.note, rulingResult.note].filter(part => part.length > 0).join(' '),
    }
  }

  /** Keyword search inside one scope. */
  async function search(query, scope) {
    if (scope === 'cr') {
      const rule = await rules.query(query, 8)
      const items = rule.results.filter(r=>r.number || r.slug).map((entry) => ({
        kind: 'rule',
        id: entry.number ?? entry.slug,
        title: entry.number !== undefined && entry.number !== '' ? `规则 ${entry.number}` : (entry.title ?? ''),
        snippet: truncate(entry.text ?? entry.excerpt ?? '', 320).text,
        file: entry.file ?? entry.source,
      }))
      return { scope, kind: rule.kind, items }
    }
    const doc = await docs.query({ query, doc: scope === 'all' ? 'all' : scope, limit: 10 })
    const items = (doc.matches ?? []).map(entry => ({
      kind: 'doc',
      id: entry.id,
      title: entry.title,
      snippet: truncate(entry.snippet, 320).text,
      doc: entry.doc,
      file: entry.file ?? '',
    }))
    if (doc.kind === 'section' && doc.section !== null) {
      items.unshift({
        kind: 'doc',
        id: doc.section.id,
        title: doc.section.title,
        snippet: '',
        doc: doc.section.doc,
        file: doc.section.file,
      })
    }
    return { scope, kind: doc.kind, items }
  }

  /** Stream one allow-listed card image through this origin. */
  async function image(url) {
    let parsed
    try {
      parsed = new URL(url)
    } catch {
      return new Response('bad url', { status: 400 })
    }
    if (parsed.protocol !== 'https:' || !IMAGE_HOSTS.has(parsed.hostname)) {
      return new Response('host not allowed', { status: 403 })
    }
    if (data.offline) return new Response(null,{status:404})
    try {
      const upstream = await fetch(parsed, {
        headers: {
          'user-agent': IMAGE_USER_AGENT,
          accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(15_000),
      })
      const type = upstream.headers.get('content-type') ?? ''
      if (!upstream.ok || !type.startsWith('image/')) return new Response('not an image', { status: 502 })
      const bytes = await upstream.arrayBuffer()
      if (bytes.byteLength > MAX_IMAGE_BYTES) return new Response('too large', { status: 502 })
      return new Response(bytes, {
        status: 200,
        headers: { 'content-type': type, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' },
      })
    } catch {
      return new Response('upstream failed', { status: 502 })
    }
  }

  /** Answer one GET/HEAD request below the route prefix. */
  async function resource(request) {
    const url = new URL(request.url, 'http://127.0.0.1')
    const route = url.pathname.replace(/^\/mtg-judge\/api/u, '')
    const param = name => url.searchParams.get(name) ?? ''

    try {
      switch (route) {
        case '/inventory':
          return json(await inventory())
        case '/section': {
          const file = param('file')
          const id = param('id')
          if (id === '') return json({ error: 'id is required' }, 400)
          if (file === 'concepts/' + id + '.md') {
            const page = (await data.concepts()).find(p => p.slug === id)
            if (!page) return json({error:'unknown concept'},404)
            return json({id, file, title:page.title, text:page.content, commentary:true})
          }
          const section = file.startsWith('cr/')
            ? await crSection(file, id)
            : await policySection(file, id)
          if (section === undefined) return json({ error: 'section not found' }, 404)
          const bounded = truncate(section.text, MAX_SECTION_CHARS)
          return json({ ...section, text: bounded.text, chars: section.text.length, truncated: bounded.truncated })
        }
        case '/card': {
          const name = param('name')
          if (name === '') return json({ error: 'name is required' }, 400)
          return json(await card(name))
        }
        case '/search': {
          const query = param('q')
          if (query === '') return json({ error: 'q is required' }, 400)
          return json(await search(query, param('scope') || 'cr'))
        }
        case '/activity':
          return json(activity.read())
        case '/revision': {
          const { revision, brief } = activity.readBrief()
          return json({ revision, at:brief?.at ?? 0 })
        }
        case '/brief':
          return json(activity.readBrief())
        case '/example': {
          const examples = ['红月和克撒传在场，克撒传会牺牲吗？','红月和约墓，谁先进场有影响吗？']
          const question = examples[param('id')]
          if (typeof question !== 'string') return json({error:'unknown example'},404)
          return json(await makeBrief({cards,rules,rulings,docs}, {question}))
        }
        case '/image':
          return await image(param('u'))
        default:
          return json({ error: 'unknown route' }, 404)
      }
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 500)
    }
  }

  return { resource }
}
