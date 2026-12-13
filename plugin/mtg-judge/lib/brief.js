import { createHash } from 'node:crypto'
const list = (items, limit) => Array.isArray(items)
  ? [...new Set(items.filter(s => typeof s === 'string').map(s => s.trim()).filter(Boolean))].slice(0,limit) : []
const citation = /\b(?:CR\s*)?\d{3}\.\d+[a-z]*\b|\b(?:MTR|IPG)\s*\d+\.\d+\b/gi
function canonical(ref) {
  return ref.trim().toLowerCase().replace(/^cr\s*/, '').replace(/^(mtr|ipg)\s*/, (_,doc) => doc.toUpperCase() + ' ')
}

// These are search leads. Only a separate, explicit citation can support an AI ruling.
const topics = [
  [/保护|反红|protection/i, '检查来源特征、目标和防止伤害', '702.16b 702.16e'],
  [/死触|deathtouch/i, '区分分配致命伤害和实际造成伤害', '702.2c 702.2b'],
  [/践踏|trample/i, '先分配致命伤害，再分配超额伤害', '702.19b'],
  [/替代|改为|replacement/i, '确定原事件、选择者和效应适用顺序，每次应用后重新检查', '614.1 616.1 616.1f'],
  [/防止|prevention/i, '检查能否防止以及受影响的对象', '615.1 616.1'],
  [/复制|复制品|copy/i, '区分可复制值、堆叠上的复制品与区域变动', '707.2 704.5e'],
  [/目标|指定|target/i, '分别检查施放时与结算时的目标合法性', '601.2c 608.2b'],
  [/响应|优先权|堆叠|priority/i, '确认当前步骤、优先权和堆叠顺序', '117.3 117.4 117.5'],
  [/触发|trigger|APNAP/i, '先确认触发条件与操控者，再按主动牌手顺序入栈', '603.2 603.3b 117.5'],
  [/进场|进战场|enters the battlefield/i, '先检查进场替代效应，再检查触发', '614.12 603.6a'],
  [/时间印记|层系统|从属|依赖|dependency|timestamp/i, '同层内先检查从属关系，再判断时间印记', '613.1 613.7 613.8a 613.8b'],
  [/状态动作|状况动作|SBA/i, '在获得优先权前重复检查状态动作', '704.3 117.5'],
]
const policy = [
  [/漏.*触发|忘.*触发|missed trigger/i, 'MTR 4.5', 'IPG 2.1'],
  [/交流|沟通|私人信息|推断信息|communication/i, 'MTR 4.1', 'IPG 3.7'],
  [/贿赂|bribery/i, 'MTR 5.2', 'IPG 4.4'],
  [/迟到|tardiness/i, 'MTR 2.3', 'IPG 3.1'],
  [/慢打|过慢|slow play/i, 'MTR 5.5', 'IPG 3.3'],
  [/简化|shortcut/i, 'MTR 4.2'],
  [/循环|loop/i, 'MTR 4.4'],
  [/多抓|多摸|多抽|非公开牌张失误/, 'MTR 1.12','IPG 2.3'],
]

function moonCase(cards) {
  const moon = cards.find(c => ['Blood Moon','Magus of the Moon'].includes(c.name))
  const other = cards.find(c => c !== moon)
  if (cards.length !== 2 || moon?.oracleText !== 'Nonbasic lands are Mountains.' || !other) return
  const name = moon.chineseName || moon.name
  if (other.name === "Urza's Saga" && /Enchantment Land/.test(other.typeLine) && /III/.test(other.oracleText)) {
    return {
      conclusion: '克撒传不会因此牺牲。它仍是传纪，也是能产红色法术力的非基本山脉。',
      assumptions: [name + '持续生效，克撒传没有从其他来源获得章节异能。'],
      steps: [
        '克撒传是非基本地。它的地类别改为山脉，仍保留结界类别和传纪副类别。 CR 205.3c、CR 305.7',
        '它失去牌面上的章节异能，获得山脉的产红能力。先前章节已赋予的异能仍保留。 CR 305.6、CR 305.7',
        '牺牲传纪要求它至少有一个章节异能。此时不满足条件，战斗前主阶段也不会按传纪规则加学问指示物。 CR 704.5s、CR 715.4、CR 715.3c',
      ],
      digest:'999aa2b154e9d07724a1ef3be0034409dca6e7126335bb05bf82d0d8d19c7243',
    }
  }
  if (other.name === 'Urborg, Tomb of Yawgmoth' && other.oracleText === 'Each land is a Swamp in addition to its other land types.') {
    return {
      conclusion: '约墓变成传奇非基本山脉，无法再让所有地额外成为沼泽。进场先后不影响结果。',
      assumptions: ['两张牌都在战场上，没有其他效应改变地的类别或异能。'],
      steps: [
        '两者都改变地类别，在第 4 层应用。约墓额外添加沼泽，' + name + '直接设为山脉。 CR 613.1d、CR 305.7',
        '先应用' + name + '会移除约墓产生效应的异能，反过来不会。约墓的效应从属于前者，优先按从属关系排序。 CR 613.8、CR 613.8a',
        '先应用' + name + '，约墓失去牌面异能。重新检查时，赋予沼泽的效应已不存在。 CR 613.8b、CR 613.8c、CR 305.7',
      ],
      digest:'9618a5dc797dc413d192b0365ce87d875be519a1e707f38f5521b333cc0ea3f5',
    }
  }
}

