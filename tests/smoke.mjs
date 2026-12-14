#!/usr/bin/env node
/**
 * Smoke test: load the plugin through the same `apply()` entry the Harness uses,
 * capture the registered tools, and exercise every one of them against the local
 * corpus. No Harness runtime and no network is required.
 *
 * Usage: node tests/smoke.mjs
 */

import { apply, inject, name } from '../plugin/mtg-judge/index.js'
import { validate } from './validate.mjs'
import { materialsDir } from './corpus.mjs'

const registered = new Map()
const routes = []

const ctx = {
  effect(fn) {
    const disposer = fn()
    return () => disposer?.()
  },
  tools: {
    register(definition) {
      if (registered.has(definition.name)) throw new Error(`duplicate tool ${definition.name}`)
      registered.set(definition.name, definition)
      return () => registered.delete(definition.name)
    },
  },
  // Optional services arrive through `inject`; the web-server scope registers the panel API.
  inject(dependencies, callback) {
    const scoped = {
      effect: ctx.effect,
      webServer: {
        register(route) {
          routes.push(route)
          return () => {}
        },
      },
    }
    return callback(scoped)
  },
}

apply(ctx, { offline: true, materialsDir })

const failures = []
const notes = []

function check(label, condition, detail = '') {
  if (condition) {
    notes.push(`ok   ${label}`)
  } else {
    failures.push(`FAIL ${label}${detail ? ` — ${detail}` : ''}`)
  }
}

async function call(toolName, args) {
  const tool = registered.get(toolName)
  if (tool === undefined) throw new Error(`tool ${toolName} is not registered`)
  const value = await tool.execute(args, {})
  const violations = validate(tool.output.schema, value)
  check(`${toolName} output matches its declared schema`, violations.length === 0, violations.slice(0, 3).join('; '))
  const blocks = tool.output.render(args, value)
  const text = blocks.map(block => block.text ?? '').join('\n')
  return { value, text }
}

check('plugin name', name === 'mtg-judge')
check('plugin injects tools', Array.isArray(inject) && inject.includes('tools'))
check('registers six tools', registered.size === 6, `registered: ${[...registered.keys()].join(', ')}`)
check('registers the panel API route', routes.length === 1 && routes[0].path === '/mtg-judge/api', JSON.stringify(routes.map(route => route.path)))

// ── mtg_rule ───────────────────────────────────────────────────────
{
  const { value, text } = await call('mtg_rule', { query: '613.6' })
  check('rule 613.6 resolves', value.kind === 'rule' && value.results[0]?.number.startsWith('613.6'), JSON.stringify(value).slice(0, 200))
  check('rule 613.6 has Chinese and English', /[\u4e00-\u9fff]/u.test(text) && /[A-Za-z]{4,}/u.test(text))
  notes.push(`\n--- mtg_rule 613.6 ---\n${text.slice(0, 420)}`)

  const sub = await call('mtg_rule', { query: '704.5a' })
  check('subrule 704.5a resolves', sub.value.kind === 'rule')

  const section = await call('mtg_rule', { query: '613', limit: 4 })
  check('section 613 lists subrules', section.value.kind === 'section' && section.value.results.length > 1)

  const keyword = await call('mtg_rule', { query: '从属关系', limit: 5 })
  check('keyword 从属关系 finds results', keyword.value.results.length > 0)
  notes.push(`\n--- mtg_rule 从属关系 ---\n${keyword.text.slice(0, 420)}`)

  const concept = await call('mtg_rule', { query: '层系统', limit: 3 })
  check('keyword 层系统 finds results', concept.value.results.length > 0)

  const missing = await call('mtg_rule', { query: '999.99' })
  check('missing rule reports none', missing.value.kind === 'none' && missing.value.note.length > 0)
}

// ── mtg_card ──────────────────────────────────────────────────────
{
  const cn = await call('mtg_card', { name: '闪电击' })
  check('Chinese card name resolves', cn.value.found && cn.value.card.name === 'Lightning Bolt', JSON.stringify(cn.value).slice(0, 200))
  check('card oracle text present', /3 damage/u.test(cn.value.card.oracleText))
  notes.push(`\n--- mtg_card 闪电击 ---\n${cn.text.slice(0, 500)}`)

  const en = await call('mtg_card', { name: 'Lightning Bolt' })
  check('English card name resolves', en.value.found && en.value.card.chineseName === '闪电击')

  const typo = await call('mtg_card', { name: 'Lightnin Bolt' })
  check('typo resolves by fuzzy match', typo.value.found && typo.value.card.name === 'Lightning Bolt', typo.value.note)

  const dfc = await call('mtg_card', { name: 'Delver of Secrets' })
  check('double-faced card resolves', dfc.value.found, JSON.stringify(dfc.value).slice(0, 240))
  if (dfc.value.found) notes.push(`\n--- mtg_card Delver of Secrets ---\n${dfc.text.slice(0, 400)}`)

  const unknown = await call('mtg_card', { name: 'Zzz Not A Real Card' })
  check('unknown card reports not found', unknown.value.found === false && unknown.value.card === null)
}

