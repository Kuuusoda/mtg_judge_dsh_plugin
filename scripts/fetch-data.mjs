#!/usr/bin/env node
/**
 * Populate the corpus files that are deliberately kept out of git.
 *
 *   node scripts/fetch-data.mjs                 # 英文 CR 快照 + Scryfall 牌张快照 + 重建索引
 *   node scripts/fetch-data.mjs --skip-cr       # 只更新牌张
 *   node scripts/fetch-data.mjs --skip-cards    # 只更新 CR
 *   node scripts/fetch-data.mjs --no-build      # 只下载，不构建索引
 *   node scripts/fetch-data.mjs --dir <目录>    # 指定 materials 目录
 *
 * 仓库里已包含中英对照规则章节、MTR/IPG、概念页与 `source/current-cr.txt`。
 * 这里补的是两份可以随时重建的内容：官方英文 CR 快照，以及由 Scryfall 公共
 * bulk 数据生成的名册快照。中文牌名还需要 `source/mtgch_name_index.json`，
 * 它没有公开的批量来源，脚本不会覆盖已存在的文件。
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'
import { Readable } from 'node:stream'
import { spawn } from 'node:child_process'
import readline from 'node:readline'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const USER_AGENT = 'dsh-mtg-judge/1.2 (MTG Judge Handbook)'
const RULES_PAGE = 'https://magic.wizards.com/en/rules'
const BULK_API = 'https://api.scryfall.com/bulk-data'
const TIMEOUT_MS = 120_000

/** Same normalization used by build-index.mjs and the runtime lookup. */
function normalizeName(name) {
  if (!name) return ''
  return name.toLowerCase().trim().replace(/[^a-z0-9\u4e00-\u9fff]/gu, '')
}

function usage() {
  process.stdout.write(
    '用法: node scripts/fetch-data.mjs [--dir <materials>] [--skip-cr] [--skip-cards] [--no-build]\n',
  )
}

function parseArgs(argv) {
  const options = { dir: join(root, 'materials'), cr: true, cards: true, build: true }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dir') {
      const value = argv[++i]
      if (!value) throw new Error('--dir 需要一个目录参数')
      options.dir = resolve(value)
    } else if (arg === '--skip-cr') options.cr = false
    else if (arg === '--skip-cards') options.cards = false
    else if (arg === '--no-build') options.build = false
    else if (arg === '--help' || arg === '-h') {
      usage()
      process.exit(0)
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  return options
}

