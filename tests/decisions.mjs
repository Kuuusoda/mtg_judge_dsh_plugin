import assert from 'node:assert/strict'
import {apply} from '../plugin/mtg-judge/index.js'
import {parseCR, editionReader, cacheFile} from '../plugin/mtg-judge/lib/edition.js'
import {readFileSync, writeFileSync} from 'node:fs'
import {materialsDir} from './corpus.mjs'
import {validate} from './validate.mjs'

const tools = {}
let route
apply({effect:fn=>fn(),tools:{register:t=>tools[t.name]=t},inject:(_,fn)=>fn({effect:f=>f(),webServer:{register:r=>route=r}})}, {offline:true, materialsDir})
const get = async path => (await route.resource(new Request('http://localhost/mtg-judge/api/'+path))).json()
async function ask(question, options={}) {
  const tool = tools.mtg_brief
  const value = await tool.execute({question,...options})
  assert.deepEqual(validate(tool.output.schema,value),[])
  assert.equal((await get('brief')).brief.conclusion,value.conclusion)
  for (const ref of [...value.rules,...value.docs]) {
    const id = ref.number ?? ref.id
    const target = await get('section?'+new URLSearchParams({file:ref.file,id}))
    assert.equal(target.id,id)
    assert.ok(target.text)
  }
  return value
}
const snapshot = readFileSync(new URL('../materials/source/current-cr.txt',import.meta.url),'utf8')
const cr = parseCR(snapshot)
assert.ok(cr.map.has('704.5aa'))
assert.match(cr.map.get('714.4').english,/substitute card/)
assert.match(cr.map.get('715.4').english,/one or more chapter abilities/)
assert.throws(()=>parseCR(snapshot.slice(0,3000)))
const saga = await ask('克撒传在腥红之月影响下会立刻牺牲吗？请引用规则说明。')
assert.match(saga.conclusion,/不会/)
assert.match(saga.steps.join(' '),/CR 704.5s/)
assert.match(saga.steps.join(' '),/CR 715.4/)
assert.equal((await ask('红月跟克撒传')).state,'case')
assert.equal((await ask('红月离场之后克撒传呢')).state,'research')
assert.equal((await ask('克撒传需要牺牲吗',{steps:['没有章节异能。CR 714.4'],conclusion:'不会'})).state,'clarify')
assert.equal((await ask('无限循环会怎样？')).state,'research')
const tomb = await ask('红月跟约墓的互动')
assert.match(tomb.conclusion,/进场先后不影响/)
assert.match(tomb.steps.join(' '),/CR 613.8a/)
assert.equal((await ask('约墓先下，血月后下')).state,'case')
assert.equal((await ask('红月贤者跟约墓')).cards[0].name,'Magus of the Moon')
assert.equal((await ask('杰斯和红月')).state,'clarify')
assert.equal((await tools.mtg_card.execute({name:'乌尔博格'})).card.name,'Urborg')
assert.equal((await tools.mtg_name.execute({name:'约墓'})).englishName,'Urborg, Tomb of Yawgmoth')
assert.equal((await tools.mtg_rulings.execute({name:'红月'})).card.name,'Blood Moon')
const sagaRulings = await tools.mtg_rulings.execute({name:'克撒传'})
assert.ok(sagaRulings.rulings.length > 0)
assert.ok(!sagaRulings.rulings.some(r=>r.comment.includes('immediately be sacrificed')))
for(const [q,...ids] of [
  ['闪电击能指定反红保护的生物吗？','702.16b'],
  ['6/6 践踏死触被 5/5 阻挡，怎样分配？','702.2c','702.19b'],
  ['如果一个咒语的复制品被放逐到非堆叠区域，它会留在那里吗？','704.5e'],
  ['如果两个替代效应同时尝试改变同一个事件，通常由谁选择先应用哪一个？','616.1','616.1f']
]) {
  const value = await ask(q)
  for(const n of ids) assert.ok(value.rules.some(r=>r.number===n),q+n)
}
const prompt = '闪电击能指定反红保护的生物吗？'
for(const step of ['没有依据','不存在 CR 999.99','不完整 CR 702.16']){
  const invalid = await ask(prompt,{steps:[step],conclusion:'不能'})
  assert.equal(invalid.conclusion,'')
}
assert.equal((await ask(prompt,{steps:['保护限制指定目标。CR 702.16b'],conclusion:'不能'})).state,'analysis')
assert.equal((await ask('漏触发怎么处罚？')).state,'clarify')
assert.ok(!(await ask('一般级别漏触发怎么处罚？')).docs.some(d=>d.doc==='ipg'))
assert.ok((await ask('竞争级漏触发怎么处罚？')).docs.some(d=>d.id==='IPG 2.1'))
const before = await get('brief')
await get('example?id=0')
assert.deepEqual(await get('brief'),before)
const original = globalThis.fetch
try {
  const data = {materialsDir}
  const baseline = materialsDir + '/source/current-cr.txt'
  const cache = materialsDir + '/source/' + cacheFile
  const old = snapshot.replace('November 6, 2026', 'April 17, 2026')
  writeFileSync(baseline, old)
  globalThis.fetch = async url=>new Response(url.endsWith('.txt') ? snapshot : 'https://media.wizards.com/2026/downloads/MagicCompRules 20261106.txt')
  assert.equal((await editionReader(data)()).status,'checked')
  assert.equal(readFileSync(baseline,'utf8'), old)
  // Response.text() strips the UTF-8 byte order mark.
  assert.equal(readFileSync(cache,'utf8'), snapshot.replace(/^\uFEFF/, ''))
  assert.equal((await editionReader({materialsDir,offline:true})()).version, cr.version)
  writeFileSync(cache, 'incomplete')
  assert.equal((await editionReader({materialsDir,offline:true})()).version, '2026-04-17')
  globalThis.fetch = async ()=>new Response('broken')
  assert.equal((await editionReader(data)()).status,'unverified')
} finally {globalThis.fetch = original}
console.log('All decision, citation and edition checks passed')
