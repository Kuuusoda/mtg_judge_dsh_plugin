/**
 * Card facts and English/Chinese name resolution over the local index, with a
 * Scryfall fallback for cards newer than the index snapshot.
 */

import { boundedLevenshtein, detectLanguage, normalizeName, oneLine } from './text.js'
import { scryfallGet } from './net.js'

/** Empty card shell so every result carries the same keys. */
function emptyCard() {
  return {
    name: '',
    chineseName: '',
    typeLine: '',
    manaCost: '',
    manaValue: null,
    oracleText: '',
    power: null,
    toughness: null,
    loyalty: null,
    keywords: [],
    colorIdentity: [],
    rarity: '',
    setName: '',
    releasedAt: '',
    legalFormats: [],
    bannedFormats: [],
    scryfallId: '',
    imageUrl: '',
    faces: [],
  }
}

/** Project one `index/cards.json` record plus its roster entry into the tool shape. */
function cardFromIndex(record, roster, enKey) {
  const card = emptyCard()
  card.name = record.n ?? enKey ?? ''
  card.chineseName = record.cn ?? roster?.cn ?? ''
  card.typeLine = record.tl ?? ''
  card.manaCost = record.m ?? ''
  card.manaValue = typeof record.c === 'number' ? record.c : null
  card.oracleText = record.o ?? ''
  card.power = record.p ?? null
  card.toughness = record.t ?? null
  card.loyalty = record.l ?? null
  card.keywords = Array.isArray(record.kw) ? record.kw : []
  card.colorIdentity = Array.isArray(record.ci) ? record.ci : []
  card.rarity = record.r ?? ''
  card.setName = record.s ?? ''
  card.releasedAt = record.d ?? ''
  card.legalFormats = Array.isArray(record.lg) ? record.lg : []
  card.bannedFormats = Array.isArray(record.bn) ? record.bn : []
  card.scryfallId = roster?.id ?? ''
  card.imageUrl = roster?.img ?? ''
  card.faces = Array.isArray(roster?.faces) ? roster.faces.filter(face => face.en) : []
  return card
}

/** Project one Scryfall card object into the tool shape. */
function cardFromScryfall(payload) {
  const card = emptyCard()
  const faces = Array.isArray(payload.card_faces) ? payload.card_faces : []
  const primary = faces[0] ?? payload
  card.name = payload.name ?? ''
  card.chineseName = payload.printed_name ?? ''
  card.typeLine = payload.type_line ?? primary.type_line ?? ''
  card.manaCost = payload.mana_cost ?? primary.mana_cost ?? ''
  card.manaValue = typeof payload.cmc === 'number' ? payload.cmc : null
  card.oracleText = payload.oracle_text ?? primary.oracle_text ?? ''
  card.power = payload.power ?? primary.power ?? null
  card.toughness = payload.toughness ?? primary.toughness ?? null
  card.loyalty = payload.loyalty ?? primary.loyalty ?? null
  card.keywords = Array.isArray(payload.keywords) ? payload.keywords : []
  card.colorIdentity = Array.isArray(payload.color_identity) ? payload.color_identity : []
  card.rarity = payload.rarity ?? ''
  card.setName = payload.set_name ?? ''
  card.releasedAt = payload.released_at ?? ''
  const legalities = payload.legalities ?? {}
  card.legalFormats = Object.keys(legalities).filter(format => legalities[format] === 'legal').sort()
  card.bannedFormats = Object.keys(legalities)
    .filter(format => legalities[format] === 'banned' || legalities[format] === 'restricted')
    .sort()
    .map(format => `${format}:${legalities[format]}`)
  card.scryfallId = payload.id ?? ''
  card.imageUrl = payload.image_uris?.normal ?? primary.image_uris?.normal ?? ''
  card.faces = faces.filter(face => face.name).map(face => ({ en: face.name, cn: face.printed_name ?? '' }))
  return card
}

/**
 * Best-effort fuzzy scan over one name map.
 * @param {Record<string, unknown>} map
 * @param {string} needle normalized query
 * @param {{ maxDistance: number, limit: number }} bounds
 * @returns {Array<{ key: string, distance: number }>}
 */
function fuzzyKeys(map, needle, { maxDistance, limit }) {
  if (needle.length < 3) return []
  const hits = []
  for (const key of Object.keys(map)) {
    const distance = boundedLevenshtein(needle, key, maxDistance)
    if (distance <= maxDistance) hits.push({ key, distance })
  }
  hits.sort((a, b) => a.distance - b.distance || a.key.length - b.key.length)
  return hits.slice(0, limit)
}

