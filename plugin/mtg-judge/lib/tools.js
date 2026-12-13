import { makeBrief } from './brief.js'
/**
 * Model-facing judge tools: schemas, rendering, and argument handling.
 *
 * Every tool returns a bounded, structured value and a text rendering of it, so a
 * judge answer can cite the rule text, the card, or the policy section verbatim.
 */

/** Text content block helper. */
function text(value) {
  return [{ type: 'text', text: value }]
}

/** Read a required non-empty string argument. */
function requireText(args, key, label) {
  const value = args?.[key]
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`缺少参数 ${key}：${label}`)
  }
  return value.trim()
}

/** Read an optional bounded integer argument. */
function optionalCount(args, key, fallback, min, max) {
  const value = args?.[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

/** A required-or-null scalar schema. */
function nullable(node) {
  return { oneOf: [node, { type: 'null' }] }
}

/** Shared JSON Schema for one card payload. */
const CARD_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: '英文牌名' },
    chineseName: { type: 'string', description: '官方中文牌名' },
    typeLine: { type: 'string' },
    manaCost: { type: 'string' },
    manaValue: nullable({ type: 'number' }),
    oracleText: { type: 'string' },
    power: nullable({ type: 'string' }),
    toughness: nullable({ type: 'string' }),
    loyalty: nullable({ type: 'string' }),
    keywords: { type: 'array', items: { type: 'string' } },
    colorIdentity: { type: 'array', items: { type: 'string' } },
    rarity: { type: 'string' },
    setName: { type: 'string' },
    releasedAt: { type: 'string' },
    legalFormats: { type: 'array', items: { type: 'string' } },
    bannedFormats: { type: 'array', items: { type: 'string' } },
    scryfallId: { type: 'string' },
    imageUrl: { type: 'string' },
    faces: {
      type: 'array',
      items: {
        type: 'object',
        properties: { en: { type: 'string' }, cn: { type: 'string' } },
      },
    },
  },
}

/** Shared JSON Schema for one candidate card name. */
const CANDIDATE_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      chineseName: { type: 'string' },
      scryfallId: { type: 'string' },
    },
  },
}

/** Render one card as a judge-readable block. */
function renderCard(card) {
  const title = [card.chineseName, card.name].filter(part => part.length > 0).join(' / ')
  const lines = [title]
  const typeLine = card.typeLine.length > 0 ? `类别：${card.typeLine}` : ''
  const cost = card.manaCost.length > 0 ? `法术力费用：${card.manaCost}（MV ${card.manaValue ?? '-'}）` : ''
  const stats = [
    card.power !== null ? `力量 ${card.power}` : '',
    card.toughness !== null ? `防御力 ${card.toughness}` : '',
    card.loyalty !== null ? `忠诚 ${card.loyalty}` : '',
  ].filter(part => part.length > 0).join('，')
  if (typeLine) lines.push(typeLine)
  if (cost) lines.push(cost)
  if (stats) lines.push(stats)
  if (card.keywords.length > 0) lines.push(`关键字：${card.keywords.join('、')}`)
  if (card.oracleText.length > 0) lines.push(`规则文本：\n${card.oracleText}`)
  if (card.faces.length > 1) lines.push(`双面：${card.faces.map(face => `${face.cn || face.en} (${face.en})`).join(' // ')}`)
  if (card.legalFormats.length > 0) lines.push(`合法赛制：${card.legalFormats.join('、')}`)
  if (card.bannedFormats.length > 0) lines.push(`禁用/限用：${card.bannedFormats.join('、')}`)
  if (card.setName.length > 0) lines.push(`代表印制：${card.setName}${card.releasedAt ? `（${card.releasedAt}）` : ''}，稀有度 ${card.rarity}`)
  if (card.scryfallId.length > 0) lines.push(`Scryfall：${card.scryfallId}`)
  if (card.imageUrl.length > 0) lines.push(`卡图：${card.imageUrl}`)
  return lines.join('\n')
}

