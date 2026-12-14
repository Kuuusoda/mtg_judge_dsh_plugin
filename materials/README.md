# 裁判材料库

插件 `plugin/mtg-judge` 运行所需的全部材料。全部为纯文本 + JSON，可离线检索，不含可执行文件。

## 内容

| 目录 | 大小 | 内容 | 来源 |
| --- | --- | --- | --- |
| `cr/` | 4.8M | 《万智牌完整规则》中英对照第 1–9 章、索引、词汇表（`glossarycn.md`）；另含官方英文 PDF（未入库） | WotC 官方规则文件，中文翻译版 |
| `mtr/` | 380K | 《万智牌比赛规则》第 1–10 章、前言、附录 A–F（2026-02-27 版），另存英文全本 | WotC 官方 MTR |
| `ipg/` | 180K | 《违规处理方针》第 1–4 章、前言（2024-09-23 版），另存英文全本 | WotC 官方 IPG |
| `references/` | 32K | 6 篇裁判专题：层系统、复制效应、替代式效应、防止式效应、触发式异能、堆叠与优先权 | 依 CR 整理的中文专题笔记 |
| `concepts/` | 940K | 192 个概念页，每页含规则条文摘录与判例 | 依 CR 整理的概念笔记 |
| `pdf/` | 1.0M | 官方英文 MTR 与 IPG PDF | WotC 官方文件；**未入库**，按需下载 |
| `index/` | 26M | 插件运行时读取的紧凑索引（`cards.json`、`names.json`） | **生成物**，由 `build-index.mjs` 构建；未入库 |
| `source/` | 74M | 重建索引的源数据 + Scryfall 单卡裁定缓存 | 见下；大文件未入库 |

入库的 `source/` 文件有 `current-cr.txt`、`card_aliases.json` 和 `mtgch_name_index.json`。`npm run data` 会下载牌张快照和英文规则缓存。

`source/` 明细：

- `card_name_index.json`（37M）— 规范化英文牌名 → Oracle 牌张记录（3.67 万张，Scryfall oracle 快照的本地索引）。
- `mtgch_name_index.json`（3.8M）— 3.55 万条英文名 + 3.53 万条中文名的官方译名名册（`by_en` 精简格式，含 Scryfall 编号与双面牌面名）。入库。
- `cr_rule_index.json`（288K）— 规则编号 → 文件行号（插件改为直接读 md 锚点，该文件仅作留存）。
- `current-cr.txt` 为随仓库发布的英文基准版本。插件和下载脚本将更新写入 `current-cr.txt.cache`。离线时也会优先读取更新的有效缓存，缓存损坏时回退到基准版本。
- `card_aliases.json` 支持单个英文牌名或多个候选。
- `scryfall_rulings/` 是本机缓存，抓取后一天内有效。测试使用 `tests/fixtures/rulings/` 下的固定样本。

## 材料如何被使用

| 材料 | 使用者 |
| --- | --- |
| `cr/*.md` | `mtg_rule`（按 `<b id="cr613-6">` 锚点定位条文中英文原文） |
| `concepts/*.md` | `mtg_rule`（关键词检索时附带概念页） |
| `mtr/*.md`、`ipg/*.md`、`references/*.md` | `mtg_judge_doc`（按 `## MTR 5.2`、`## 2.1.` 等标题切分章节） |
| `index/cards.json` | `mtg_card`、`mtg_name` |
| `index/names.json` | 中英牌名互译、双面牌面名 → 整张牌的映射 |
| `source/scryfall_rulings/` | `mtg_rulings`（缓存读写） |

## 重建索引

名册或 Oracle 数据更新后：

```bash
node plugin/mtg-judge/scripts/build-index.mjs "$PWD/materials"
```

脚本读 `source/card_name_index.json`（必需）与 `source/mtgch_name_index.json`（可选），输出 `index/cards.json` 与 `index/names.json`（约 1 秒）。缺少中文名册时英文名与牌面照常构建，中文牌名留空。规则、MTR、IPG、专题、概念页都不需要预处理，改完 markdown 立即生效。

## 换新版本规则 / 违规处理方针时

1. 把新的 markdown 覆盖到对应目录（保持 `chapter_N.md`、`appendix_X.md` 命名）。
2. 章节编号会自动重新解析，无需改代码；如果标题格式变化（例如 `## MTR 5.2` 改成别的写法），需要同步调整 `plugin/mtg-judge/lib/docs.js` 里的 `identityOf()`。
3. 规则文件请保留 `<b id="crNNN-N">` 锚点，`mtg_rule` 依赖它定位条文。

## 版权与来源

- 《万智牌完整规则》《万智牌比赛规则》《违规处理方针》版权归 Wizards of the Coast 所有，此处仅为本地检索使用。
- 牌张数据来源 Scryfall（<https://scryfall.com>），中文译名与卡图来自 mtgch（<https://mtgch.com>）。
- 概念页与专题笔记为本地整理内容，引用时请注明规则编号，避免替代官方文本。
