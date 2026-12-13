/**
 * Card-specific WotC rulings (the Oracle FAQ text Scryfall serves), cached in the
 * materials directory so repeated judge lookups stay offline.
 */

import { normalizeName } from './text.js'
import { scryfallGet } from './net.js'

/** A cached rulings payload is trusted for this long before refetching. */
const CACHE_TTL_SECONDS = 86_400

/** Empty rulings answer, so the tool always returns the same keys. */
function emptyResult() {
  return {
    found: false,
    card: { name: '', chineseName: '', scryfallId: '' },
    rulings: [],
    source: 'none',
    fetchedAt: '',
    note: '',
  }
}

/** Normalize both the shipped cache shape and a fresh Scryfall answer. */
function payloadToResult(payload, source, note) {
  const card = payload.card ?? {}
  const rulings = Array.isArray(payload.rulings) ? payload.rulings : []
  return {
    found: true,
    card: {
      name: card.name ?? '',
      chineseName: card.chineseName ?? card.cn ?? '',
      scryfallId: card.scryfallId ?? card.scryfall_id ?? '',
    },
    rulings: rulings
      .map(entry => ({
        publishedAt: entry.publishedAt ?? entry.published_at ?? '',
        comment: entry.comment ?? '',
      }))
      .filter(entry => entry.comment.length > 0)
      .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0)),
    source,
    fetchedAt: payload.fetchedAt ?? payload.fetched_at ?? '',
    note,
  }
}

/** Whether a cached payload describes the card that was asked for. */
function sameCard(cachedName, wantedName) {
  const cached = normalizeName(cachedName)
  const wanted = normalizeName(wantedName)
  return !wanted || cached === wanted
}

/**
 * @param {ReturnType<import('./data.js').createDataLayer>} data
 * @param {ReturnType<import('./cards.js').createCardService>} cards
 */
export function createRulingsService(data, cards) {
  /**
   * Look up the official rulings for one card.
   * @param {string} query English/Chinese name or Scryfall id
   * @param {{ refresh?: boolean, cacheOnly?: boolean }} [options] `cacheOnly` answers from
   *   the local cache alone, so a summary board stays instant
   */
  async function get(query, options = {}) {
    const raw = typeof query === 'string' ? query.trim() : ''
    const refresh = options.refresh === true

    let stale
    // A local id can serve a cache hit without touching the network.
    const local = await cards.lookup(raw, { allowNetwork: false })
    const localCard = local.card === null
      ? { name: '', chineseName: '', scryfallId: '' }
      : { name: local.card.name, chineseName: local.card.chineseName, scryfallId: local.card.scryfallId }

    if (local.candidates.length || local.matchedBy === 'fuzzy') return { ...emptyResult(), note:'请先确认完整牌名。' }
    if (!refresh && localCard.scryfallId !== '') {
      const cached = await data.readRulings(localCard.scryfallId, Infinity)
      if (cached !== undefined) {
        const result = payloadToResult(cached, 'cache', '')
        if (sameCard(result.card.name, localCard.name)) {
          if (result.card.name === '') result.card.name = localCard.name
          if (result.card.chineseName === '') result.card.chineseName = localCard.chineseName
          if (result.rulings.length === 0) result.note = '该牌没有官方单卡裁定记录。'
          if (Date.now() - Date.parse(result.fetchedAt) < CACHE_TTL_SECONDS * 1000) return result
          result.source = 'stale'
          result.note = '历史缓存，须核对最新释疑和现行 CR，不能单独用于裁决。'
          if (data.offline || options.cacheOnly) return result
          stale = result
        }
      }
    }

    if (options.cacheOnly === true) {
      return { ...emptyResult(), card: localCard, note: '本地还没有这张牌的裁定缓存。' }
    }

    if (data.offline) {
      return {
        ...emptyResult(),
        card: localCard,
        note: '离线模式：本地没有与该牌对应的裁定缓存。',
      }
    }

    const resolved = await cards.resolveScryfallId(raw, { allowNetwork: true })
    if (resolved === undefined || resolved.scryfallId === '') {
      return { ...emptyResult(), note: `无法把「${raw}」解析成具体牌张，请先用 mtg_card 确认牌名。` }
    }
    const scryfallId = resolved.scryfallId
    const card = {
      name: resolved.name || localCard.name,
      chineseName: resolved.chineseName || localCard.chineseName,
      scryfallId,
    }

    if (!refresh && scryfallId !== localCard.scryfallId) {
      const cached = await data.readRulings(scryfallId, CACHE_TTL_SECONDS)
      if (cached !== undefined) {
        const result = payloadToResult(cached, 'cache', '')
        if (sameCard(result.card.name, card.name)) {
          if (result.card.name === '') result.card.name = card.name
          if (result.card.chineseName === '') result.card.chineseName = card.chineseName
          if (result.rulings.length === 0) result.note = '该牌没有官方单卡裁定记录。'
          if (Date.now() - Date.parse(result.fetchedAt) < CACHE_TTL_SECONDS * 1000) return result
        }
      }
    }

    const payload = await scryfallGet(`/cards/${scryfallId}/rulings`)
    const entries = Array.isArray(payload?.data) ? payload.data : undefined
    if (entries === undefined) {
      return stale ?? { ...emptyResult(), card, note: 'Scryfall 暂时无法访问，且本地没有该牌裁定缓存。' }
    }

    const fetchedAt = new Date().toISOString()
    const stored = {
      card,
      rulings: entries.filter(entry => entry.source === 'wotc').map(entry => ({
        publishedAt: entry.published_at ?? '',
        comment: entry.comment ?? '',
      })),
      source: 'scryfall',
      fetchedAt,
    }
    await data.writeRulings(scryfallId, stored)
    const result = payloadToResult(stored, 'scryfall', '')
    if (result.rulings.length === 0) result.note = '该牌没有官方单卡裁定记录。'
    return result
  }

  return { get }
}
