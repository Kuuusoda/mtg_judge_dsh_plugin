/**
 * Tournament-policy lookup across the Magic Tournament Rules (MTR), the
 * Infraction Procedure Guide (IPG), and the judge topic guides.
 *
 * Each document is indexed by its markdown headings: `MTR 5.2`, `IPG 2.1`, and
 * rules-numbered topic sections such as `613.6` each become one retrievable
 * section whose body includes its sub-headings.
 */

import { excerptAround, oneLine, stripMarkup, truncate } from './text.js'

const SETS = [
  {
    key: 'mtr',
    title: '万智牌比赛规则 (MTR)',
    dir: 'mtr',
    accepts: name => /^(?:chapter_\d+|appendix_[a-f]|intro)\.md$/u.test(name),
  },
  {
    key: 'ipg',
    title: '万智牌违规处理方针 (IPG)',
    dir: 'ipg',
    accepts: name => /^(?:chapter_\d+|intro)\.md$/u.test(name),
  },
  {
    key: 'reference',
    title: '裁判专题指南',
    dir: 'references',
    accepts: name => name.endsWith('.md'),
  },
]

const HEADING = /^(#{1,4})\s+(.+?)\s*$/u
const MAX_SECTION_CHARS = 7000

/** Lowercase identifier used for exact and suffix matching of a section query. */
function aliasOf(text) {
  return text.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/gu, '')
}

/** Derive the display id of one heading inside one document set. */
function identityOf(set, heading) {
  if (set.key === 'mtr') {
    const match = /^MTR\s+(\d+(?:\.\d+)*)/iu.exec(heading)
    if (match !== null) return { id: `MTR ${match[1]}`, number: match[1] }
  }
  if (set.key === 'ipg') {
    const match = /^(\d+(?:\.\d+)*)\.?(?:\s|$)/u.exec(heading)
    if (match !== null) return { id: `IPG ${match[1]}`, number: match[1] }
  }
  const numbered = /^(\d+(?:\.\d+)*)[.\s、]/u.exec(heading)
  if (numbered !== null) return { id: numbered[1], number: numbered[1] }
  return { id: heading, number: '' }
}

/**
 * @param {ReturnType<import('./data.js').createDataLayer>} data
 */