/** Build the candidate list shown when a lookup needs disambiguation. */
function candidatesFrom(names, keys) {
  return keys.map(({ key }) => {
    const record = names.byEn[key]
    return {
      name: record?.en ?? key,
      chineseName: record?.cn ?? '',
      scryfallId: record?.id ?? '',
    }
  })
}

/**
 * @param {ReturnType<import('./data.js').createDataLayer>} data
 */
export function createCardService(data) {
  function aliasIndex() {
    return data.memo('aliasIndex', async () => {
      const config = await data.aliases()
      const map = new Map()
      for (const [raw, values] of Object.entries(config.aliases ?? config)) {
        const key = normalizeName(raw)
        const targets = [].concat(values).map(normalizeName).filter(Boolean)
        if (key && targets.length) map.set(key, [...new Set([...(map.get(key) ?? []), ...targets])])
      }
      return map
    })
  }

  async function resolve(raw) {
    const [names, cards, aliases] = await Promise.all([data.names(), data.cards(), aliasIndex()])
    const key = normalizeName(raw.normalize('NFKC'))
    if (Object.hasOwn(names.byCn,key)) return { key: names.byCn[key], method:'chinese-name' }
    if (Object.hasOwn(names.byEn,key) || Object.hasOwn(cards.cards,key)) return { key, method:'exact' }
    const matches = aliases.get(key) ?? []
    if (!matches.length) return {}
    if (matches.length === 1 && (names.byEn[matches[0]] || cards.cards[matches[0]])) return { key: matches[0], method:'alias' }
    return { candidates: candidatesFrom(names, matches.map(key => ({key}))) }
  }

  // Only infer distinctive full names or curated aliases. A longer name always
  // wins over a nickname inside it, e.g. 红月贤者 / 红月.
  async function mentions(question) {
    const [names, aliases] = await Promise.all([data.names(), aliasIndex()])
    const hits = []
    for (const match of question.matchAll(/「([^」]+)」|《([^》]+)》|\[\[([^\]]+)\]\]/g)) hits.push(match[1] || match[2] || match[3])
    const input = question.normalize('NFKC').replace(/[’‘]/g,"'").slice(0,1200)
    for (let i = 0; i < input.length; i++) {
      if (!/[a-z0-9\u4e00-\u9fff]/i.test(input[i])) continue
      if (/[a-z0-9]/i.test(input[i]) && /[a-z0-9]/i.test(input[i-1] ?? '')) continue
      for (let j = Math.min(i+65,input.length); j > i+1; j--) {
        const part = input.slice(i,j)
        if (!/[a-z0-9\u4e00-\u9fff]$/i.test(part)) continue
        const key = normalizeName(part)
        const en = names.byEn[key]?.en
        const full = en && en.length >= 6 && en.toLowerCase() === part.toLowerCase() && !/[a-z0-9]/i.test(input[j] ?? '')
        const cn = names.byCn[key] && part === key && (key.length >= 3 || key === '变境')
        if (!cn && !full && !(aliases.has(key) && !/[、，。！？+]/.test(part) && !/[a-z0-9]$/i.test(part + (input[j] ?? ' ')))) continue
        hits.push(part)
        i = j-1
        break
      }
    }
    return [...new Set(hits)].slice(0,6)
  }

  /** Resolve one English key to a card payload from the local index only. */
  async function fromLocal(enKey) {
    const [cards, names] = await Promise.all([data.cards(), data.names()])
    const roster = names.byEn[enKey]
    const aliasKey = names.faceAlias?.[enKey]
    const recordKey = cards.cards[enKey] !== undefined ? enKey : aliasKey
    const record = recordKey === undefined ? undefined : cards.cards[recordKey]
    if (record === undefined && roster === undefined) return undefined
    const card = cardFromIndex(record ?? {}, roster, roster?.en ?? enKey)
    if (!card.name) card.name = enKey
    return { card, hasOracleText: record !== undefined }
  }

  /**
   * Double-faced and split cards carry one oracle text per face, which the compact
   * index cannot hold; fill it in from Scryfall once, keyed by the card's id.
   */
  async function enrichFaces(card) {
    if (card.oracleText.length > 0 || card.scryfallId.length === 0) return card
    if (!card.typeLine.includes('//') && card.faces.length < 2) return card
    const payload = await scryfallGet(`/cards/${card.scryfallId}`)
    const faces = Array.isArray(payload?.card_faces) ? payload.card_faces : []
    if (faces.length < 2) return card
    card.oracleText = faces
      .map(face => `【${face.printed_name ?? face.name ?? ''}】\n${face.oracle_text ?? ''}`.trim())
      .join('\n\n')
    card.typeLine = faces.map(face => face.type_line ?? '').filter(Boolean).join(' // ')
    card.power = faces[0]?.power ?? card.power
    card.toughness = faces[0]?.toughness ?? card.toughness
    return card
  }

  /** Explain a card whose oracle text is missing from the compact index. */
  function textNote(card, hasRecord) {
    if (card.oracleText.length > 0) return ''
    if (card.typeLine.includes('//')) {
      return '该牌为双面/连体牌，紧凑索引不含逐面规则文本；联网时会从 Scryfall 补齐，离线时请按牌面名称分别确认。'
    }
    return hasRecord
      ? '该牌在本地索引中没有规则文本。'
      : '本地 Oracle 牌库尚未收录此牌，仅提供名册信息，规则文本为空。'
  }

  /**
   * Look up one card by English or Chinese name.
   * @param {string} query
   * @param {{ allowNetwork?: boolean }} [options]
   */
  async function lookup(query, options = {}) {
    const raw = typeof query === 'string' ? query.trim() : ''
    if (raw.length === 0) throw new Error('请提供牌名（中文或英文）。')
    const allowNetwork = options.allowNetwork !== false && data.offline !== true
    const language = detectLanguage(raw)
    const names = await data.names()
    const needle = normalizeName(raw)

    const { key: enKey, method, candidates } = await resolve(raw)
    if (candidates) return { found:false, matchedBy:null, card:null, candidates, note:'这个简称有多种可能，请确认完整牌名。' }
    if (enKey !== undefined) {
      const local = await fromLocal(enKey)
      if (local) {
        if (allowNetwork) await enrichFaces(local.card)
        return {
          found: true,
          matchedBy: method,
          card: local.card,
          candidates: [],
          note: [method === 'alias' ? `按俗称「${raw}」识别为「${local.card.chineseName || local.card.name}」。` : '', textNote(local.card, local.hasOracleText)].filter(Boolean).join(' '),
        }
      }
    }

    const fuzzy = fuzzyKeys(language === 'zh' ? names.byCn : names.byEn, needle, {
      maxDistance: needle.length >= 8 ? 2 : 1,
      limit: 5,
    })
    if (language === 'en' && fuzzy.length === 1 && fuzzy[0].distance <= 1) {
      const target = language === 'zh' ? names.byCn[fuzzy[0].key] : fuzzy[0].key
      const local = target === undefined ? undefined : await fromLocal(target)
      if (local) {
        if (allowNetwork) await enrichFaces(local.card)
        return {
          found: true,
          matchedBy: 'fuzzy',
          card: local.card,
          candidates: [],
          note: `按拼写近似匹配到「${local.card.chineseName || local.card.name}」。`,
        }
      }
    }
    if (fuzzy.length > 0) {
      return {
        found: false,
        matchedBy: null,
        card: null,
        candidates: candidatesFrom(names, fuzzy.map(hit => ({ key: language === 'zh' ? (names.byCn[hit.key] ?? hit.key) : hit.key }))),
        note: '未精确命中；`candidates` 是拼写最接近的牌名，请确认后重试。',
      }
    }

    if (!allowNetwork) {
      return { found: false, matchedBy: null, card: null, candidates: [], note: '本地牌库未收录，联网查询已关闭。' }
    }

    const remote = language === 'zh'
      ? await scryfallGet('/cards/search', { q: `lang:zhs "${raw}"`, unique: 'prints' })
      : undefined
    const remoteCard = Array.isArray(remote?.data) ? remote.data.find(hit => normalizeName(hit.printed_name) === needle) : undefined
    const payload = remoteCard ?? (language === 'en' ? await scryfallGet('/cards/named', { exact: raw }) : undefined)
    if (payload !== undefined) {
      const card = cardFromScryfall(payload)
      if (language === 'zh' && card.chineseName === '') card.chineseName = raw
      return { found: true, matchedBy: 'scryfall', card, candidates: [], note: '结果来自 Scryfall 联网查询。' }
    }

    return { found: false, matchedBy: null, card: null, candidates: [], note: '本地索引与 Scryfall 均未找到该牌。' }
  }

  /**
   * Translate a card name between English and Chinese.
   * @param {string} query
   * @param {{ allowNetwork?: boolean }} [options]
   */
  async function translate(query, options = {}) {
    const raw = typeof query === 'string' ? query.trim() : ''
    if (raw.length === 0) throw new Error('请提供牌名（中文或英文）。')
    const allowNetwork = options.allowNetwork !== false && data.offline !== true
    const language = detectLanguage(raw)
    const names = await data.names()
    const needle = normalizeName(raw)

    const { key: enKey, method, candidates } = await resolve(raw)
    if (candidates) return { found:false, englishName:'', chineseName:'', scryfallId:'', imageUrl:'', faces:[], source:'ambiguous', candidates }
    if (enKey) {
      const record = names.byEn[enKey]
      const item = (await data.cards()).cards[enKey]
      const cn = record?.cn || item?.cn || ''
      return { found:true, englishName: record?.en || item?.n || enKey, chineseName: cn,
        scryfallId: record?.id || '', imageUrl: record?.img || '', faces: record?.faces ?? [],
        source: method === 'alias' ? method : cn ? 'local' : 'no_translation', candidates:[] }
    }

    const fuzzy = fuzzyKeys(language === 'zh' ? names.byCn : names.byEn, needle, {
      maxDistance: needle.length >= 8 ? 2 : 1,
      limit: 5,
    })
    if (fuzzy.length > 0) {
      const keys = fuzzy.map(hit => (language === 'zh' ? (names.byCn[hit.key] ?? hit.key) : hit.key))
      return {
        found: false,
        englishName: '',
        chineseName: '',
        scryfallId: '',
        imageUrl: '',
        faces: [],
        source: 'none',
        candidates: candidatesFrom(names, keys.map(key => ({ key }))),
      }
    }

    if (!allowNetwork) {
      return { found: false, englishName: '', chineseName: '', scryfallId: '', imageUrl: '', faces: [], source: 'none', candidates: [] }
    }

    const search = await scryfallGet('/cards/search', { q: `lang:zhs "${raw}"`, unique: 'prints' })
    const hit = Array.isArray(search?.data) ? search.data.find(card => card.printed_name && normalizeName(language === 'zh' ? card.printed_name : card.name) === needle) : undefined
    if (hit !== undefined) {
      const printed = hit.printed_name ?? ''
      return {
        found: true,
        englishName: hit.name ?? '',
        chineseName: language === 'zh' ? raw : printed,
        scryfallId: hit.id ?? '',
        imageUrl: hit.image_uris?.normal ?? '',
        faces: [],
        source: 'scryfall',
        candidates: [],
      }
    }
    if (language === 'en') {
      // Keep the English name only when Scryfall confirms the card exists without a
      // Chinese printing; an unknown spelling must not come back as a translation.
      const exact = await scryfallGet('/cards/named', { exact: raw })
      if (exact !== undefined) {
        return {
          found: true,
          englishName: oneLine(exact.name ?? raw),
          chineseName: '',
          scryfallId: exact.id ?? '',
          imageUrl: exact.image_uris?.normal ?? '',
          faces: [],
          source: 'no_translation',
          candidates: [],
        }
      }
    }
    return { found: false, englishName: '', chineseName: '', scryfallId: '', imageUrl: '', faces: [], source: 'none', candidates: [] }
  }

  /**
   * Resolve a name (or UUID) to the Scryfall id used by the rulings endpoint.
   *
   * The local roster can point at a rebalanced (Alchemy) printing whose printed name
   * differs from the requested one, so an online resolution prefers Scryfall's own
   * name lookup and only falls back to the local id.
   * @param {string} query
   * @param {{ allowNetwork?: boolean }} [options]
   */
  async function resolveScryfallId(query, options = {}) {
    const raw = typeof query === 'string' ? query.trim() : ''
    if (raw.length === 0) return undefined
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(raw)) {
      return { scryfallId: raw, name: '', chineseName: '' }
    }

    const local = await lookup(raw, { allowNetwork: false })
    const localHit = local.card?.scryfallId
      ? { scryfallId: local.card.scryfallId, name: local.card.name, chineseName: local.card.chineseName }
      : undefined

    if (options.allowNetwork === false || data.offline) return localHit

    if (local.candidates.length || local.matchedBy === 'fuzzy') return undefined
    const payload = localHit || detectLanguage(raw) === 'en'
      ? await scryfallGet('/cards/named', { exact: localHit?.name || raw })
      : (await lookup(raw))?.card
    if (payload?.scryfallId) return payload
    if (payload?.id && (!localHit || normalizeName(payload.name) === normalizeName(localHit.name))) {
      return {
        scryfallId: payload.id,
        name: oneLine(payload.name ?? localHit?.name ?? ''),
        chineseName: payload.printed_name ?? localHit?.chineseName ?? '',
      }
    }
    return localHit
  }

  return { lookup, translate, resolveScryfallId, mentions }
}