/**
 * Build every tool definition bound to one corpus.
 * @param {{
 *   rules: ReturnType<import('./rules.js').createRuleService>,
 *   cards: ReturnType<import('./cards.js').createCardService>,
 *   docs: ReturnType<import('./docs.js').createDocService>,
 *   rulings: ReturnType<import('./rulings.js').createRulingsService>,
 *   activity: ReturnType<import('./activity.js').createActivityLog>,
 * }} services
 */
export function createToolDefinitions({ rules, cards, docs, rulings, activity }) {
  return [
    {
      name: 'mtg_rule',
      description: '查询《万智牌完整规则》(CR)。输入规则编号（如 613.6、704.5a、613）直接返回条文中英文原文与其下属条文；输入关键词（中文或英文，如 从属关系、dependency、堆叠）检索相关条文，并优先附带本地整理的概念页。按需复查原文。互动与裁判问题先用 mtg_brief 拆题，答复前再用它发布结论。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '规则编号或中英文关键词' },
          limit: { type: 'integer', description: '检索类查询最多返回的条文条数，默认 8，范围 1–20' },
        },
        required: ['query'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            kind: { type: 'string', description: 'rule=单条规则，section=章节下级条文，keyword=关键词命中，concept=概念页，none=未命中' },
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  number: { type: 'string' },
                  text: { type: 'string' },
                  chinese: { type: 'string' },
                  english: { type: 'string' },
                  file: { type: 'string' },
                  line: { type: 'integer' },
                  title: { type: 'string' },
                  excerpt: { type: 'string' },
                  crRefs: { type: 'array', items: { type: 'string' } },
                },
              },
            },
            note: { type: 'string' },
          },
          required: ['kind', 'results', 'note'],
        },
        render(_args, value) {
          const parts = []
          for (const item of value.results) {
            if (item.title !== undefined) {
              const refs = item.crRefs !== undefined && item.crRefs.length > 0 ? `\n相关规则：${item.crRefs.join('、')}` : ''
              parts.push(`【概念页】${item.title}\n${item.excerpt ?? ''}${refs}`)
              continue
            }
            const body = item.text ?? ''
            const source = item.file !== undefined ? `\n（来源 ${item.source ?? item.file}${item.line !== undefined ? `:${item.line}` : ''}）` : ''
            const hasNumber = item.number !== undefined && item.number !== ''
            const label = hasNumber && !body.startsWith(item.number) ? `规则 ${item.number}\n` : ''
            parts.push(`${label}${body}${source}`)
          }
          if (value.note.length > 0) parts.push(value.note)
          return text(parts.length > 0 ? parts.join('\n\n---\n\n') : '未找到相关条文。')
        },
      },
      async execute(args) {
        const query = requireText(args, 'query', '规则编号或关键词')
        const limit = optionalCount(args, 'limit', 8, 1, 20)
        const result = await rules.query(query, limit)
        const first = result.results[0]
        if (first !== undefined && first.file !== undefined && first.number !== undefined && first.number !== '') {
          activity.record({ kind: 'rule', file: first.file, id: first.number, title: first.number })
        }
        return result
      },
    },

    {
      name: 'mtg_card',
      description: '查询单卡 Oracle 牌面信息：中英文牌名、类别、法术力费用、规则文本、力量/防御力/忠诚、关键字、赛制合法性、Scryfall 编号与卡图链接。中文或英文牌名均可，支持拼写近似匹配；本地牌库未收录时回退 Scryfall 联网查询。涉及具体牌张的问题，先用它取得准确牌面文本，不要凭记忆回答。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '中文或英文牌名，可含标点与俗称' },
          allowNetwork: { type: 'boolean', description: '本地未命中时是否允许联网查询 Scryfall，默认 true' },
        },
        required: ['name'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            found: { type: 'boolean' },
            matchedBy: nullable({ type: 'string' }),
            card: { oneOf: [structuredClone(CARD_SCHEMA), { type: 'null' }] },
            candidates: CANDIDATE_SCHEMA,
            note: { type: 'string' },
          },
          required: ['found', 'card', 'candidates', 'note'],
        },
        render(_args, value) {
          if (value.found && value.card !== null) {
            const parts = [renderCard(value.card)]
            if (value.note.length > 0) parts.push(value.note)
            return text(parts.join('\n\n'))
          }
          const lines = [value.note.length > 0 ? value.note : '未找到该牌。']
          if (value.candidates.length > 0) {
            lines.push(`可能的牌名：\n${value.candidates.map(item => `- ${item.chineseName || item.name} (${item.name})`).join('\n')}`)
          }
          return text(lines.join('\n\n'))
        },
      },
      async execute(args) {
        const name = requireText(args, 'name', '牌名')
        const result = await cards.lookup(name, { allowNetwork: args?.allowNetwork !== false })
        if (result.found && result.card !== null) activity.record({ kind: 'card', name: result.card.name })
        return result
      },
    },

    {
      name: 'mtg_name',
      description: '中英牌名互译：基于 3.5 万张牌的官方中文名册。中文名返回英文名，英文名返回官方中文译名，并给出 Scryfall 编号、卡图与双面牌各面名称。中文牌名不可臆测，回答前先用它确认准确译名。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '中文或英文牌名' },
        },
        required: ['name'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            found: { type: 'boolean' },
            englishName: { type: 'string' },
            chineseName: { type: 'string' },
            scryfallId: { type: 'string' },
            imageUrl: { type: 'string' },
            source: { type: 'string' },
            faces: {
              type: 'array',
              items: {
                type: 'object',
                properties: { en: { type: 'string' }, cn: { type: 'string' } },
              },
            },
            candidates: CANDIDATE_SCHEMA,
          },
          required: ['found', 'englishName', 'chineseName', 'source', 'candidates'],
        },
        render(_args, value) {
          if (value.found) {
            const title = value.chineseName.length > 0 && value.chineseName !== value.englishName
              ? `${value.chineseName} (${value.englishName})`
              : value.englishName
            const lines = [title]
            if (value.faces.length > 1) lines.push(`双面：${value.faces.map(face => `${face.cn} (${face.en})`).join(' // ')}`)
            if (value.scryfallId.length > 0) lines.push(`Scryfall：${value.scryfallId}`)
            if (value.imageUrl.length > 0) lines.push(`卡图：${value.imageUrl}`)
            if (value.source === 'no_translation') lines.push('该牌没有官方中文译名，保留英文原名。')
            return text(lines.join('\n'))
          }
          const lines = ['请确认完整牌名，或改用 mtg_card。']
          if (value.candidates.length > 0) {
            lines.push(`可能的牌名：\n${value.candidates.map(item => `- ${item.chineseName || item.name} (${item.name})`).join('\n')}`)
          }
          return text(lines.join('\n'))
        },
      },
      async execute(args) {
        const name = requireText(args, 'name', '牌名')
        return cards.translate(name, { allowNetwork: true })
      },
    },

    {
      name: 'mtg_rulings',
      description: '查询单卡的 WotC 官方裁定（Oracle rulings）。单卡疑难（进场触发时点、复制效应、P/T 定义、替代式效应互动等）必查：这些裁定不在完整规则里，只写在官方 FAQ 中。联网取 Scryfall 并本地缓存 一天，历史缓存仅供参考，冲突以现行英文 CR 为准，结果按发布日期倒序。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '中文或英文牌名，或 Scryfall 编号' },
          refresh: { type: 'boolean', description: '跳过本地缓存强制联网刷新，默认 false' },
        },
        required: ['name'],
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            found: { type: 'boolean' },
            card: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                chineseName: { type: 'string' },
                scryfallId: { type: 'string' },
              },
            },
            rulings: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  publishedAt: { type: 'string' },
                  comment: { type: 'string' },
                },
              },
            },
            source: { type: 'string' },
            fetchedAt: { type: 'string' },
            note: { type: 'string' },
          },
          required: ['found', 'card', 'rulings', 'source', 'note'],
        },
        render(_args, value) {
          const label = [value.card.chineseName, value.card.name].filter(part => part.length > 0).join(' / ')
          const lines = [label.length > 0 ? `${label}` : '单卡裁定']
          if (value.fetchedAt.length > 0) lines.push(`（来源 ${value.source}，取回日期 ${value.fetchedAt}）`)
          for (const ruling of value.rulings) {
            lines.push(`[${ruling.publishedAt || '日期不明'}] ${ruling.comment}`)
          }
          if (value.note.length > 0) lines.push(value.note)
          return text(lines.join('\n\n'))
        },
      },
      async execute(args) {
        const name = requireText(args, 'name', '牌名')
        const result = await rulings.get(name, { refresh: args?.refresh === true })
        if (result.found && result.card.name !== '') activity.record({ kind: 'card', name: result.card.name })
        return result
      },
    },

    {
      name: 'mtg_judge_doc',
      description: '查询比赛执法文档：《万智牌比赛规则》(MTR)、《违规处理方针》(IPG) 与裁判专题指南。按章节编号（MTR 5.2、IPG 2.1、613.6）取整节原文，或按关键词（贿赂、迟到、遗漏触发、bribery）检索；不带 query 时返回文档目录与章节清单。处罚与执法问题必须以它为依据。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '章节编号或关键词；省略时返回目录' },
          doc: {
            type: 'string',
            enum: ['all', 'mtr', 'ipg', 'reference'],
            description: '限定检索范围：all=全部（默认），mtr=比赛规则，ipg=违规处理方针，reference=裁判专题指南',
          },
          limit: { type: 'integer', description: '最多返回的章节/命中条数，默认 8，范围 1–40' },
        },
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            kind: { type: 'string', description: 'toc=目录，section=整节原文，matches=命中列表，none=未命中' },
            docs: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  title: { type: 'string' },
                  sectionCount: { type: 'integer' },
                  files: { type: 'array', items: { type: 'string' } },
                },
              },
            },
            sections: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  doc: { type: 'string' },
                  title: { type: 'string' },
                },
              },
            },
            section: {
              oneOf: [
                {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    doc: { type: 'string' },
                    docTitle: { type: 'string' },
                    file: { type: 'string' },
                    line: { type: 'integer' },
                    title: { type: 'string' },
                    text: { type: 'string' },
                    chars: { type: 'integer' },
                    truncated: { type: 'boolean' },
                  },
                },
                { type: 'null' },
              ],
            },
            matches: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  doc: { type: 'string' },
                  title: { type: 'string' },
                  snippet: { type: 'string' },
                },
              },
            },
            note: { type: 'string' },
          },
          required: ['kind', 'docs', 'sections', 'section', 'matches', 'note'],
        },
        render(_args, value) {
          if (value.kind === 'section' && value.section !== null) {
            const section = value.section
            const parts = [`【${section.id}】${section.title}`, section.text]
            if (value.note.length > 0) parts.push(value.note)
            parts.push(`（来源 ${section.file}:${section.line}）`)
            return text(parts.join('\n\n'))
          }
          if (value.kind === 'toc') {
            const parts = value.docs.map(doc => `${doc.title} — ${doc.sectionCount} 节\n${doc.files.map(file => `- ${file}`).join('\n')}`)
            if (value.sections.length > 0) {
              parts.push(`章节：\n${value.sections.map(section => `- ${section.id} ${section.title}`).join('\n')}`)
            }
            if (value.note.length > 0) parts.push(value.note)
            return text(parts.join('\n\n'))
          }
          if (value.matches.length > 0) {
            const lines = value.matches.map(match => `- 【${match.id}】${match.title}${match.snippet.length > 0 ? `\n  ${match.snippet}` : ''}`)
            if (value.note.length > 0) lines.push(value.note)
            return text(lines.join('\n'))
          }
          return text(value.note.length > 0 ? value.note : '未找到相关章节。')
        },
      },
      async execute(args) {
        const doc = ['all', 'mtr', 'ipg', 'reference'].includes(args?.doc) ? args.doc : 'all'
        const limit = optionalCount(args, 'limit', 8, 1, 40)
        const result = await docs.query({ query: args?.query, doc, limit })
        const section = result.section
        if (result.kind === 'section' && section !== null) {
          activity.record({ kind: 'doc', doc: section.doc, file: section.file, id: section.id, title: section.title })
        }
        return result
      },
    },

    {
      name: 'mtg_brief',
      description: '所有 MTG 规则、互动和执法提问的首选入口。先传用户原问，自动解析简称与检索线索。若返回 case，核实适用前提后按步骤答复。否则查 mtg_card、mtg_rulings、mtg_rule 和 mtg_judge_doc 核实英文原文，确认区域、时序、选择权和 REL，逐项检查例外。答复前再次调用本工具提交原问、完整牌名、结论、每步带精确编号的 steps。clarify 时先追问或修正，禁止凭旧释疑和概念页定案。',
      parameters: {
        type: 'object',
        properties: {
          question: {type:'string', description:'保留完整提问和上下文'},
          cards: {type:'array', items:{type:'string'}, description:'全部相关牌名，含俗称，最多 6 张'},
          rules: {type:'array',items:{type:'string'},description:'精确 CR 编号，如 613.8a'},
          docs: {type:'array',items:{type:'string'},description:'精确章节，如 MTR 4.5、IPG 2.1'},
          rel: {type:'string',enum:['regular','competitive','professional'],description:'已确认的比赛执法严格度'},
          assumptions: {type:'array',items:{type:'string'},description:'本裁决适用的局面和例外'},
          conclusion: {type:'string',description:'一句话裁决和现场操作'},
          steps: {type:'array',items:{type:'string'},description:'每步说明事实与适用条件，附条号，如「目标在结算时全部不合法，咒语不结算。 CR 608.2b」。最多 6 步'},
        },
      },
      output: {
        schema: {
          type:'object',
          properties:{
            published:{type:'boolean'},
            ...Object.fromEntries(['question','state','version','status','conclusion','note'].map(key=>[key,{type:'string'}])),
            ...Object.fromEntries(['steps','assumptions','unresolved','guidance'].map(key=>[key,{type:'array',items:{type:'string'}}])),
            ...Object.fromEntries(Object.entries({
              cards:['input','name','chineseName','typeLine','oracleText','matchedBy','rulingStatus','fetchedAt'],
              candidates:['input','name','chineseName'], rules:['number','file','text'], docs:['id','title','file']
            }).map(([key,fields])=>[key,{type:'array',items:{type:'object',properties:Object.fromEntries(fields.map(field=>[field,{type:'string'}]))}}])),
          },
          required:['published','question','state','version','cards','rules','docs','unresolved','steps','conclusion','note'],
        },
        render(_args, v) {
          return text([
            [v.question, v.state, 'CR ' + v.version, v.status].join(' · '),
            v.conclusion, ...v.assumptions, ...v.steps, ...v.guidance,
            ...v.cards.map(c=>[c.input,c.chineseName,c.name,c.typeLine,c.oracleText,'释疑缓存 '+c.rulingStatus+' '+c.fetchedAt].join(' / ')),
            ...v.rules.map(r=>'CR '+r.number+' '+r.text),
            ...v.docs.map(d=>d.title),
            ...v.unresolved.map(s=>'待确认 '+s),
            ...v.candidates.map(c=>c.input+' → '+c.name),
            v.note,
          ].filter(Boolean).join('\n'))
        },
      },
      async execute(args) {
        const brief = await makeBrief({cards,rules,docs,rulings},args)
        activity.publishBrief(brief)
        return {published:true,...brief}
      },
    },
  ]
}
