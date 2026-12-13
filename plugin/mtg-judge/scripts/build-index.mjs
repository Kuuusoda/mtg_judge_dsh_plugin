#!/usr/bin/env node
/**
 * Build the compact card index the plugin reads at runtime.
 *
 * Inputs (under <materials>/source):
 *   card_name_index.json  — normalized English name -> full oracle card record
 *   mtgch_name_index.json — 33k+ English <-> Chinese name roster with scryfall ids
 *
 * Outputs (under <materials>/index):
 *   cards.json — oracle text and P/T per normalized English name
 *   names.json — English -> {cn, scryfall id, image} and Chinese -> English
 *
 * Usage:
 *   node scripts/build-index.mjs [materialsDir]
 */

import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Same normalization the source tooling uses: lowercase, ASCII alphanumerics and CJK only. */
function normalizeName(name) {
  if (!name) return ''
  return name.toLowerCase().trim().replace(/[^a-z0-9\u4e00-\u9fff]/gu, '')
}

/** Formats worth reporting for judging, keyed by the Scryfall legality field. */
function splitLegalities(legalities) {
  const legal = []
  const banned = []
  for (const [format, status] of Object.entries(legalities ?? {})) {
    if (status === 'legal') legal.push(format)
    else if (status === 'banned' || status === 'restricted') banned.push(`${format}:${status}`)
  }
  legal.sort()
  banned.sort()
  return { legal, banned }
}

async function main() {
  const materialsDir = resolve(process.argv[2] ?? join(packageDir, '..', '..', 'materials'))
  const sourceDir = join(materialsDir, 'source')
  const indexDir = join(materialsDir, 'index')

  const cardSource = JSON.parse(await readFile(join(sourceDir, 'card_name_index.json'), 'utf8'))
  const roster = await readRoster(sourceDir)

  const cards = {}
  for (const [key, card] of Object.entries(cardSource)) {
    const { legal, banned } = splitLegalities(card.legalities)
    cards[key] = {
      n: card.name,
      tl: card.type_line,
      o: card.oracle_text ?? '',
      m: card.mana_cost ?? '',
      c: card.cmc ?? 0,
      ci: card.color_identity ?? [],
      kw: card.keywords ?? [],
      p: card.power ?? null,
      t: card.toughness ?? null,
      l: card.loyalty ?? null,
      r: card.rarity ?? '',
      s: card.set_name ?? '',
      d: card.released_at ?? '',
      lg: legal,
      bn: banned,
    }
  }

  const byEn = {}
  for (const [key, record] of Object.entries(roster.by_en ?? {})) {
    byEn[key] = {
      ...(record.en ? { en: record.en } : {}),
      ...(record.cn ? { cn: record.cn } : {}),
      ...(record.scryfall_id ? { id: record.scryfall_id } : {}),
      ...(record.image ? { img: record.image } : {}),
      ...(record.faces ? { faces: record.faces.map(face => ({ en: face.en, cn: face.cn })) } : {}),
    }
  }

  // Split / double-faced cards are indexed under their full printed name, so a judge
  // asking for one face ("Delver of Secrets") needs a route to the whole card.
  const faceAlias = {}
  for (const [key, card] of Object.entries(cards)) {
    if (!card.n.includes(' // ')) continue
    for (const faceName of card.n.split(' // ')) {
      const faceKey = normalizeName(faceName)
      if (faceKey && faceAlias[faceKey] === undefined) faceAlias[faceKey] = key
    }
  }

  // Chinese name -> normalized English name. A Chinese name that resolves to a card
  // the oracle snapshot knows is strictly more useful, so prefer it.
  const byCn = {}
  for (const [key, record] of Object.entries(roster.by_cn ?? {})) {
    const enKey = normalizeName(record.en ?? '')
    if (!enKey) continue
    const better = cards[enKey] !== undefined
    if (byCn[key] === undefined || better) byCn[key] = enKey
  }

  // Fill in Chinese names for oracle cards the roster maps by English name only.
  for (const [key, card] of Object.entries(cards)) {
    const record = byEn[key]
    if (record?.cn) card.cn = record.cn
    if (record?.cn) {
      const cnKey = normalizeName(record.cn)
      if (cnKey && byCn[cnKey] === undefined) byCn[cnKey] = key
    }
  }

  // A roster built without `by_cn` (the compact, committed form) still carries
  // every Chinese name; index those too so non-oracle entries stay searchable.
  for (const [key, record] of Object.entries(byEn)) {
    const cnKey = normalizeName(record?.cn ?? '')
    if (cnKey && byCn[cnKey] === undefined) byCn[cnKey] = key
  }

  await mkdir(indexDir, { recursive: true })
  const generatedAt = new Date().toISOString()
  const meta = {
    generatedAt,
    cardCount: Object.keys(cards).length,
    nameCount: Object.keys(byEn).length,
    chineseNameCount: Object.keys(byCn).length,
    sources: {
      cards: await describe('source/card_name_index.json', join(sourceDir, 'card_name_index.json')),
      names: await describe('source/mtgch_name_index.json', join(sourceDir, 'mtgch_name_index.json')),
    },
  }

  await writeFile(join(indexDir, 'cards.json'), JSON.stringify({ meta, cards }), 'utf8')
  await writeFile(join(indexDir, 'names.json'), JSON.stringify({ meta, byEn, byCn, faceAlias }), 'utf8')

  process.stdout.write(
    `built ${meta.cardCount} cards, ${meta.nameCount} English names, ${meta.chineseNameCount} Chinese names, `
    + `${Object.keys(faceAlias).length} face aliases -> ${indexDir}\n`,
  )
}

/**
 * The Chinese roster has no public bulk source, so it is optional: without it
 * English names and oracle text still build, and Chinese names stay empty.
 * @param {string} sourceDir
 */
async function readRoster(sourceDir) {
  const file = join(sourceDir, 'mtgch_name_index.json')
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    process.stdout.write('未找到 mtgch_name_index.json，中文牌名将留空。\n')
    return { by_en: {}, by_cn: {} }
  }
}

/** Describe one input with a repository-relative path so indexes never leak local paths. */
async function describe(relativePath, absolutePath) {
  try {
    const info = await stat(absolutePath)
    return { path: relativePath, bytes: info.size, modifiedAt: info.mtime.toISOString() }
  } catch {
    return { path: relativePath, bytes: 0, modifiedAt: null, missing: true }
  }
}

await main()
