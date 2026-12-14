#!/usr/bin/env node
/**
 * Browser-half smoke test: evaluate `client.js` with the loader and React stubbed,
 * then check the tab type, the two slot registrations, and that each registered
 * component renders a tree without throwing.
 *
 * Usage: node tests/client-smoke.mjs
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const code = readFileSync(join(here, '..', 'plugin', 'mtg-judge', 'client.js'), 'utf8')

const failures = []
function check(label, condition, detail = '') {
  if (condition) process.stdout.write(`ok   ${label}\n`)
  else failures.push(`FAIL ${label}${detail ? ` — ${detail}` : ''}`)
}

/** Minimal React stand-in: enough for element construction and the hooks the panel uses. */
function createElement(type, props, ...children) {
  return { type, props: props ?? {}, children }
}
/** Minimal Component base so the panel's error guard can subclass it. */
class Component {
  constructor(props) { this.props = props ?? {}; this.state = {} }
  setState(next) { this.state = { ...this.state, ...next } }
}
const React = {
  createElement,
  Component,
  // Seed the states a poll or a jump would have produced, to exercise data
  // paths; every other piece of state keeps its initial value.
  useState: initial => {
    if (initial === null && seededBrief) return [seededBrief, () => {}]
    if (initial?.tab === 'brief' && seededPage) return [seededPage, () => {}]
    if (typeof initial?.path === 'string' && initial.path.startsWith('/section') && seededSection) {
      return [{ ...initial, data: seededSection }, () => {}]
    }
    return [initial, () => {}]
  },
  useEffect: () => {},
  useMemo: compute => compute(),
  useCallback: fn => fn,
  useRef: value => ({ current: value }),
}
let seededBrief, seededPage, seededSection

const loaded = {}
const sandboxWindow = { __ModuleLoader__: { load: spec => { loaded.spec = spec } } }
const evaluate = new Function('window', 'require', 'fetch', code)
evaluate(sandboxWindow, name => (name === 'react' ? React : (() => { throw new Error(`unexpected require ${name}`) })()), async () => {
  throw new Error('fetch is not stubbed here')
})

check('module registers one lazy factory', loaded.spec?.id === '@local/dsh-mtg-judge', JSON.stringify(loaded.spec?.id))

const plugin = loaded.spec.factory(name => (name === 'react' ? React : (() => { throw new Error(`unexpected require ${name}`) })()))
check('client declares its injection', Array.isArray(plugin.inject) && plugin.inject.includes('sidebarRightTabs'), JSON.stringify(plugin.inject))

const registrations = []
const ctx = {
  effect(fn) { const dispose = fn(); return () => { if (typeof dispose === 'function') dispose() } },
  locale: { bind: () => key => key, register: () => () => {} },
  slots: {
    inject(key, callback) { registrations.push({ type: 'inject', key }); callback(); return () => {} },
    register(options, component) {
      registrations.push({ type: 'register', name: options.name, key: options.key ?? options.id, component })
      return () => {}
    },
  },
  sidebarRightTabs: { register(definition) { registrations.push({ type: 'definition', definition }); return () => {} } },
  sidebarRight: { openTab() {} },
}
plugin.apply(ctx)

const definition = registrations.find(entry => entry.type === 'definition')?.definition
check('registers the panel tab type', definition?.kind === 'mtg-judge')
check('tab type declares a guide entry', Array.isArray(definition?.guide) && definition.guide.length === 1)
check('tab type keeps its body mounted', definition?.keepMounted === true)
check('tab title resolves', typeof definition?.title?.() === 'string' && definition.title().length > 0)

const body = registrations.find(entry => entry.type === 'register' && entry.name === 'sidebar.right.pane.tab')
check('registers the tab body under the type id', body?.key === definition?.id, JSON.stringify(body?.key))
check('registers the composer launcher', registrations.some(entry => entry.type === 'register' && entry.name === 'conversation.input.right'))

/** Walk one rendered tree, failing on a missing element type. */
function walk(node, path, problems) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    node.forEach((child, index) => walk(child, `${path}[${index}]`, problems))
    return
  }
  if (typeof node.type !== 'function' && typeof node.type !== 'string') problems.push(`${path} has no element type`)
  if (node.type === 'style') return
  node.children?.forEach((child, index) => walk(child, `${path}.${index}`, problems))
}

for (const entry of registrations.filter(row => row.type === 'register')) {
  const problems = []
  const t = key => key
  try {
    const tree = entry.component({ t })
    walk(tree, entry.name, problems)
    check(`renders ${entry.name}`, problems.length === 0, problems.slice(0, 2).join('; '))
  } catch (error) {
    check(`renders ${entry.name}`, false, error.message)
  }
}

/**
 * Deep-render an element tree: invoke function components and class components,
 * collecting text and image sources. Hooks stay stateless through the React stub.
 */