export function createDocService(data) {
  /** Build every section of every policy document once. */
  function index() {
    return data.memo('docSections', async () => {
      const sections = []
      const files = []
      for (const set of SETS) {
        const names = await data.markdownFiles(set.key, set.dir, set.accepts)
        for (const name of names) {
          const relative = `${set.dir}/${name}`
          const lines = await data.lines(relative)
          let fileTitle = name.replace(/\.md$/u, '')
          const headings = []
          for (let index = 0; index < lines.length; index++) {
            const raw = lines[index]
            if (raw === undefined) continue
            const match = HEADING.exec(raw)
            if (match === null) continue
            const level = match[1].length
            const heading = stripMarkup(match[2])
            if (level === 1) {
              if (fileTitle === name.replace(/\.md$/u, '')) fileTitle = heading
              continue
            }
            headings.push({ level, heading, line: index + 1 })
          }
          files.push({ doc: set.key, file: relative, title: fileTitle, sections: headings.length })
          const stack = []
          for (let order = 0; order < headings.length; order++) {
            const current = headings[order]
            if (current === undefined) continue
            while (stack.length > 0 && (stack[stack.length - 1]?.level ?? 0) >= current.level) stack.pop()
            const parentKey = stack.length > 0 ? stack[stack.length - 1].key : ''
            let end = lines.length
            for (let next = order + 1; next < headings.length; next++) {
              const candidate = headings[next]
              if (candidate !== undefined && candidate.level <= current.level) {
                end = candidate.line - 1
                break
              }
            }
            const body = lines.slice(current.line, end).join('\n').trim()
            const identity = identityOf(set, current.heading)
            const key = `${relative}:${current.line}`
            stack.push({ level: current.level, key })
            sections.push({
              key,
              parentKey,
              doc: set.key,
              docTitle: set.title,
              file: relative,
              line: current.line,
              level: current.level,
              id: identity.id,
              number: identity.number,
              alias: aliasOf(identity.id),
              title: current.heading,
              body,
            })
          }
        }
      }
      return { sections, files }
    })
  }

  /** Section list for one document, or a document inventory when no query is given. */
  async function tableOfContents(docKey, limit) {
    const { sections, files } = await index()
    const scoped = docKey === 'all' ? sections : sections.filter(section => section.doc === docKey)
    const inventory = (docKey === 'all' ? SETS : SETS.filter(set => set.key === docKey)).map((set) => {
      const own = files.filter(file => file.doc === set.key)
      return {
        key: set.key,
        title: set.title,
        files: own.map(file => `${file.file} — ${file.title}`),
        sectionCount: own.reduce((total, file) => total + file.sections, 0),
      }
    })
    const listed = scoped.slice(0, limit).map(section => ({
      id: section.id,
      doc: section.doc,
      title: section.title,
    }))
    return {
      kind: 'toc',
      docs: inventory,
      sections: listed,
      section: null,
      matches: [],
      note: scoped.length > limit
        ? `共 ${scoped.length} 个章节，仅列出前 ${limit} 个；用关键词或章节编号检索具体内容。`
        : '',
    }
  }

  /** Retrieve one section by id, optionally inside one document. */
  async function section(sectionId, docKey) {
    const needle = aliasOf(sectionId)
    if (needle.length < 2) return []
    const { sections } = await index()
    const scoped = docKey === 'all' || docKey === undefined
      ? sections
      : sections.filter(candidate => candidate.doc === docKey)
    const exact = scoped.filter(candidate => candidate.alias === needle)
    if (exact.length > 0) return exact
    return scoped.filter(candidate => candidate.alias.endsWith(needle))
  }

  /** Keyword scan across titles and bodies. */
  async function search(keyword, docKey, limit) {
    const { sections } = await index()
    const needle = keyword.toLowerCase()
    const scoped = docKey === 'all' ? sections : sections.filter(candidate => candidate.doc === docKey)
    const parentOf = new Map(sections.map(candidate => [candidate.key, candidate.parentKey]))
    const hits = []
    for (const candidate of scoped) {
      const titleHit = candidate.title.toLowerCase().includes(needle)
      const bodyIndex = candidate.body.toLowerCase().indexOf(needle)
      if (!titleHit && bodyIndex < 0) continue
      hits.push({
        titleHit,
        key: candidate.key,
        parentKey: candidate.parentKey,
        id: candidate.id,
        doc: candidate.doc,
        file: candidate.file,
        title: candidate.title,
        snippet: bodyIndex >= 0 ? excerptAround(candidate.body, bodyIndex) : oneLine(candidate.title),
      })
      if (hits.length >= limit * 3) break
    }
    hits.sort((a, b) => Number(b.titleHit) - Number(a.titleHit))
    // A child section repeats its parent's text: drop children whose ancestor matched,
    // and drop duplicate excerpts.
    const matchedKeys = new Set(hits.map(hit => hit.key))
    const seen = new Set()
    const unique = []
    for (const hit of hits) {
      let ancestor = hit.parentKey
      let insideMatch = false
      while (ancestor !== '' && ancestor !== undefined) {
        if (matchedKeys.has(ancestor)) {
          insideMatch = true
          break
        }
        ancestor = parentOf.get(ancestor) ?? ''
      }
      if (insideMatch) continue
      if (seen.has(hit.snippet)) continue
      seen.add(hit.snippet)
      unique.push(hit)
      if (unique.length >= limit) break
    }
    return unique.map(({ titleHit, key, parentKey, ...rest }) => rest)
  }

  /**
   * Answer one policy-document query.
   * @param {{ query?: string, doc?: 'all' | 'mtr' | 'ipg' | 'reference', limit?: number }} request
   */
  async function query(request) {
    const docKey = request.doc ?? 'all'
    const limit = request.limit ?? 8
    const raw = typeof request.query === 'string' ? request.query.trim() : ''

    if (raw.length === 0) return tableOfContents(docKey, Math.max(limit, 40))

    const candidates = await section(raw, docKey)
    if (candidates.length === 1) {
      const hit = candidates[0]
      const bounded = truncate(hit.body, MAX_SECTION_CHARS)
      return {
        kind: 'section',
        docs: [],
        sections: [],
        section: {
          id: hit.id,
          doc: hit.doc,
          docTitle: hit.docTitle,
          file: hit.file,
          line: hit.line,
          title: hit.title,
          text: bounded.text,
          chars: hit.body.length,
          truncated: bounded.truncated,
        },
        matches: [],
        note: bounded.truncated ? `该章节共 ${hit.body.length} 字，已截断显示。` : '',
      }
    }
    if (candidates.length > 1) {
      return {
        kind: 'matches',
        docs: [],
        sections: [],
        section: null,
        matches: candidates.slice(0, limit).map(hit => ({
          id: hit.id,
          doc: hit.doc,
          title: hit.title,
          snippet: '',
        })),
        note: `「${raw}」匹配到多个章节，请用「MTR 5.2」或「IPG 2.1」形式指明，或改用关键词。`,
      }
    }

    const matches = await search(raw, docKey, limit)
    if (matches.length === 0) {
      return {
        kind: 'none',
        docs: [],
        sections: [],
        section: null,
        matches: [],
        note: '未在 MTR / IPG / 专题指南中找到；可换用英文术语（如 bribery、slow play）或章节编号。',
      }
    }
    return { kind: 'matches', docs: [], sections: [], section: null, matches, note: '' }
  }

  return { query, index }
}