async function get(url, accept = '*/*') {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: accept },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} — ${url}`)
  return response
}

async function getText(url, accept) {
  return (await get(url, accept)).text()
}

/** Refresh `source/current-cr.txt` from the dated TXT linked on the official rules page. */
async function fetchCurrentRules(sourceDir) {
  process.stdout.write('→ 查询官方英文完整规则…\n')
  const page = await getText(RULES_PAGE, 'text/html')
  const match = page.match(
    /https:\/\/media\.wizards\.com\/\d{4}\/downloads\/MagicCompRules(?: |%20|_)?(\d{8})\.txt/iu,
  )
  if (!match) throw new Error('官方规则页上找不到带日期的 MagicCompRules TXT 链接')

  const text = await getText(match[0].replace(/ /gu, '%20'), 'text/plain')
  if (!/effective as of \w+ \d+, \d{4}/iu.test(text)) {
    throw new Error('下载内容缺少生效日期，可能不是完整规则')
  }
  if (text.split(/\r?\n/u).length < 2000) throw new Error('下载内容不完整，已放弃写入')

  await writeFile(join(sourceDir, 'current-cr.txt'), text, 'utf8')
  const version = text.match(/effective as of (\w+ \d+, \d{4})/iu)?.[1] ?? '未知版本'
  process.stdout.write(`  ✓ source/current-cr.txt（${version}，${(text.length / 1024).toFixed(0)} KB）\n`)
}

/** Download Scryfall's oracle bulk data and index it by normalized English name. */
async function fetchCardSnapshot(sourceDir) {
  process.stdout.write('→ 查询 Scryfall bulk-data…\n')
  const listing = JSON.parse(await getText(BULK_API, 'application/json'))
  const bulk = (listing.data ?? []).find(entry => entry.type === 'oracle_cards')
  if (!bulk) throw new Error('Scryfall bulk-data 未提供 oracle_cards')

  const url = bulk.jsonl_download_uri ?? bulk.download_uri
  if (!url) throw new Error('Scryfall bulk-data 没有给出下载地址')
  process.stdout.write(`  下载 ${url}\n`)

  const response = await get(url)
  const body = Readable.fromWeb(response.body)
  // data.scryfall.io serves a real .gz file; only decompress when the server
  // did not already apply Content-Encoding.
  const encoded = response.headers.get('content-encoding') ?? ''
  const stream = encoded.includes('gzip') ? body : body.pipe(createGunzip())
  const lines = readline.createInterface({ input: stream, crlfDelay: Infinity })

  const cards = {}
  let seen = 0
  let collisions = 0
  for await (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const card = JSON.parse(trimmed)
    const key = normalizeName(card.name)
    if (!key) continue
    seen++
    if (cards[key] !== undefined) {
      collisions++
      continue
    }
    cards[key] = {
      oracle_id: card.oracle_id ?? '',
      name: card.name ?? '',
      type_line: card.type_line ?? '',
      oracle_text: card.oracle_text ?? '',
      mana_cost: card.mana_cost ?? '',
      cmc: card.cmc ?? 0,
      colors: card.colors ?? [],
      color_identity: card.color_identity ?? [],
      keywords: card.keywords ?? [],
      power: card.power ?? null,
      toughness: card.toughness ?? null,
      loyalty: card.loyalty ?? null,
      legalities: card.legalities ?? {},
      rarity: card.rarity ?? '',
      set_name: card.set_name ?? '',
      set: card.set ?? '',
      released_at: card.released_at ?? '',
    }
  }

  if (Object.keys(cards).length < 1000) throw new Error('牌张快照过小，已放弃写入')
  await writeFile(join(sourceDir, 'card_name_index.json'), JSON.stringify(cards), 'utf8')
  process.stdout.write(
    `  ✓ source/card_name_index.json（${Object.keys(cards).length} 张，`
    + `读取 ${seen} 条${collisions > 0 ? `，${collisions} 条重名已跳过` : ''}）\n`,
  )
}

/** Warn when the optional Chinese roster is absent, so name translation is English-only. */
async function reportChineseRoster(sourceDir) {
  try {
    await readFile(join(sourceDir, 'mtgch_name_index.json'), 'utf8')
    process.stdout.write('  · 检测到 source/mtgch_name_index.json，保留现有中文牌名。\n')
  } catch {
    process.stdout.write(
      '  · 未找到 source/mtgch_name_index.json：中文牌名将留空，'
      + 'mtg_name 只能做英文查询。需要中文名时请按 README 说明放入该文件后重跑。\n',
    )
  }
}

function buildIndex(materialsDir) {
  process.stdout.write('→ 重建卡片索引…\n')
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      process.execPath,
      [join(root, 'plugin/mtg-judge/scripts/build-index.mjs'), materialsDir],
      { stdio: 'inherit' },
    )
    child.on('error', reject)
    child.on('exit', code => {
      if (code === 0) resolvePromise()
      else reject(new Error(`build-index.mjs 退出码 ${code}`))
    })
  })
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const sourceDir = join(options.dir, 'source')
  await mkdir(sourceDir, { recursive: true })

  process.stdout.write(`材料目录：${options.dir}\n`)
  if (options.cr) await fetchCurrentRules(sourceDir)
  if (options.cards) {
    await fetchCardSnapshot(sourceDir)
    await reportChineseRoster(sourceDir)
  }
  if (options.build) await buildIndex(options.dir)
  process.stdout.write('完成。\n')
}

await main()