function deepRender(node, sink) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (typeof node === 'string' || typeof node === 'number') { sink.text.push(String(node)); return }
  if (Array.isArray(node)) { node.forEach(child => deepRender(child, sink)); return }
  if (node.type === 'style') return
  const props = node.children?.length ? { ...node.props, children: node.children } : node.props
  if (typeof node.type === 'function') {
    if (node.type.prototype instanceof Component) {
      deepRender(new node.type(props).render(), sink)
    } else {
      deepRender(node.type(props), sink)
    }
    return
  }
  if (node.props?.src) sink.sources.push(String(node.props.src))
  if (node.props?.className) sink.classes.push(String(node.props.className))
  node.children?.forEach(child => deepRender(child, sink))
}

const introSink = { text: [], sources: [], classes: [] }
deepRender(body.component({ t: key => key }), introSink)
check('empty panel explains where to ask and how to inspect a ruling',
  introSink.text.includes('brief.start') && introSink.text.includes('brief.empty'))
check('empty panel offers interaction examples and rule shortcuts',
  introSink.text.some(line => line.includes('克撒传')) && introSink.text.some(line => line.includes('约墓')) &&
  ['CR 117.5', 'MTR 4.1', 'IPG 2.1'].every(label => introSink.text.includes(label)))

seededBrief = {
  question: '红月跟克撒传怎么互动？',
  version: '2026-11-06', status: 'checked', state: 'case', note: '',
  conclusion: '克撒传不会因此牺牲。',
  assumptions: [], guidance: [], unresolved: [], candidates: [], rules: [], docs: [],
  steps: ['它失去牌面上的章节异能。 CR 704.5s'],
  cards: [
    { input: '红月', matchedBy: 'alias', name: 'Blood Moon', chineseName: '腥红之月', typeLine: 'Enchantment',
      manaCost: '{2}{R}', oracleText: 'Nonbasic lands are Mountains.', image: '/mtg-judge/api/image?u=bloodmoon',
      keywords: [], rulingsTotal: 12, rulingStatus: 'cache', fetchedAt: '2026-12-13' },
    { input: '克撒传', matchedBy: 'exact', name: "Urza's Saga", chineseName: '克撒传', typeLine: 'Enchantment Land — Urza\'s Saga',
      manaCost: '', oracleText: 'I — This Saga gains "{T}: Add {C}."', image: '/mtg-judge/api/image?u=urzasaga',
      keywords: [], rulingsTotal: 3, rulingStatus: 'stale', fetchedAt: '2026-05-20' },
  ],
}
const rulingSink = { text: [], sources: [], classes: [] }
try {
  deepRender(body.component({ t: key => key }), rulingSink)
  const rendered = rulingSink.text.join('')
  check('ruling page renders card names', rendered.includes('腥红之月') && rendered.includes('克撒传'))
  check('ruling page renders oracle text inline', rendered.includes('Nonbasic lands are Mountains.'))
  check('ruling page renders card art', rulingSink.sources.some(src => src.startsWith('/mtg-judge/api/image')))
  check('card facts precede the decision steps', rendered.indexOf('Nonbasic lands are Mountains.') < rendered.indexOf('brief.steps'))
} catch (error) {
  check('renders a published brief', false, error.message)
}

// A CR jump opens the enclosing section with the cited rule highlighted.
seededPage = { tab: 'cr', file: 'cr/6.md', id: '613.8a' }
seededSection = {
  id: '613.8a', title: 'CR 613.8a', file: 'cr/6.md', version: '2026-11-06', status: 'checked',
  text: 'An effect is said to depend on another effect.',
  context: {
    id: '613', truncated: false,
    blocks: [
      { number: '613', heading: true, target: false, text: '持续性效应的互动\nInteraction of Continuous Effects' },
      { number: '613.8', heading: false, target: false, text: 'Within a layer or sublayer, effects apply in order.' },
      { number: '613.8a', heading: false, target: true, text: 'An effect is said to depend on another effect.' },
      { number: '613.8b', heading: false, target: false, text: 'A dependent effect waits until the others apply.' },
    ],
  },
}
const sectionSink = { text: [], sources: [], classes: [] }
try {
  deepRender(body.component({ t: key => key }), sectionSink)
  const sectionText = sectionSink.text.join('')
  check('CR jump renders the enclosing section', sectionText.includes('第 613 节') && sectionText.includes('共 4 条'))
  check('CR jump renders the sibling rules', sectionText.includes('613.8b') && sectionText.includes('613.8'))
  check('CR jump highlights the cited rule', sectionSink.classes.some(name => name.includes('mtgj-target')))
  check('CR jump keeps the cited rule text', sectionText.includes('An effect is said to depend'))
} catch (error) {
  check('renders a CR section with context', false, error.message)
}

if (failures.length > 0) {
  process.stdout.write(`\n${failures.length} failure(s):\n${failures.join('\n')}\n`)
  process.exitCode = 1
} else {
  process.stdout.write('\nall client checks passed\n')
}
