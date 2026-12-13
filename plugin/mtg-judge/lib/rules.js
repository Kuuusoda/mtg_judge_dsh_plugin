import { excerptAround, oneLine, stripMarkup } from './text.js'
import { editionReader } from './edition.js'

const clean = s => s.replace(/\s+/g, ' ').trim()
const localZh = {
  '704.5s': ['If the number of lore counters on a Saga permanent with one or more chapter abilities is greater than or equal to its final chapter number and it isn’t the source of a chapter ability that has triggered but not yet left the stack, that Saga’s controller sacrifices it. See rule 715, “Saga Cards.”',
    '若一个有至少一个章节异能的传纪永久物上，学问指示物数量大于或等于最终章节编号，且它没有已触发但尚未离开堆叠的章节异能，其操控者将它牺牲。参见规则 715。'],
}

export function createRuleService(data) {
  const read = editionReader(data)
  const indexes = new WeakMap()
  async function build(edition) {
    const { map, version, status } = edition
    const translations = new Map()
    const titles = new Map()
    const files = []
    for (let chapter = 1; chapter <= 9; chapter++) {
      const file = 'cr/' + chapter + '.md'
      const lines = await data.lines(file)
      files.push({ file, title: stripMarkup(lines.find(l => l.startsWith('# '))?.slice(2) || String(chapter)), sections: [] })
      for (const [i, line] of lines.entries()) {
        const en = /^<b>(\d{3}\.\d+[a-z]*)\.?<\/b>\s*(.+)/.exec(line)
        if (en && lines[i-1]?.includes('cr' + en[1].replace('.', '-') + "'")) {
          const zh = stripMarkup(lines[i-1]).replace(/^\S+\s+/, '')
          translations.set(en[1], [clean(stripMarkup(en[2])), zh])
        }
        if (line.startsWith('##')) {
          const m = /^(\d{3}(?:\.\d+)?)\.?\s+(.+)$/.exec(stripMarkup(line.replace(/^#+\s*/, '')))
          if (m) titles.set(m[1], m[2])
        }
      }
    }
    const entries = new Map()
    const keywords = new Map()
    for (const [number, rule] of map) {
      const { english, extra, file, line } = rule
      const heading = !number.includes('.') || map.has(number + 'a') && /^(701|702)\./.test(number) && english.length < 65
      let chinese = ''
      const pair = localZh[number] ?? translations.get(number)
      if (pair?.[0] === clean(english)) chinese = pair[1]
      if (heading) {
        const title = titles.get(number)
        if (title?.endsWith(' ' + english)) chinese = title.slice(0, -english.length).trim()
        if (!number.includes('.')) files[Number(number[0])-1].sections.push({ id: number, title: [number, chinese, english].filter(Boolean).join(' ') })
        else {
          keywords.set(english.toLowerCase(), number)
          if (chinese) keywords.set(chinese, number)
        }
      }
      const text = [chinese, english, ...extra].filter(Boolean).join('\n')
      entries.set(number, { number, english, chinese, text, heading, file, line, version, status, source: 'source/current-cr.txt' })
    }
    return { entries, files, keywords, version, status }
  }

  async function index() {
    const edition = await read()
    if (!indexes.has(edition)) indexes.set(edition, build(edition))
    return indexes.get(edition)
  }

  async function searchRules(keyword, limit) {
    const needle = keyword.toLowerCase()
    const { entries, keywords } = await index()
    const key = keywords.get(needle)
    return [...entries.values()].filter(r => r.text.toLowerCase().includes(needle) || (key && r.number === key + 'a'))
      .sort((a,b) => rank(b) - rank(a)).slice(0,limit)
    function rank(r) {
      if (r.number === key) return 4
      if (r.number === key + 'a') return 3
      return r.heading ? 2 : 1
    }
  }

  /** Search the curated concept pages (Chinese rules commentary with CR citations). */
  async function searchConcepts(keyword, limit) {
    const needle = keyword.toLowerCase()
    const pages = await data.concepts()
    const matches = []
    for (const page of pages) {
      const titleHit = page.title.toLowerCase().includes(needle)
      const index = page.content.toLowerCase().indexOf(needle)
      if (!titleHit && index < 0) continue
      matches.push({
        slug: page.slug,
        title: page.title,
        source: `concepts/${page.slug}.md`,
        excerpt: index >= 0 ? excerptAround(page.content, index) : oneLine(page.title),
        crRefs: page.crRefs,
        titleHit,
      })

    }
    matches.sort((a, b) => Number(b.titleHit) - Number(a.titleHit))
    return matches.slice(0,limit).map(({ titleHit, ...rest }) => rest)
  }


  async function query(input, limit = 8) {
    const raw = input.trim()
    if (!raw) throw Error('请输入编号或关键词')
    const number = raw.toLowerCase().replace(/^cr\s*/, '').replace(/[-\s]+/, '.').replace(/\.$/, '')
    const { entries, version, status } = await index()
    const note = 'CR ' + version + ' · ' + ({ checked: '官网版本已核对', offline: '离线快照', unverified: '官网版本未核实' })[status]
    if (/^\d+(?:\.\d+[a-z]*)?$/.test(number)) {
      const exact = entries.get(number)
      const results = exact ? [exact] : []
      if (!exact || exact.heading) {
        for (const [id, rule] of entries) {
          if (id.startsWith(number + '.') || (id.startsWith(number) && /^[a-z]+$/.test(id.slice(number.length)))) results.push(rule)
          if (results.length >= limit) break
        }
      }
      if (!results.length) return { kind:'none', results, note: note + ' · 未找到 ' + number }
      return { kind: exact && !exact.heading ? 'rule' : 'section', results, note }
    }
    const hits = await searchRules(raw,limit)
    const concepts = await searchConcepts(raw,Math.min(limit,3))
    return { kind: hits.length ? 'keyword' : concepts.length ? 'concept' : 'none', results: [...hits,...concepts],
      note: note + (concepts.length ? ' · 概念页仅供检索，旧编号须回查英文原文。' : '') }
  }

  return { index, query, searchRules, searchConcepts, ruleMap: async () => (await index()).entries,
    keywordRule: async keyword => (await index()).keywords.get(keyword.toLowerCase()) }
}
