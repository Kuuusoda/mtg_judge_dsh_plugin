#!/usr/bin/env node
/**
 * Panel API test: exercise every `/mtg-judge/api` route through the same handler the
 * Host registers, including the follow-along activity log the right panel polls.
 *
 * Usage: node tests/api.mjs
 */

import { createDataLayer } from '../plugin/mtg-judge/lib/data.js'
import { createCardService } from '../plugin/mtg-judge/lib/cards.js'
import { createRuleService } from '../plugin/mtg-judge/lib/rules.js'
import { createDocService } from '../plugin/mtg-judge/lib/docs.js'
import { createRulingsService } from '../plugin/mtg-judge/lib/rulings.js'
import { createJudgeApi } from '../plugin/mtg-judge/lib/http.js'
import { createActivityLog } from '../plugin/mtg-judge/lib/activity.js'
import { createToolDefinitions } from '../plugin/mtg-judge/lib/tools.js'
import { materialsDir } from './corpus.mjs'

const failures = []
function check(label, condition, detail = '') {
  if (condition) process.stdout.write(`ok   ${label}\n`)
  else failures.push(`FAIL ${label}${detail ? ` — ${detail}` : ''}`)
}

// Exercise online fallback without reaching Scryfall or the rules website.
globalThis.fetch = async () => new Response(null, {status:503})
const data = createDataLayer({ materialsDir })
const cards = createCardService(data)
const services = {
  rules: createRuleService(data),
  cards,
  docs: createDocService(data),
  rulings: createRulingsService(data, cards),
  activity: createActivityLog(),
}
const api = createJudgeApi({ data, ...services })
const tools = createToolDefinitions(services)

async function get(path) {
  const response = await api.resource(new Request(`http://127.0.0.1:1${path}`))
  const text = await response.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = text
  }
  return { status: response.status, body }
}

// ── inventory ─────────────────────────────────────────────────────
{
  const { status, body } = await get('/mtg-judge/api/inventory')
  check('inventory responds', status === 200)
  const keys = body.groups.map(group => group.key).join(',')
  check('inventory lists the four document sets', keys === 'cr,mtr,ipg,reference', keys)
  const cr = body.groups[0]
  check('CR chapters are indexed', cr.files.length === 9 && cr.files.every(file => file.sections.length > 0))
  check('MTR chapters carry section ids', body.groups[1].files.some(file => file.sections.some(section => section.id === 'MTR 5.2')))
}

// ── sections ──────────────────────────────────────────────────────
{
  const cases = [
    ['cr/6.md', '613', 'section heading'],
    ['cr/6.md', '613.6', 'rule block inside a section'],
    ['cr/7.md', '704.5a', 'subrule'],
    ['mtr/chapter_5.md', 'MTR 5.2', 'MTR section'],
    ['ipg/chapter_2.md', 'IPG 2.1', 'IPG section'],
    ['references/continuous-effects.md', '613.6', 'topic guide'],
  ]
  for (const [file, id, label] of cases) {
    const { status, body } = await get(`/mtg-judge/api/section?file=${encodeURIComponent(file)}&id=${encodeURIComponent(id)}`)
    check(`section: ${label}`, status === 200 && typeof body.text === 'string' && body.text.length > 20, `${file} ${id} -> ${status}`)
    check(`section ${label} has no markup`, !/[<>]/u.test(body.text ?? '') || /&lt;/u.test(body.text ?? ''))
  }

  // A CR jump carries the enclosing section so the cited rule keeps its context.
  const { body: located } = await get('/mtg-judge/api/section?file=cr/6.md&id=613.8a')
  const context = located.context
  check('CR rule carries its section context', context?.id === '613' && context.blocks.length > 1,
    JSON.stringify(context?.id))
  check('context starts with the section heading', context.blocks[0].number === '613' && context.blocks[0].heading === true)
  check('context marks exactly the cited rule',
    context.blocks.filter(block => block.target).map(block => block.number).join() === '613.8a')
  check('context keeps the sibling rules', ['613.1', '613.8', '613.8b', '613.9']
    .every(number => context.blocks.some(block => block.number === number)))
  check('context keeps cross-references clickable', context.blocks.some(block => /\]\(\/cr\/\d\/#cr/u.test(block.text)))
  check('context text has no raw html', context.blocks.every(block => !/[<>]/u.test(block.text)))

  const { body: keyword } = await get('/mtg-judge/api/section?file=cr/7.md&id=702.19b')
  check('keyword subrule groups under its keyword heading', keyword.context?.id === '702.19', keyword.context?.id)

  const missing = await get('/mtg-judge/api/section?file=cr/6.md&id=999.99')
  check('unknown section is 404', missing.status === 404)
}

// ── card + rulings ────────────────────────────────────────────────
{
  const { status, body } = await get(`/mtg-judge/api/card?name=${encodeURIComponent('闪电击')}`)
  check('card responds', status === 200 && body.found === true)
  check('card carries the proxied image', typeof body.card.image === 'string' && body.card.image.startsWith('/mtg-judge/api/image?u='), body.card.image)
  check('card carries oracle text', /damage/u.test(body.card.oracleText))
  const cached = await get(`/mtg-judge/api/card?name=${encodeURIComponent('维苏瓦')}`)
  check('cached rulings reach the panel', cached.body.rulings.length > 0)
  const unknown = await get(`/mtg-judge/api/card?name=${encodeURIComponent('Zzz Not A Card')}`)
  check('unknown card reports not found', unknown.status === 200 && unknown.body.found === false)
}

// ── search ────────────────────────────────────────────────────────
{
  const cr = await get(`/mtg-judge/api/search?q=${encodeURIComponent('从属关系')}&scope=cr`)
  check('CR keyword search returns rules', cr.body.items.length > 0 && cr.body.items.every(item => item.kind === 'rule'))
  check('CR results carry a file for navigation', cr.body.items.every(item => item.file.startsWith('cr/')))
  const mtr = await get(`/mtg-judge/api/search?q=${encodeURIComponent('贿赂')}&scope=mtr`)
  check('MTR keyword search returns sections', mtr.body.items.some(item => item.id === 'MTR 5.2'))
  check('MTR results carry a file', mtr.body.items.every(item => typeof item.file === 'string' && item.file.startsWith('mtr/')))
}

// ── image proxy ───────────────────────────────────────────────────
{
  const blocked = await get(`/mtg-judge/api/image?u=${encodeURIComponent('https://evil.example.com/x.png')}`)
  check('image proxy rejects unknown hosts', blocked.status === 403)
  const local = await get('/mtg-judge/api/image?u=not-a-url')
  check('image proxy rejects junk urls', local.status === 400)

  // Scryfall's CDN answers Node's default `node` User-Agent with 400, so a proxy
  // that forgets to identify itself turns every card image into a 502.
  const realFetch = globalThis.fetch
  let upstream
  globalThis.fetch = async (url, init) => {
    upstream = { url: String(url), headers: init?.headers ?? {} }
    return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
      status: 200,
      headers: { 'content-type': 'image/jpeg' },
    })
  }
  try {
    const proxied = await get(`/mtg-judge/api/image?u=${encodeURIComponent('https://cards.scryfall.io/normal/front/a/b/card.jpg')}`)
    check('image proxy streams an allow-listed image', proxied.status === 200, String(proxied.status))
    check('image proxy identifies its user agent', typeof upstream?.headers['user-agent'] === 'string' && !/^node(\/|$)/i.test(upstream.headers['user-agent']), JSON.stringify(upstream?.headers))
  } finally {
    globalThis.fetch = realFetch
  }
}

