/**
 * Browser half of the MTG judge plugin: a right-Sidebar panel that shows the
 * Comprehensive Rules, the tournament documents, and one card with its rulings.
 *
 * Everything reads the Host half's `/mtg-judge/api` route, so the panel and the
 * agent tools answer from the same corpus.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-mtg-judge',
  factory(require) {
    const React = require('react')
    const e = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'mtgJudge'
    const TAB_KIND = 'mtg-judge'
    const TAB_ID = '@local/dsh-mtg-judge/panel'
    const API = '/mtg-judge/api'


    const TABS = [
      { key: 'brief', label: 'brief.tab', scope: 'brief' },
      { key: 'card', label: 'card.tab', scope: 'card' },
      { key: 'cr', label: 'doc.cr', scope: 'cr' },
      { key: 'mtr', label: 'doc.mtr', scope: 'mtr' },
      { key: 'ipg', label: 'doc.ipg', scope: 'ipg' },
      { key: 'reference', label: 'doc.reference', scope: 'reference' },
    ]

    const COPY = {
      zh: {
        'tab.title': '万智牌裁判手册',
        'tab.guide': '万智牌裁判手册：规则条文与单卡查询',
        'tab.guide.description': 'CR / MTR / IPG 全文检索，单卡牌面与官方释疑',
        'brief.tab': '裁决',
        'brief.start': '在主对话框里提问',
        'brief.empty': '说出牌名和场上情况。裁决发布后，在这里点条号查原文，点牌名看释疑。',
        'brief.paused': '「跟随对话」已关闭。打开右上角的开关，就能同步主对话里的裁决。',
        'brief.examples': '点开示例试试',
        'brief.shortcuts': '常用条文',
        'brief.backExamples': '返回示例列表',
        'brief.fresh': '有新裁决 · 查看',
        'brief.question': '本次问题',
        'brief.cards': '牌张',
        'brief.rules': '规则条文',
        'brief.docs': '执法文档',
        'brief.unresolved': '未能解析',
        'brief.expand': '展开',
        'brief.collapse': '收起',
        'brief.openCard': '打开单卡页',
        'brief.openRule': '跳到条文',
        'brief.openDoc': '跳到章节',
        'brief.auto': '自动带出',
        'brief.moreRulings': '看全部释疑',
        'brief.conclusion': '裁决结论',
        'brief.steps': '裁决步骤',
        'brief.assumptions': '待确认前提',
        'card.tab': '单卡',
        'doc.cr': 'CR',
        'doc.mtr': 'MTR',
        'doc.ipg': 'IPG',
        'doc.reference': '专题',
        'card.placeholder': '牌名或别名',
        'doc.placeholder': '条号或关键词',
        'action.search': '检索',
        'follow.on': '跟随对话',
        'follow.off': '手动',
        'follow.hint': '同步主对话的裁决',
        'action.back': '返回',
        'action.backRuling': '返回裁决',
        'action.backCard': '返回单卡',
        'action.open': '打开万智牌裁判手册',
        'state.loading': '载入中…',
        'state.empty': '没有内容。',
        'state.noresult': '没有匹配结果。',
        'state.failed': '读取失败',
        'state.hint': '输入牌名开始查询，例如「闪电击」或 Lightning Bolt。',
        'card.oracle': '规则文本',
        'card.meta': '牌张信息',
        'card.rulings': '官方释疑',
        'card.noRulings': '该牌没有官方释疑记录。',
        'card.candidates': '相近牌名',
        'card.formats': '合法赛制',
        'card.banned': '禁用 / 限用',
        'card.source': '牌面与卡图：mtgch 名册 + Scryfall',
        'doc.sections': '共 {count} 节',
        'result.rules': '规则条文',
        'result.docs': '文档章节',
      },
      en: {
        'tab.title': 'MTG Judge Handbook',
        'tab.guide': 'MTG Judge Handbook: rules text and card lookup',
        'tab.guide.description': 'Full-text CR / MTR / IPG search, card faces and official rulings',
        'brief.tab': 'Ruling',
        'brief.start': 'Ask in the main chat',
        'brief.empty': 'Describe the cards and the game state. Once a ruling appears here, select a citation or card name to check the source.',
        'brief.paused': 'Turn on the switch at the top right to sync rulings from the main chat.',
        'brief.examples': 'Try an example',
        'brief.shortcuts': 'Common rules',
        'brief.backExamples': 'Back to examples',
        'brief.fresh': 'New ruling · View',
        'brief.question': 'Question',
        'brief.cards': 'Cards',
        'brief.rules': 'Rules',
        'brief.docs': 'Policy',
        'brief.unresolved': 'Unresolved',
        'brief.expand': 'Expand',
        'brief.collapse': 'Collapse',
        'brief.openCard': 'Open the card tab',
        'brief.openRule': 'Open the rule',
        'brief.openDoc': 'Open the section',
        'brief.auto': 'From keywords',
        'brief.moreRulings': 'All rulings',
        'brief.conclusion': 'Ruling',
        'brief.steps': 'Decision steps',
        'brief.assumptions': 'Assumptions to confirm',
        'card.tab': 'Card',
        'doc.cr': 'Rules',
        'doc.mtr': 'MTR',
        'doc.ipg': 'IPG',
        'doc.reference': 'Topics',
        'card.placeholder': 'Card name in English or Chinese, then Enter',
        'doc.placeholder': 'Rule number or keyword, then Enter',
        'action.search': 'Search',
        'follow.on': 'Following',
        'follow.off': 'Manual',
        'follow.hint': 'While on, cards and rules looked up in the conversation open here',
        'action.back': 'Back',
        'action.backRuling': 'Back to ruling',
        'action.backCard': 'Back to card',
        'action.open': 'Open the MTG Judge Handbook',
        'state.loading': 'Loading…',
        'state.empty': 'Nothing here.',
        'state.noresult': 'No matches.',
        'state.failed': 'Request failed',
        'state.hint': 'Type a card name to start, for example Lightning Bolt.',
        'card.oracle': 'Rules text',
        'card.meta': 'Card',
        'card.rulings': 'Official rulings',
        'card.noRulings': 'No rulings recorded for this card.',
        'card.candidates': 'Close matches',
        'card.formats': 'Legal formats',
        'card.banned': 'Banned / restricted',
        'card.source': 'Card data and art: mtgch roster + Scryfall',
        'doc.sections': '{count} sections',
        'result.rules': 'Rules',
        'result.docs': 'Sections',
      },
    }

    // Lucide icon nodes. See docs/LUCIDE-LICENSE.txt.
    const icons = {"Scale":[["path",{"d":"m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z","key":"7g6ntu"}],["path",{"d":"m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z","key":"ijws7r"}],["path",{"d":"M7 21h10","key":"1b0cd5"}],["path",{"d":"M12 3v18","key":"108xh3"}],["path",{"d":"M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2","key":"3gwbw2"}]],"ArrowLeft":[["path",{"d":"m12 19-7-7 7-7","key":"1l729n"}],["path",{"d":"M19 12H5","key":"x3x0zl"}]],"ChevronRight":[["path",{"d":"m9 18 6-6-6-6","key":"mthhwq"}]],"Search":[["circle",{"cx":"11","cy":"11","r":"8","key":"4ej97u"}],["path",{"d":"m21 21-4.3-4.3","key":"1qie3q"}]],"BookOpen":[["path",{"d":"M12 7v14","key":"1akyts"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z","key":"ruj8y"}]],"Library":[["path",{"d":"m16 6 4 14","key":"ji33uf"}],["path",{"d":"M12 6v14","key":"1n7gus"}],["path",{"d":"M8 8v12","key":"1gg7y9"}],["path",{"d":"M4 4v16","key":"6qkkli"}]],"Layers":[["path",{"d":"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z","key":"zw3jo"}],["path",{"d":"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12","key":"1wduqc"}],["path",{"d":"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17","key":"kqbvx6"}]],"Copy":[["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2","key":"17jyea"}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2","key":"zix9uf"}]],"Check":[["path",{"d":"M20 6 9 17l-5-5","key":"1gmf2c"}]],"CircleHelp":[["circle",{"cx":"12","cy":"12","r":"10","key":"1mglay"}],["path",{"d":"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3","key":"1u773s"}],["path",{"d":"M12 17h.01","key":"p32p05"}]],"CircleAlert":[["circle",{"cx":"12","cy":"12","r":"10","key":"1mglay"}],["line",{"x1":"12","x2":"12","y1":"8","y2":"12","key":"1pkeuh"}],["line",{"x1":"12","x2":"12.01","y1":"16","y2":"16","key":"4dfq90"}]],"X":[["path",{"d":"M18 6 6 18","key":"1bl5f8"}],["path",{"d":"m6 6 12 12","key":"d8bk6v"}]]}
    function icon(name,size=16) {
      return e('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},icons[name].map(([tag,attrs])=>e(tag,attrs)))
    }
    const CSS = `
.mtgj-root { --ink:var(--dsw-alias-label-primary,#202725); --soft:var(--dsw-alias-label-secondary,#5e6966); --line:color-mix(in srgb,var(--ink) 13%,transparent); --wash:color-mix(in srgb,var(--ink) 5%,transparent); --accent:color-mix(in srgb,#009579 68%,var(--ink)); --tint:color-mix(in srgb,var(--accent) 9%,transparent); display:flex; flex-direction:column; height:100%; min-width:0; color:var(--ink); font:13px/1.65 "PingFang SC","Microsoft YaHei",sans-serif; overflow-wrap:anywhere; container-type:inline-size }
.mtgj-root * {box-sizing:border-box;letter-spacing:0}
.mtgj-root button,.mtgj-root input {font:inherit; color:inherit; border:none; background:transparent; padding:0; min-width:0}
.mtgj-root button {cursor:pointer}
.mtgj-root button:focus-visible,.mtgj-root summary:focus-visible {outline:2px solid var(--accent);outline-offset:-2px}
.mtgj-root button:hover {color:var(--accent); background-color:var(--wash)}
.mtgj-root svg {flex:none;vertical-align:middle}
.mtgj-head,.mtgj-flex,.mtgj-search,.mtgj-root .mtgj-back,.mtgj-root .mtgj-icon {display:flex; align-items:center; gap:8px}
.mtgj-head {padding:14px 16px 8px; font-size:15px;font-weight:650}
.mtgj-head>svg,.mtgj-title svg {color:var(--accent)}
.mtgj-head .mtgj-follow {margin-left:auto;display:flex;align-items:center;gap:7px;font-size:12px;font-weight:400;color:var(--soft)}
.mtgj-follow i {display:block;width:26px;height:15px;background:var(--soft);border-radius:8px;padding:3px}
.mtgj-follow i:before {content:"";display:block;width:9px;height:9px;border-radius:50%;background:white}
.mtgj-follow[aria-checked=true] i {background:var(--accent)}
.mtgj-follow[aria-checked=true] i:before {transform:translateX(11px)}
.mtgj-tabs {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));padding:0 8px; border-bottom:1px solid var(--line)}
.mtgj-tabs .mtgj-tab {padding:9px 0; font-size:12px;color:var(--soft);border-bottom:2px solid transparent}
.mtgj-tabs .mtgj-tab[aria-current=page] {border-color:var(--accent);color:var(--accent);font-weight:650}
.mtgj-search {margin:12px 14px 4px; padding:5px 8px; border:1px solid var(--line);border-radius:7px; color:var(--soft);background:var(--wash)}
.mtgj-search:focus-within {border-color:var(--accent)}
.mtgj-search input {flex:1;color:var(--ink);outline:none}
.mtgj-search .mtgj-button {color:var(--accent);font-size:12px;padding:2px 4px;flex:none}
.mtgj-body {min-height:0; flex:1; overflow:auto; padding:0 16px 20px}
.mtgj-root .mtgj-row {width:100%;display:flex;flex-direction:column;align-items:flex-start;text-align:left;padding:10px 2px;border-bottom:1px solid var(--line);gap:2px}
.mtgj-row-title {font-weight:550}
.mtgj-row-sub,.mtgj-sub,.mtgj-date,.mtgj-empty,.mtgj-back,.mtgj-label,.mtgj-group,.mtgj-root .mtgj-back {color:var(--soft);font-size:12px}
.mtgj-root .mtgj-back {padding:10px 0}
.mtgj-root .mtgj-fresh {display:flex;align-items:center;gap:6px;width:100%;margin:10px 0 2px;padding:7px 10px;border-radius:7px;background:var(--tint);color:var(--accent);font-size:12px;font-weight:600;text-align:left}
.mtgj-root .mtgj-fresh svg {margin-left:auto}
.mtgj-label,.mtgj-group,.mtgj-title {font-weight:600;margin:16px 0 6px}
.mtgj-title {display:flex;align-items:center;gap:7px;font-size:13px}
.mtgj-intro {margin:16px 0 20px;padding:12px 14px;background:var(--tint);border-radius:8px}
.mtgj-intro .mtgj-title {margin:0 0 5px;font-size:14px}
.mtgj-empty,.mtgj-error {padding:14px 0}
.mtgj-error {color:var(--dsw-alias-state-error-primary,#b95b29)}
.mtgj-doc {line-height:1.8}
.mtgj-doc :is(h1,h2,h3,h4) {font-size:14px}
.mtgj-doc p {margin:6px 0 12px;white-space:pre-wrap}
.mtgj-doc p:lang(en),.mtgj-doc p:has(>strong:only-child) {color:var(--soft)}
.mtgj-doc strong {font-weight:550}
.mtgj-context {display:flex;align-items:center;gap:6px;margin:14px 0 4px;color:var(--soft);font-size:12px}
.mtgj-context svg {color:var(--accent)}
.mtgj-relocate {margin-left:auto;color:var(--accent);font-size:12px;white-space:nowrap}
.mtgj-rules {margin:4px 0 10px}
.mtgj-rule {display:flex;gap:10px;padding:8px 6px 8px 10px;border-top:1px solid var(--line)}
.mtgj-rule:first-child {border-top:0}
.mtgj-rule-id {flex:none;width:58px;padding-top:2px;font:550 11px/1.7 ui-monospace,monospace;color:var(--soft);white-space:nowrap}
.mtgj-rule-body {flex:1;min-width:0;line-height:1.75}
.mtgj-rule-body p {margin:2px 0 7px;white-space:pre-wrap}
.mtgj-rule-body p:first-child {margin-top:0}
.mtgj-rule-body p:last-child {margin-bottom:0}
.mtgj-rule-head .mtgj-rule-id {color:var(--ink);font-weight:650}
.mtgj-rule-head .mtgj-rule-body {font-weight:600}
.mtgj-target {background:var(--tint);box-shadow:inset 3px 0 0 var(--accent);border-radius:0 6px 6px 0}
.mtgj-target .mtgj-rule-id {color:var(--accent);font-weight:700}
.mtgj-root .mtgj-link,.mtgj-root .mtgj-ref {color:var(--accent);text-decoration:underline;text-underline-offset:3px}
.mtgj-table {display:grid;grid-template-columns: 1fr 1fr}
.mtgj-cell {padding:5px;border:1px solid var(--line)}
.mtgj-card {display:flex;flex-direction:column;gap:4px;padding-top:10px}
.mtgj-art {max-height:265px;max-width:100%;align-self:center;border-radius:7px}
.mtgj-name {font-size:16px;font-weight:600}
.mtgj-text {white-space:pre-wrap}
.mtgj-chips {display:flex;flex-wrap:wrap;gap:4px}
.mtgj-chip {font-size:11px;background:var(--wash);padding:2px 5px;border-radius:4px}
.mtgj-ruling {padding:10px 0;border-top:1px solid var(--line)}
.mtgj-bcard {display:flex;flex-direction:column;gap:8px;padding:10px 11px;margin-bottom:9px;border:1px solid var(--line);border-radius:9px;background:var(--wash)}
.mtgj-bhead {display:flex;align-items:flex-start;gap:11px;width:100%;text-align:left;border-radius:6px}
.mtgj-bthumb {display:block;flex:none;width:74px;height:auto;border-radius:6px}
.mtgj-bthumb.mtgj-bthumb-empty {display:flex;align-items:center;justify-content:center;height:104px;background:var(--wash);color:var(--soft)}
.mtgj-binfo {display:flex;flex-direction:column;gap:2px;min-width:0}
.mtgj-bname {font-weight:650}
.mtgj-balias {font-size:11px;color:var(--soft)}
.mtgj-bsub {font-size:12px;color:var(--soft)}
.mtgj-bmeta {font-size:11.5px;line-height:1.55;color:var(--soft)}
.mtgj-boracle {white-space:pre-wrap;font-size:12.5px;line-height:1.7;padding:7px 10px;border-left:2px solid var(--line);background:var(--wash);border-radius:0 6px 6px 0}
.mtgj-blink {display:inline-flex;align-items:center;gap:3px;align-self:flex-start;padding:2px 0;font-size:12px;color:var(--accent)}
.mtgj-question {display:flex;gap:8px;align-items:baseline;padding:14px 0 11px;font-weight:550}
.mtgj-question svg {align-self:flex-start;margin-top:3px;color:var(--soft)}
.mtgj-decision {background:var(--tint);border-left:3px solid var(--accent);padding:10px 13px}
.mtgj-decision .mtgj-flex {color:var(--accent);font-size:12px;font-weight:600}
.mtgj-conclusion {font-size:15px;font-weight:600;line-height:1.65;margin:4px 0 5px}
.mtgj-root .mtgj-icon {width:26px;height:26px;justify-content:center;margin-left:auto;border-radius:5px}
.mtgj-steps {padding:0;margin:10px 0;list-style:none;counter-reset:step}
.mtgj-steps li {position:relative;padding:0 0 13px 30px;counter-increment:step}
.mtgj-steps li:before {position:absolute;left:0;top:1px;content:counter(step);background:var(--wash);border:1px solid var(--line);border-radius:50%;width:19px;height:19px;text-align:center;font:600 11px/19px ui-monospace,monospace;color:var(--soft)}
.mtgj-steps li:not(:last-child):after {content:"";position:absolute;top:26px;bottom:4px;left:10px;border-left:1px solid var(--line)}
.mtgj-root .mtgj-ref {display:inline-block;white-space:nowrap;text-decoration:none;font:550 12px/1.65 ui-monospace,monospace; margin:2px 2px 0 0; border-bottom:1px dotted currentColor}
.mtgj-root .mtgj-item {display:flex;align-items:center;gap:10px;padding:10px 0;width:100%;text-align:left;border-bottom:1px solid var(--line)}
.mtgj-item>span {flex:1;min-width:0}
.mtgj-item>svg {color:var(--soft)}
.mtgj-item small {display:block;color:var(--soft);font-size:12px}
.mtgj-item .mtgj-snippet {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mtgj-item b {font-weight:600}
.mtgj-root details {margin:12px 0}
.mtgj-root summary {cursor:pointer;font-weight:600}
.mtgj-root summary::marker {color:var(--accent)}
.mtgj-version {font:11px/1.65 ui-monospace,monospace;color:var(--soft);margin:16px 0 6px}
.mtgj-warning {padding:10px 0;color:var(--ink);border-bottom:1px solid var(--line)}
.mtgj-warning svg {color:#bd812b;margin-right:6px}
@container (max-width:310px) {.mtgj-body{padding-inline:10px}.mtgj-head{padding-inline:10px}.mtgj-tabs .mtgj-tab {font-size:11px}.mtgj-conclusion{font-size:14px}}
`

    // ── data access ─────────────────────────────────────────────────
    async function fetchJson(path) {
      const response = await fetch(API + path, {cache:'no-store'})
      if (!response.ok) throw Error(String(response.status))
      return response.json()
    }

    /** Load one API route into component state. */
    function useApi(path) {
      const [state, setState] = useState({ path, data: undefined, error: undefined })
      useEffect(() => {
        if (path === undefined) {
          setState({ path, data: undefined, error: undefined })
          return undefined
        }
        let live = true
        setState(current => (current.path === path ? current : { path, data: undefined, error: undefined }))
        fetchJson(path).then(
          data => { if (live) setState({ path, data, error: undefined }) },
          error => { if (live) setState({ path, data: undefined, error }) },
        )
        return () => { live = false }
      }, [path])
      return path===state.path ? state : {path}
    }

    // ── markdown (deliberately small: the corpus uses headings, bold, lists, tables) ──
    /** `[613.7](/cr/6/#cr613-7)` -> the rule it points at, in the chapter that holds it. */
    function ruleTargetOf(url) {
      const anchor = /#cr(\d+)(?:-(\d+[a-z]*))?/u.exec(url)
      if (anchor === null) return undefined
      const chapter = /\/cr\/(\d+)\//u.exec(url)
      return {
        file: chapter === null ? undefined : `cr/${chapter[1]}.md`,
        id: anchor[2] ? `${anchor[1]}.${anchor[2]}` : anchor[1],
      }
    }

    function inline(text, keyBase, onRule) {
      const parts = []
      const pattern = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]*)\)/g
      let last = 0
      let match
      let index = 0
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) parts.push(text.slice(last, match.index))
        const key = `${keyBase}-${index}`
        if (match[1] !== undefined) {
          parts.push(e('strong', { key }, match[1]))
        } else if (match[2] !== undefined) {
          parts.push(e('code', { key, style: { fontSize: '11.5px' } }, match[2]))
        } else {
          const label = match[3]
          const url = match[4]
          const target = onRule === undefined ? undefined : ruleTargetOf(url)
          parts.push(target === undefined
            ? label
            : e('button', {
              key,
              type: 'button',
              className: 'mtgj-link',
              title: `打开规则 ${target.id}`,
              onClick: () => onRule(target),
            }, label))
        }
        last = match.index + match[0].length
        index += 1
      }
      if (last < text.length) parts.push(text.slice(last))
      return parts
    }

    function renderMarkdown(text, onRule) {
      const lines = text.split('\n')
      const blocks = []
      let list = []
      let table = []

      const flushList = () => {
        if (list.length === 0) return
        blocks.push(e('ul', { key: `l${blocks.length}` }, list.map((item, index) => e('li', { key: index }, inline(item, `li${index}`, onRule)))))
        list = []
      }
      const flushTable = () => {
        if (table.length === 0) return
        const cells = []
        table.forEach((row, rowIndex) => {
          row.forEach((cell, cellIndex) => {
            cells.push(e('div', { className: 'mtgj-cell', key: `c${rowIndex}-${cellIndex}` }, inline(cell, `c${rowIndex}-${cellIndex}`, onRule)))
          })
        })
        blocks.push(e('div', { className: 'mtgj-table', key: `t${blocks.length}` }, cells))
        table = []
      }

      for (let index = 0; index < lines.length; index++) {
        const line = lines[index] ?? ''
        const heading = /^(#{1,4})\s+(.*)$/.exec(line)
        if (heading !== null) {
          flushList(); flushTable()
          blocks.push(e(`h${Math.min(4, heading[1].length)}`, { key: `h${index}` }, inline(heading[2], `h${index}`, onRule)))
          continue
        }
        const piped = /^\s*\|(.+)\|\s*$/.exec(line)
        if (piped !== null) {
          const cells = piped[1].split('|').map(cell => cell.trim()).filter(cell => !/^:?-{2,}:?$/.test(cell))
          if (cells.length > 0) { flushList(); table.push(cells); continue }
        }
        const bullet = /^\s*[-•*]\s+(.*)$/.exec(line)
        if (bullet !== null) {
          flushTable()
          list.push(bullet[1])
          continue
        }
        if (/^\s*-{3,}\s*$/.test(line)) {
          flushList(); flushTable()
          blocks.push(e('hr', { key: `hr${index}` }))
          continue
        }
        if (line.trim() === '') { flushList(); flushTable(); continue }
        flushList(); flushTable()
        blocks.push(e('p', { key: `p${index}` }, inline(line, `p${index}`, onRule)))
      }
      flushList(); flushTable()
      return blocks
    }

    // ── shared bits ─────────────────────────────────────────────────
    function Loading({ t }) {
      return e('div', { className: 'mtgj-empty' }, e('span', { className: 'mtgj-spin' }), t('state.loading'))
    }

    function ErrorLine({ t, error }) {
      return e('div', { className: 'mtgj-error' }, `${t('state.failed')}：${String(error?.message ?? error)}`)
    }

    function Back({ t, onClick, label }) {
      return e('button', { type: 'button', className: 'mtgj-back', onClick }, icon('ArrowLeft',15),label ?? t('action.back'))
    }

    // ── card tab ────────────────────────────────────────────────────
    function CardPanel({ t, setQuery, submitted }) {
      const path = submitted === '' ? undefined : `/card?name=${encodeURIComponent(submitted)}`
      const { data, error } = useApi(path)

      if (submitted === '') {
        return e('div', { className: 'mtgj-empty' }, t('state.hint'))
      }
      if (error !== undefined) return e(ErrorLine, { t, error })
      if (data === undefined) return e(Loading, { t })

      if (!data.found || data.card === null) {
        const list = e('div', { className: 'mtgj-empty' }, t('state.noresult'), data.note ? ` ${data.note}` : '')
        if (data.candidates.length === 0) return list
        return e('div', {}, list, e('div', { className: 'mtgj-group' }, t('card.candidates')),
          data.candidates.map((candidate, index) => e('button', {
            type: 'button', className: 'mtgj-row', key: index,
            onClick: () => setQuery(candidate.chineseName || candidate.name),
          }, e('span', { className: 'mtgj-row-title' }, `${candidate.chineseName || candidate.name}`),
             e('span', { className: 'mtgj-row-sub' }, candidate.name))))
      }

      const card = data.card
      const title = card.chineseName && card.chineseName !== card.name
        ? `${card.chineseName}`
        : card.name
      const subtitle = card.chineseName && card.chineseName !== card.name ? card.name : ''
      const stats = [
        card.manaCost ? `费用 ${card.manaCost}` : '',
        card.power !== null && card.toughness !== null ? `${card.power}/${card.toughness}` : '',
        card.loyalty !== null ? `忠诚 ${card.loyalty}` : '',
      ].filter(Boolean).join(' · ')

      return e('div', { className: 'mtgj-card' },
        card.image ? e('img', { className: 'mtgj-art', src: card.image, alt: title, loading: 'lazy',onError:event=>{event.target.hidden=true;event.target.style.display='none'} }) : null,
        e('div', {},
          e('div', { className: 'mtgj-name' }, title),
          subtitle ? e('div', { className: 'mtgj-sub' }, subtitle) : null,
          e('div', { className: 'mtgj-sub' }, [card.typeLine, stats].filter(Boolean).join(' · '))),
        card.oracleText
          ? e('div', {}, e('div', { className: 'mtgj-label' }, t('card.oracle')), e('div', { className: 'mtgj-text' }, card.oracleText))
          : null,
        card.legalFormats.length > 0
          ? e('div', {}, e('div', { className: 'mtgj-label' }, t('card.formats')),
            e('div', { className: 'mtgj-chips' }, card.legalFormats.map((format, index) => e('span', { className: 'mtgj-chip', key: index }, format))))
          : null,
        card.bannedFormats.length > 0
          ? e('div', {}, e('div', { className: 'mtgj-label' }, t('card.banned')),
            e('div', { className: 'mtgj-chips' }, card.bannedFormats.map((format, index) => e('span', { className: 'mtgj-chip', key: index }, format))))
          : null,
        e('div', {},
          e('div', { className: 'mtgj-label' }, t('card.rulings')),
          data.fetchedAt && e('div',{className:'mtgj-date'},'抓取于 '+data.fetchedAt),
          data.note && e('div',{className:'mtgj-sub'},data.note),
          data.rulings.length === 0
            ? !data.note && e('div', { className: 'mtgj-empty' }, t('card.noRulings'))
            : data.rulings.map((ruling, index) => e('div', { className: 'mtgj-ruling', key: index },
              e('div', { className: 'mtgj-date' }, ruling.publishedAt || '—'),
              e('div', { className: 'mtgj-text' }, ruling.comment)))),
        e('div', { className: 'mtgj-sub', style: { marginTop: '10px' } }, t('card.source')),
      )
    }

    // ── document tabs ───────────────────────────────────────────────
    /**
     * One rule inside a CR section. The section's other rules stay visible above
     * and below, so a jump lands in the original context rather than on an
     * isolated paragraph.
     */
    function RuleBlock({ block, jump, innerRef }) {
      const className = 'mtgj-rule' + (block.heading ? ' mtgj-rule-head' : '') + (block.target ? ' mtgj-target' : '')
      return e('div', { className, 'data-rule': block.number, 'aria-current': block.target ? 'true' : undefined, ref: innerRef },
        e('span', { className: 'mtgj-rule-id' }, block.number),
        e('div', { className: 'mtgj-rule-body' }, renderMarkdown(block.text, jump)))
    }

    function SectionView({ t, file, id, title, onBack, onJump }) {
      const path = file === '' ? undefined : `/section?file=${encodeURIComponent(file)}&id=${encodeURIComponent(id)}`
      const { data, error } = useApi(path)
      const jump = useCallback((target) => {
        if (onJump !== undefined) onJump(target.file ?? file, target.id)
      }, [onJump, file])
      const context = data?.context
      const targetRef = useRef(null)
      const blocks = useMemo(
        () => (data === undefined || context?.blocks?.length > 0 ? [] : renderMarkdown(data.text ?? '', onJump === undefined ? undefined : jump)),
        [data, jump, onJump, context],
      )
      useEffect(() => {
        if (!context?.blocks?.some(block => block.target)) return undefined
        const node = targetRef.current
        if (node === null) return undefined
        // After the panel restores its own scroll position for the new page.
        const frame = requestAnimationFrame(() => node.scrollIntoView({ block: 'center' }))
        return () => cancelAnimationFrame(frame)
      }, [data, context])
      return e('div', {},

        data === undefined && error === undefined ? e(Loading, { t }) : null,
        error !== undefined ? e(ErrorLine, { t, error }) : null,
        data !== undefined
          ? e('div', {},
            e('div', { className: 'mtgj-group' }, data.title ?? title ?? id),versionLine(data),data.edition && e("div",{className:"mtgj-version"},id+" · "+data.edition),
            data.commentary || file.startsWith("references/") ? e("div",{className:"mtgj-warning"},"辅助资料 · 旧编号须回查当前 CR") : null,
            context?.blocks?.length > 0
              ? e('div', {},
                e('div', { className: 'mtgj-context' }, icon('Layers', 14),
                  `第 ${context.id} 节 · 共 ${context.blocks.length} 条${context.truncated ? '（已截断）' : ''}`,
                  e('button', { type: 'button', className: 'mtgj-relocate', onClick: () => targetRef.current?.scrollIntoView({ block: 'center' }) }, '回到当前条文')),
                e('div', { className: 'mtgj-rules' },
                  context.blocks.map(block => e(RuleBlock, {
                    key: block.number, block, jump, innerRef: block.target ? targetRef : undefined,
                  }))))
              : e('div', { className: 'mtgj-doc' }, blocks),
            data.truncated ? e('div', { className: 'mtgj-empty' }, `… ${data.chars} 字，已截断`) : null)
          : null)
    }


    function item(title, sub, open, key=title) {
      return e('button',{type:'button',className:'mtgj-item',key,onClick:open},
        e('span',null,e('b',null,title),sub && e('small',{className:'mtgj-snippet'},sub)),icon('ChevronRight',15))
    }

    function versionLine(v) {
      if (!v?.version) return null
      return e('div',{className:'mtgj-version'},'CR · ',v.version,' · ',
        ({checked:'官网版本已核对',offline:'离线快照',unverified:'未能核对官网版本'})[v.status])
    }

    // A card as it appears on the ruling page: enough face information to judge
    // the interaction without leaving the verdict. The whole block links to the
    // full card tab for art, formats and the complete ruling list.
    function BriefCard({ c, t, go }) {
      const named = c.chineseName && c.chineseName !== c.name
      const alias = c.matchedBy === 'alias' && c.input && c.input !== c.name ? c.input : ''
      const meta = [c.typeLine, c.manaCost ? '费用 ' + c.manaCost : ''].filter(Boolean).join(' · ')
      const total = Number.isFinite(c.rulingsTotal) ? c.rulingsTotal : 0
      const stale = c.rulingStatus === 'stale'
      const open = () => go({ tab: 'card', q: c.name })
      return e('div', { className: 'mtgj-bcard' },
        e('button', { type: 'button', className: 'mtgj-bhead', onClick: open, title: t('brief.openCard') },
          c.image
            ? e('img', { className: 'mtgj-bthumb', src: c.image, alt: named ? c.chineseName : c.name, loading: 'lazy',
              onError: event => { event.target.hidden = true; event.target.style.display = 'none' } })
            : e('span', { className: 'mtgj-bthumb mtgj-bthumb-empty' }, icon('Library', 20)),
          e('span', { className: 'mtgj-binfo' },
            e('span', { className: 'mtgj-bname' }, named ? c.chineseName : c.name),
            named ? e('span', { className: 'mtgj-bsub' }, c.name) : null,
            alias ? e('span', { className: 'mtgj-balias' }, `识别自「${alias}」`) : null,
            meta ? e('span', { className: 'mtgj-bmeta' }, meta) : null,
            e('span', { className: 'mtgj-bmeta' },
              total > 0
                ? `${total} 条官方释疑${stale ? ' · 缓存较旧' : ''}`
                : '本地暂无释疑记录，点开可联网查询'))),
        c.oracleText ? e('div', { className: 'mtgj-boracle' }, c.oracleText) : null,
        e('button', { type: 'button', className: 'mtgj-blink', onClick: open },
          total > 0 ? t('brief.moreRulings') : t('brief.openCard'), icon('ChevronRight', 14)))
    }

    function BriefPanel({brief:b,go,t,example,follow}) {
      const [copy,setCopy] = useState('')
      if (!b) return e('div',null,
        e('div',{className:'mtgj-intro'},
          e('div',{className:'mtgj-title'},icon('CircleHelp'),t('brief.start')),
          e('div',null,t(follow?'brief.empty':'brief.paused'))),
        e('div',{className:'mtgj-title'},icon('Layers'),t('brief.examples')),
        item('红月在场，克撒传会牺牲吗？','地类别与传纪的状态动作',()=>go({example:0})),
        item('红月与约墓，谁先进场有影响吗？','第 4 层与从属关系',()=>go({example:1})),
        e('div',{className:'mtgj-title'},icon('BookOpen'),t('brief.shortcuts')),
        item('CR 117.5','优先权与状态动作',()=>go({tab:'cr',file:'cr/1.md',id:'117.5'})),
        item('MTR 4.1','牌手之间的沟通',()=>go({tab:'mtr',file:'mtr/chapter_4.md',id:'MTR 4.1'})),
        item('IPG 2.1','遗漏触发',()=>go({tab:'ipg',file:'ipg/chapter_2.md',id:'IPG 2.1'})))
      const refs = [...b.rules.map(r=>({...r,id:'CR '+r.number,doc:'cr'})),...b.docs]
      function link(text) {
        return text.split(/((?:\bCR\s*)?\b\d{3}\.\d+[a-z]*\b|\b(?:IPG|MTR)\s*\d+\.\d+\b)/gi).map((part,i)=>{
          const id=part.toLowerCase().replace(/\s/g,'').replace(/^cr/,'')
          const r=refs.find(r=>(r.number ?? r.id).toLowerCase().replace(/\s/g,'')===id)
          return r ? e('button',{key:i,className:'mtgj-ref',onClick:()=>go({tab:r.doc,file:r.file,id:r.number??r.id})},part) : part
        })
      }
      async function copyRuling() {
        try {
          await navigator.clipboard.writeText([b.question,b.conclusion,...b.assumptions,...b.steps,'CR '+b.version].join('\n'))
          setCopy('已复制')
        } catch { setCopy('复制失败') }
      }
      return e('div',null,
        e('div',{className:'mtgj-question'},icon('CircleHelp',16),b.question || t('brief.tab')),
        b.unresolved.length>0 && e('div',{className:'mtgj-warning'},icon('CircleAlert'),'待确认 · ',b.unresolved.join('、')),
        b.candidates?.map(c=>item(c.chineseName||c.name,c.name,()=>go({tab:'card',q:c.name}),c.name)),
        b.conclusion && e('section',{className:'mtgj-decision'},
          e('div',{className:'mtgj-flex'},example?'示例裁决':b.state==='case'?'裁决结论':'AI 裁决建议',
            e('button',{className:'mtgj-icon',title:'复制裁决与依据','aria-label':'复制裁决与依据',onClick:copyRuling},icon(copy==='已复制'?'Check':'Copy',15)),copy),
          e('div',{className:'mtgj-conclusion'},link(b.conclusion)),
          b.assumptions.map((s,i)=>e('div',{className:'mtgj-sub',key:i},s))),
        !b.conclusion && e('div',{className:'mtgj-sub'},...(b.guidance??[]).map((g,i)=>e('p',{key:i},g)),...b.assumptions),
        b.cards.length>0 && e('div',null,e('div',{className:'mtgj-title'},icon('Library'),'涉及牌张'),
          b.cards.map(c=>e(BriefCard,{key:c.name,c,t,go})),
          e('div',{className:'mtgj-sub'},'点牌张查看完整牌面、赛制与全部释疑')),
        b.steps.length>0 && e('div',null,
          e('div',{className:'mtgj-title'},icon('Layers'),t('brief.steps')),
          e('ol',{className:'mtgj-steps'},b.steps.map((step,i)=>e('li',{key:i},link(step))))),
        refs.length>0 && e('details',{open:!b.conclusion},e('summary',null,b.conclusion?'引用原文':'待核对条文',' · ',refs.length),
          refs.map(r=>item(r.id,r.chinese||r.english||r.title,()=>go({tab:r.doc,file:r.file,id:r.number??r.id})))),
        versionLine(b))
    }

    let following = true
    try {following = window.localStorage.getItem('mtgJudge.follow') !== 'off'} catch {}

    function Panel({t}) {
      const [page,setPage]=useState({tab:'brief'})
      const [history,setHistory]=useState([])
      const [query,setQuery]=useState('')
      const [brief,setBrief]=useState(null)
      const [follow,setFollow]=useState(following)
      const [error,setError]=useState(false)
      const [fresh,setFresh]=useState(false)
      const body=useRef(null)
      const tab=page.tab
      const isDoc=tab!=='brief'&&tab!=='card'
      const inventory=useApi(isDoc?'/inventory':undefined)
      const example=useApi(page.example!=null?'/example?id='+page.example:undefined)
      const search=useApi(isDoc&&page.q?'/search?scope='+tab+'&q='+encodeURIComponent(page.q):undefined)
      const group=inventory.data?.groups.find(g=>g.key===tab)
      const file=group?.files.find(f=>f.file===page.file)
      const previous=history.at(-1)
      const selected=useRef(false)
      selected.current=tab!=='brief'||page.example!=null
      const exampleOpen=useRef(false)
      exampleOpen.current=tab==='brief'&&page.example!=null

      useEffect(()=>{
        let live=true,timer,latest
        async function poll(){
          try {
            const meta=await fetchJson('/revision')
            const id=meta.at+'-'+meta.revision
            const data=latest===id?null:await fetchJson('/brief')
            if(!live) return
            setError(false)
            if(latest!==id) {
              setBrief(data.brief)
              if(data.brief && exampleOpen.current) {
                // An example is a ruling, not reference material: a new ruling
                // replaces it so a fresh question actually lands on this tab.
                setPage({tab:'brief'})
                setHistory([])
                setFresh(false)
              } else if(selected.current && data.brief) setFresh(true)
              latest=id
            }
          } catch { if(live) setError(true) }
          if(live&&follow) timer=setTimeout(poll,2000)
        }
        if(follow || !brief) void poll()
        return ()=>{live=false;clearTimeout(timer)}
      },[follow])

      function go(target,reset=false){
        const previous={...page,query,scroll:body.current?.scrollTop}
        setHistory(reset?[]:[...history.slice(-15),previous])
        setPage({tab,...target})
        setQuery(target.q??'')
        if(target.tab==='brief') setFresh(false)
      }
      /**
       * Switching tabs keeps the previous page on the back stack, so a reader
       * who jumps to the ruling tab can return to the card or rule they were
       * reading. Re-clicking the active tab still resets it to its root.
       */
      function switchTab(key){
        if(key===tab) go({tab:key},true)
        else go({tab:key})
      }
      function back(){
        const last=history[history.length-1]
        setHistory(history.slice(0,-1))
        setPage(last)
        setQuery(last.query??'')
        if(last.tab==='brief') setFresh(false)
      }
      useEffect(()=>{ if(body.current) body.current.scrollTop=page.scroll??0 },[page,search.data,inventory.data,example.data,tab==='brief'?brief:null])
      const submit=event=>{
        event.preventDefault()
        if(query.trim()) go({q:query.trim()})
      }
      function content(){
        if(tab==='brief'){
          if(example.error) return e(ErrorLine,{t,error:example.error})
          if(page.example!=null && !example.data) return e(Loading,{t})
          const active=example.data??brief
          return e(BriefPanel,{key:active?.at??page.example,t,brief:active,go,example:page.example!=null,follow})
        }
        if(tab==='card') return e(CardPanel,{t,submitted:page.q??'',setQuery:q=>go({q})})
        if(page.id) return e(SectionView,{t,file:page.file,id:page.id,onJump:(file,id)=>go({tab:'cr',file,id})})
        if(search.error||inventory.error) return e(ErrorLine,{t,error:search.error??inventory.error})
        if(page.q) {
          if(!search.data) return e(Loading,{t})
          if(!search.data.items.length) return e('div',{className:'mtgj-empty'},t('state.noresult'))
          return search.data.items.map((r,i)=>item(r.title,r.snippet,()=>go({file:r.file,id:r.id}),i))
        }
        if(!group) return e(Loading,{t})
        if(file) return file.sections.map((s,i)=>item(s.title,'',()=>go({file:file.file,id:s.id}),i))
        return e('div',null,tab==='cr'?versionLine(inventory.data.meta):e('div',{className:'mtgj-version'},group.title),
          group.files.map(f=>item(f.title,t('doc.sections').replace('{count}',f.sections.length),()=>go({file:f.file}))))
      }
      return e('div',{className:'mtgj-root'},e(Styles),
        e('div',{className:'mtgj-head'},icon('Scale',19),'万智牌裁判',
          e('button',{className:'mtgj-follow',role:'switch','aria-checked':follow,title:t('follow.hint'),onClick:()=>{
            following = !follow
            setFollow(following)
            try {window.localStorage.setItem('mtgJudge.follow',follow?'off':'on')} catch {}
          }},t('follow.on'),e('i'))),
        e('nav',{className:'mtgj-tabs'},TABS.map(r=>e('button',{className:'mtgj-tab',key:r.key,
          'aria-current':tab===r.key?'page':undefined,onClick:()=>switchTab(r.key)},t(r.label),r.key==='brief'&&fresh?' •':''))),
        tab!=='brief' && e('form',{className:'mtgj-search',onSubmit:submit},icon('Search',15),
          e('input',{value:query,placeholder:t(tab==='card'?'card.placeholder':'doc.placeholder'),'aria-label':t(tab==='card'?'card.placeholder':'doc.placeholder'),onChange:event=>setQuery(event.target.value)}),
          query && e('button',{type:'button',title:'清空','aria-label':'清空',onClick:()=>go({tab},true)},icon('X',15)),
          e('button',{className:'mtgj-button'},t('action.search'))),
        e('div',{style:{paddingInline:'16px'}},
          error && e('div',{className:'mtgj-error',role:'status'},'对话同步暂时中断'),
          fresh && e('button',{type:'button',className:'mtgj-fresh',onClick:()=>go({tab:'brief'},true)},t('brief.fresh'),icon('ChevronRight',14)),
          history.length>0 && e(Back,{t,onClick:back,label:previous.tab==='brief'
            ? t(previous.example==null && !brief?'brief.backExamples':'action.backRuling')
            : previous.tab==='card'?t('action.backCard'):t('action.back')})),
        e('div',{className:'mtgj-body',ref:body},
          content()))
    }

    function Styles() {
      return e('style', null, CSS)
    }

    /**
     * Catch a render failure inside the panel so the tab body shows what broke
     * instead of blanking the whole slot.
     */
    class Guard extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      render() {
        const error = this.state.error
        if (error !== null && error !== undefined) {
          return e('div', { className: 'mtgj-error' }, `万智牌裁判手册面板渲染出错：${String(error.message ?? error)}`)
        }
        return this.props.children
      }
    }

    // ── launchers ───────────────────────────────────────────────────
    /** Scales glyph shared by both launchers. */
    function Glyph({ size }) {
      const px = size ?? 16
      return e('svg', {
        width: px, height: px, viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false',
        style: { display: 'block', flex: '0 0 auto' },
      }, e('path', {
        d: 'M8 2.2v11.1M4.8 4.4h6.4M3.2 4.6 1.7 8.9a3.1 3.1 0 0 0 5 0L5.2 4.6M12.8 4.6 11.3 8.9a3.1 3.1 0 0 0 5 0l-1.5-4.3M5.6 13.6h4.8',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.2',
        'stroke-linecap': 'round',
      }))
    }

    /** Composer-row control: icon only, styled inline so it never depends on a stylesheet. */
    function ComposerButton({ label, open }) {
      useEffect(()=>{
        let prior, timer, live=true
        async function observe(){
          try {
            if (following) {
              const {revision,at}=await fetchJson('/revision')
              const changed=prior!==undefined && prior!==at
              prior=at
              if(live && changed && revision && following) await open()
            } else prior=undefined
          } catch { /* retry after host reconnects */ }
          if(live) timer=setTimeout(observe,2000)
        }
        void observe()
        return ()=>{live=false;clearTimeout(timer)}
      },[])
      const [hover, setHover] = useState(false)
      return e('button', {
        type: 'button',
        title: label,
        'aria-label': label,
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        onClick: () => { void open() },
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: '28px', height: '28px', padding: 0, margin: '0 2px',
          border: 0, borderRadius: '7px', cursor: 'pointer',
          background: hover ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
          color: hover ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
        },
      }, e(Glyph, { size: 16 }))
    }

    /** Left-sidebar foot row, beside Settings: the discoverable way in. */
    function FooterAction({ label, open, wide }) {
      const [hover, setHover] = useState(false)
      return e('button', {
        type: 'button',
        title: label,
        'aria-label': label,
        onClick: () => { void open() },
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        style: {
          display: 'flex', alignItems: 'center', gap: '8px',
          width: wide === false ? '32px' : '100%',
          height: '32px', padding: wide === false ? 0 : '0 8px',
          justifyContent: wide === false ? 'center' : 'flex-start',
          border: 0, borderRadius: '8px', cursor: 'pointer', font: 'inherit', fontSize: '13px',
          background: hover ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
          color: hover ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
        },
      }, e(Glyph, { size: 16 }), wide === false ? null : e('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label))
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, COPY), 'mtg-judge: copy')

        // One tab type: a page, opened by kind, with a guide entry so it is reachable
        // from the right column's own add control.
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          priority: 'extension',
          keepMounted: true,
          title: () => t('tab.title'),
          guide: [{
            id: 'mtg-judge-panel',
            order: 20,
            title: () => t('tab.guide'),
            description: () => t('tab.guide.description'),
          }],
        }), 'mtg-judge: tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
        }, props => e(Guard, null, e(Panel, { t: props?.t ?? t })))), 'mtg-judge: tab body')

        ctx.effect(() => ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'mtg-judge-open',
          order: 10,
          locale: NS,
        }, () => e(ComposerButton, {
          label: t('tab.title'),
          open: () => ctx.sidebarRight.openTab(TAB_KIND),
        }))), 'mtg-judge: launcher')

        // A second, always-visible way in: the left sidebar foot, above Settings.
        ctx.effect(() => ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'mtg-judge-open',
          order: 10,
          locale: NS,
        }, props => e(FooterAction, {
          label: t('tab.title'),
          open: () => ctx.sidebarRight.openTab(TAB_KIND),
          wide: props?.wide !== false,
        }))), 'mtg-judge: footer launcher')
      },
    }
  },
})