export async function makeBrief({cards, rules, docs, rulings}, args = {}) {
  const question = String(args.question ?? '').trim().slice(0,1200)
  const { entries, version, status } = await rules.index()
  const brief = {question, version, status, cards:[], rules:[], docs:[], unresolved:[], candidates:[],
    conclusion:'', steps:[], assumptions:list(args.assumptions,6), guidance:[], state:'research', note:''}
  const input = list(args.cards,6)
  const names = input.length ? input : await cards.mentions(question)
  for (const raw of names) {
    const hit = await cards.lookup(raw, {allowNetwork: input.length > 0})
    if (!hit.card || hit.matchedBy === 'fuzzy') {
      brief.unresolved.push(raw)
      brief.candidates.push(...(hit.card ? [hit.card] : hit.candidates).map(c => ({name:c.name,chineseName:c.chineseName,input:raw})))
      continue
    }
    const c = hit.card
    if (brief.cards.some(card => card.name === c.name)) continue
    const cache = await rulings.get(c.name, {cacheOnly:true})
    // The compact roster ships ids but not image URLs; derive the same
    // Scryfall art address the panel proxy already accepts.
    const art = c.imageUrl.length > 0
      ? c.imageUrl
      : c.scryfallId.length > 0
        ? `https://cards.scryfall.io/normal/front/${c.scryfallId[0]}/${c.scryfallId[1]}/${c.scryfallId}.jpg`
        : ''
    brief.cards.push({ input:raw, matchedBy:hit.matchedBy, name:c.name, chineseName:c.chineseName, typeLine:c.typeLine,
      manaCost:c.manaCost, oracleText:c.oracleText, image:art ? '/mtg-judge/api/image?u=' + encodeURIComponent(art) : '',
      keywords:c.keywords, rulingsTotal:cache.rulings.length, rulingStatus:cache.source, fetchedAt:cache.fetchedAt })
    if (!c.typeLine || (!c.oracleText && c.typeLine.includes('//'))) brief.unresolved.push(c.name + ' · 牌面不完整')
  }
  const explicit = [...list(args.rules,12), ...list(args.docs,6)]
  const leads = new Set()
  const issue = question + ' ' + brief.cards.map(c=>c.keywords.join(' ')).join(' ')
  const rel = args.rel || (/一般级|一般级别|regular/i.test(question) ? 'regular' : /竞争级|专业级|竞技级|competitive|professional/i.test(question) ? 'competitive' : '')
  const policies = policy.filter(([pattern])=>pattern.test(question))
  const procedure = policies.some(([, , ipg])=>ipg) || /判罚|处罚|违规|补救|罚则|警告|判负|penalty/i.test(question)
  for (const [,mtr] of policies) leads.add(mtr)
  if (procedure) {
    leads.add('MTR 1.12')
    for (const [,mtr,ipg] of policies) {
      if (ipg && rel !== 'regular') leads.add(ipg)
    }
    if (!rel) brief.unresolved.push('比赛执法严格度（REL）')
    if (rel === 'regular') brief.guidance.push('一般级别使用 JAR。本库未收录 JAR，请核对官方文件，勿直接套用 IPG。')
    else brief.guidance.push('先确认执法严格度、实际动作和发现时点，再分别核对违规定义、处罚、升级与补救。')
  }
  const special = !procedure && moonCase(brief.cards)
  const simple = special && !explicit.length && !args.conclusion && !args.steps?.length && !args.assumptions?.length &&
    !/离场|不在场|不在战场|失去异能|保有|变成生物|指示物|第三章|第[一二三]章|移除|摧毁|响应|堆叠|复制|如果|假如|结算前|反击|退场|炸掉|remove|destroy|before|copy|response|leaves/i.test(question)
  let conclusion = String(args.conclusion ?? '').trim().slice(0,600)
  let steps = list(args.steps,6).map(s=>s.slice(0,500))
  if (special) {
    const ids = new Set(special.steps.join(' ').match(citation).map(canonical))
    const body = [...ids].map(n=>entries.get(n)?.english).join('\n')
    const compatible = createHash('sha256').update(body).digest('hex') === special.digest
    if (!compatible) brief.unresolved.push('案例涉及的英文规则有变动，须重新推导')
    else if (simple && !brief.unresolved.length) {
      conclusion = special.conclusion
      steps = special.steps
      brief.assumptions.push(...special.assumptions)
    } else if (!explicit.length) {
      for (const n of special.steps.join(' ').match(citation) ?? []) leads.add(n)
    }
  }
  if (special && !simple && conclusion && /会(?:立刻|直接|立即|马上)?(?:被)?牺牲|必须牺牲/.test(conclusion.replace(/不会/g,'')) && brief.cards.some(c=>c.name==="Urza's Saga") && !/离场|移除|摧毁|失去作用|恢复/.test(question)) {
    brief.unresolved.push('核对 CR 704.5s 要求的章节异能是否存在')
  }
  const cites = steps.map(step=>(step.match(citation) ?? []).map(canonical))
  const requested = new Set([...explicit, ...cites.flat(), ...(conclusion.match(citation) ?? [])].map(canonical))
  if (!conclusion) for (const n of question.match(citation) ?? []) requested.add(canonical(n))
  if (conclusion && /克撒传|传纪|Saga/i.test([question,...steps,conclusion].join(' ')) &&
      [...requested].some(n=>n.startsWith('714.')) && /Substitute Cards/.test(entries.get('714')?.english)) {
    brief.unresolved.push('当前 CR 714 是替代用牌，请核对传纪规则 CR 715')
  }
  if (!requested.size && !special) {
    for (const [pattern, prompt, ids] of topics) {
      if (!pattern.test(issue)) continue
      brief.guidance.push(prompt)
      for (const n of ids.split(' ')) leads.add(n)
    }
    for (const c of brief.cards) for (const keyword of c.keywords) {
      const n = await rules.keywordRule(keyword)
      if (n) leads.add(n + 'a')
    }
  }
  if (requested.size>22) brief.unresolved.push('引用过多，请精简到 22 条以内')
  for (const id of [...new Set([...requested,...[...leads].map(canonical)])].slice(0,22)) {
    const auto = !requested.has(id)
    if (/^(MTR|IPG) \d+\.\d+$/.test(id)) {
      const { section } = await docs.query({query:id})
      if (section?.id === id && (!id.startsWith('IPG') || rel !== 'regular')) {
        const {title,doc,file} = section
        brief.docs.push({id,title,doc,file,auto})
      } else brief.unresolved.push(id)
    } else {
      const rule = entries.get(id)
      if (rule) brief.rules.push({...rule,auto})
      else brief.unresolved.push(id)
    }
  }
  if (conclusion) {
    const valid = new Set([...brief.rules.filter(r=>!r.heading).map(r=>r.number),...brief.docs.map(d=>d.id)])
    if (!steps.length || cites.some(refs=>!refs.length || refs.some(id=>!valid.has(id)))) brief.unresolved.push('请为每一步提供存在的具体条号')
    if (procedure && !brief.docs.some(d=>!d.auto)) brief.unresolved.push('请核对并引用适用的比赛章节')
    if (procedure && rel === 'regular' && /警告|判负|罚|warning|game loss/i.test(conclusion)) brief.unresolved.push('须核对一般级别执法指南')
    if (!brief.unresolved.length) {
      brief.steps = steps
      brief.conclusion = conclusion
      brief.state = simple ? 'case' : 'analysis'
    }
  }
  if (brief.unresolved.length) brief.state = 'clarify'
  brief.note = brief.state === 'clarify' ? '先确认缺失信息或修正引用，再调用 mtg_brief。' :
    conclusion ? '按所列前提回答，明确结论和例外。' :
    '查阅候选原文与单卡释疑后，再次调用 mtg_brief，传入完整问题、牌名、结论及逐步条号。'
  return brief
}