// ── follow-along activity ─────────────────────────────────────────
{
  const before = await get('/mtg-judge/api/activity')
  check('activity starts empty', before.body.revision === 0 && before.body.entry === null)

  await tools.find(tool => tool.name === 'mtg_card').execute({ name: '闪电击' }, {})
  const cardEntry = (await get('/mtg-judge/api/activity')).body
  check('card lookup is published', cardEntry.entry.kind === 'card' && cardEntry.entry.name === 'Lightning Bolt')

  await tools.find(tool => tool.name === 'mtg_rule').execute({ query: '613.6' }, {})
  const ruleEntry = (await get('/mtg-judge/api/activity')).body.entry
  check('rule lookup is published with its location', ruleEntry.kind === 'rule' && ruleEntry.file === 'cr/6.md' && ruleEntry.id === '613.6')
  const ruleSection = await get(`/mtg-judge/api/section?file=${encodeURIComponent(ruleEntry.file)}&id=${encodeURIComponent(ruleEntry.id)}`)
  check('published rule location opens', ruleSection.status === 200)

  await tools.find(tool => tool.name === 'mtg_judge_doc').execute({ query: 'IPG 2.1' }, {})
  const docEntry = (await get('/mtg-judge/api/activity')).body.entry
  check('policy lookup is published', docEntry.kind === 'doc' && docEntry.doc === 'ipg' && docEntry.id === 'IPG 2.1')
  const docSection = await get(`/mtg-judge/api/section?file=${encodeURIComponent(docEntry.file)}&id=${encodeURIComponent(docEntry.id)}`)
  check('published policy location opens', docSection.status === 200)
}

// ── brief board ───────────────────────────────────────────────────
{
  const empty = await get('/mtg-judge/api/brief')
  check('brief starts empty', empty.body.revision === 0 && empty.body.brief === null)

  await tools.find(tool => tool.name === 'mtg_brief').execute({
    question: '腥红之月与约格莫夫之墓乌尔博格的互动',
    cards: ['腥红之月', '约格莫夫之墓乌尔博格'],
    rules: ['613.1', '613.8'],
    docs: ['IPG 2.1'],
  }, {})

  const { status, body } = await get('/mtg-judge/api/brief')
  check('brief responds', status === 200 && body.revision === 1)
  check('brief carries both cards with art', body.brief.cards.length === 2 && body.brief.cards.every(card => card.image.startsWith('/mtg-judge/api/image?u=')))
  check('brief carries the rule text', body.brief.rules.length === 2 && body.brief.rules.every(rule => rule.text.length > 20))
  check('brief carries the policy section', body.brief.docs.some(doc => doc.id === 'IPG 2.1'))
  const target = body.brief.rules[1]
  const section = await get(`/mtg-judge/api/section?file=${encodeURIComponent(target.file)}&id=${encodeURIComponent(target.number)}`)
  check('brief rule location opens', section.status === 200)
  const card = body.brief.cards[0]
  check('brief card can be looked up again', card.name.length > 0)
}

if (failures.length > 0) {
  process.stdout.write(`\n${failures.length} failure(s):\n${failures.join('\n')}\n`)
  process.exitCode = 1
} else {
  process.stdout.write('\nall API checks passed\n')
}