// ── mtg_name ──────────────────────────────────────────────────────
{
  const zh = await call('mtg_name', { name: '变境' })
  check('变境 -> Scapeshift', zh.value.found && zh.value.englishName === 'Scapeshift', JSON.stringify(zh.value).slice(0, 200))

  const en = await call('mtg_name', { name: 'Doubling Season' })
  check('Doubling Season -> 倍产旺季', en.value.found && en.value.chineseName === '倍产旺季', JSON.stringify(en.value).slice(0, 200))

  const branch = await call('mtg_name', { name: 'Wear' })
  check('split-card face resolves', branch.value.found, JSON.stringify(branch.value).slice(0, 200))
  notes.push(`\n--- mtg_name 变境 ---\n${zh.text}`)
}

// ── mtg_judge_doc ─────────────────────────────────────────────────
{
  const section = await call('mtg_judge_doc', { query: 'IPG 2.1' })
  check('IPG 2.1 resolves to a section', section.value.kind === 'section' && section.value.section.id === 'IPG 2.1', JSON.stringify(section.value).slice(0, 240))
  check('IPG 2.1 body mentions missed trigger', /遗漏触发|Missed Trigger/iu.test(section.value.section.text))
  notes.push(`\n--- mtg_judge_doc IPG 2.1 ---\n${section.text.slice(0, 500)}`)

  const mtr = await call('mtg_judge_doc', { query: 'MTR 5.2' })
  check('MTR 5.2 resolves to bribery', mtr.value.kind === 'section' && /贿赂|Bribery/iu.test(mtr.value.section.text), JSON.stringify(mtr.value).slice(0, 200))

  const keyword = await call('mtg_judge_doc', { query: '贿赂', doc: 'mtr' })
  check('keyword 贿赂 finds MTR sections', keyword.value.matches.length > 0 && keyword.value.matches.some(hit => hit.id.startsWith('MTR')))

  const ref = await call('mtg_judge_doc', { query: '613.8' })
  check('topic-guide section 613.8 resolves', ref.value.kind === 'section' && ref.value.section.doc === 'reference', JSON.stringify(ref.value).slice(0, 240))

  const toc = await call('mtg_judge_doc', {})
  check('toc lists three documents', toc.value.kind === 'toc' && toc.value.docs.length === 3)
  notes.push(`\n--- mtg_judge_doc toc ---\n${toc.text.slice(0, 400)}`)
}

// ── mtg_rulings (cached card, offline) ────────────────────────────
{
  const cached = await call('mtg_rulings', { name: '维苏瓦' })
  check('cached rulings resolve offline', cached.value.found && cached.value.rulings.length > 0, JSON.stringify(cached.value).slice(0, 200))
  notes.push(`\n--- mtg_rulings 维苏瓦 ---\n${cached.text.slice(0, 400)}`)

  const uncached = await call('mtg_rulings', { name: 'Ancestral Recall' })
  check('offline miss is reported, not thrown', uncached.value.found === false && uncached.value.note.length > 0)
}

// ── mtg_brief: the material board ─────────────────────────────────
{
  const { value, text } = await call('mtg_brief', {
    question: '腥红之月与乌尔博格之墓的互动',
    cards: ['腥红之月', '约格莫夫之墓乌尔博格', '客车传'],
    rules: ['613.1', '613.8'],
    docs: ['MTR 2.3'],
  })
  check('brief publishes cards', value.published && value.cards.length === 2, JSON.stringify(value.cards))
  check('brief publishes rules', value.rules.length === 2)
  check('brief publishes policy sections', value.docs.length === 1 && value.docs[0].id === 'MTR 2.3')
  check('brief reports unresolved names', value.unresolved.includes('客车传'))
  notes.push(`\n--- mtg_brief ---\n${text}`)
}

for (const line of notes) process.stdout.write(`${line}\n`)
if (failures.length > 0) {
  process.stdout.write(`\n${failures.length} failure(s):\n${failures.join('\n')}\n`)
  process.exitCode = 1
} else {
  process.stdout.write('\nall checks passed\n')
}
