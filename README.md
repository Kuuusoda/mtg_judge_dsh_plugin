# 万智牌裁判手册 · DeepSeek Harness 插件

把《万智牌完整规则》、比赛规则（MTR）、违规处理方针（IPG）、裁判专题和单卡数据，装进 6 个 agent 工具和一个右侧栏面板。规则与牌张可离线检索，联网时自动核对 CR 版本、补齐新牌并抓取 Scryfall 官方释疑。

仓库里同时放着两样东西：

- **`plugin/mtg-judge/`** — DeepSeek Harness 插件（bundle），注册 6 个工具并渲染右侧面板。
- **`materials/`** — 插件查询的裁判材料：中英对照规则、MTR、IPG、6 篇专题、192 篇概念页，以及牌张与裁定的本地数据。

> 本项目不包含任何密钥、令牌或账号信息，见 [SECURITY.md](SECURITY.md)。

## 功能

- **规则**：按编号取中英文原文，或按关键词检索条文并附带概念页。
- **牌张**：Oracle 牌面、类别、费用、P/T、关键字、赛制合法性、Scryfall 编号与卡图；支持中英牌名和拼写纠错。
- **判罚**：MTR / IPG / 专题指南按章节取整节原文，或按关键词检索。
- **裁决**：`mtg_brief` 拆解原问、核对引用、给出带条号的逐步依据，并在右侧面板展示证据链。
- **离线**：规则、MTR、IPG、概念页和牌张索引都在本地；只有新牌兜底、卡图和单卡释疑需要网络。

## 快速开始

要求 Node.js 20+ 和 DeepSeek Harness。

```bash
git clone https://github.com/Kuuusoda/mtg_judge_dsh_plugin.git
cd mtg_judge_dsh_plugin
npm run data
```

`npm run data` 会做三件事：下载官方英文完整规则快照、下载 Scryfall 的 Oracle 批量数据、生成插件运行时读取的索引。需要联网，约 30 MB。

然后打开 DSH 的 **Plugins → Add plugin**，选择本仓库 `plugin/mtg-judge` 目录的**绝对路径**。安装完成后重新加载，即可在主对话里直接提问，例如「红月跟克萨传怎么互动？」。

> `materials/index/`、牌张快照 `source/card_name_index.json` 和官方 PDF 没有入库：索引可以随时重建，牌张快照体积大，PDF 另有授权条款。重新克隆后跑一次 `npm run data` 即可。

## 六个工具

| 工具 | 作用 | 例子 |
| --- | --- | --- |
| `mtg_rule` | 查完整规则：编号取条文中英文原文，关键词检索条文与概念页 | `query: "613.6"`、`query: "从属关系"`、`query: "702.19"` |
| `mtg_card` | 查单卡 Oracle 牌面：类别、费用、规则文本、P/T、关键字、赛制合法性、Scryfall 编号与卡图 | `name: "闪电击"`、`name: "Lightning Bolt"`（支持纠错） |
| `mtg_name` | 中英牌名互译（3.5 万张官方名册，含双面牌各面） | `name: "变境"` → Scapeshift |
| `mtg_rulings` | 通过 Scryfall 查询 WotC 释疑，按抓取时间缓存一天，可强制刷新 | `name: "约墓", refresh: true` |
| `mtg_judge_doc` | 查 MTR / IPG / 专题指南：章节编号取整节，关键词检索；无参数返回目录 | `query: "IPG 2.1"`、`query: "贿赂"` |
| `mtg_brief` | 拆解原问、核对引用、发布裁决 | `question: "血月与约墓的互动"` |

## 右侧裁判面板

插件带一个 Web 面板（右侧栏），把同一批材料变成随手可查的界面：

- **单卡**：牌名 → 卡图 + 牌面文本 + 官方释疑
- **裁决**：当前裁决、待确认信息和引用原文；涉及牌张直接带卡图、类别费用、牌面文本和释疑入口
- **规则 / 比赛 / 违规 / 专题**：按章节浏览，或按规则号、关键词检索；跳转 CR 时自动定位并高亮所点条文
- **跟随对话**：新裁决会替换正在看的示例，直接显示在裁决页；正在读牌张或条文时保留原页，并在顶部提示「有新裁决 · 查看」
- **返回**：从裁决页点进牌张或条文后，顶部出现「返回裁决」；切到别的页签再切回来，也能用「返回」回到刚才那一页

打开方式：左侧栏底部「设置」上方的 **万智牌裁判手册** 行、输入框右侧的天平图标，或右侧栏 `+` → 指南。

面板数据来自 Host 的 `/mtg-judge/api` 路由（与 agent 工具共用同一套服务），卡图由本机代理转发。

模块职责、证据优先级和回归样例见 [`plugin/mtg-judge/docs/knowledge.md`](plugin/mtg-judge/docs/knowledge.md)。

## 目录

```text
mtg_judge_dsh_plugin/
├── scripts/fetch-data.mjs      下载规则与牌张快照并重建索引
├── materials/                  裁判材料（详见 materials/README.md）
│   ├── cr/                     完整规则 1–9 章 + 词汇表（中英对照）
│   ├── mtr/                    比赛规则第 1–10 章 + 附录 A–F
│   ├── ipg/                    违规处理方针第 1–4 章
│   ├── references/             层系统、复制、替代、防止、触发、堆叠专题
│   ├── concepts/               192 个概念页（含条文与案例）
│   ├── pdf/                    官方英文 MTR / IPG（未入库，可从 WotC 下载）
│   ├── index/                  插件运行时读取的紧凑索引（生成物，未入库）
│   └── source/                 英文 CR 基准、中英名册与别名
├── plugin/mtg-judge/           插件包
│   ├── index.js                注册 6 个工具
│   ├── client.js               右侧栏面板（React，纯 JS，无构建步骤）
│   ├── lib/                    data / rules / cards / docs / rulings / http / activity / tools
│   ├── scripts/build-index.mjs 索引构建脚本
│   ├── locale/{en,zh}.json     插件标题与说明
│   ├── docs/DETAIL.md          插件详情页（英文）
│   ├── docs/DETAIL.zh.md       插件详情页（中文）
│   └── icon.svg                插件图标
└── tests/
    ├── smoke.mjs               Host 工具端到端自测（含输出 schema 校验）
    ├── api.mjs                 面板 API 全路由自测
    ├── client-smoke.mjs        浏览器半注册与渲染自测
    ├── decisions.mjs           版本、引用和裁决回归
    └── validate.mjs            Harness 输出 schema 子集校验器
```

## 数据与索引

```bash
npm run data                       # CR + 牌张快照 + 索引
npm run data -- --skip-cards       # 只更新英文 CR
npm run data -- --skip-cr          # 只更新牌张与索引
npm run data -- --no-build         # 只下载，不构建索引
npm run build                      # 只重建索引
```

`materials/` 里的 markdown（规则、MTR、IPG、专题、概念页）是纯文本，直接替换即可生效，不需要预处理。章节编号会自动重新解析。

插件自动更新和 `npm run data` 都将下载的 CR 存入 `materials/source/current-cr.txt.cache`。Git 只跟踪英文基准文件 `current-cr.txt`。单卡释疑在首次联网查询后缓存在本机，离线使用前请先查询所需牌张。

**中英名册已随仓库提供**（`source/mtgch_name_index.json`，精简格式，含 3.55 万英文名与 3.53 万中文名）。它来自 mtgch，没有公开的批量接口，因此 `npm run data` 不会覆盖它。若你删掉这个文件，`npm run data` 仍能构建英文索引，只是 `mtg_name` 会退化为英文查询。

## 自测

```bash
npm test
```

会通过插件真正的 `apply()` 入口注册工具，逐项调用并校验返回值是否符合各自声明的输出 schema（Harness 会拒绝不符合的结果，所以测试里先挡一遍）。需要先执行 `npm run data`。

## 配置

插件行在 `plugin/mtg-judge/cordis.patch.yml`，可以这样改：

```yaml
- id: mtg-judge
  config:
    materialsDir: /path/to/materials   # 默认 <插件目录>/../../materials
    offline: false                      # true 时完全不访问网络
```

材料换位置时改 `materialsDir` 即可，不必改代码。

## 已知限制

- 牌库是快照：新系列卡牌在本地缺失时由 Scryfall 兜底（`offline: true` 时不兜底）。
- 双面牌/连体牌的逐面规则文本不在紧凑索引里，联网时自动从 Scryfall 补齐，离线时只给出牌面名称提示。
- 章节正文超过约 7000 字会截断，结果里会注明原始字数。
- 名册里少数 Alchemy 重印牌（如 Ancestral Recall）指向的 Scryfall 编号可能是重平衡版本；`mtg_rulings` 已做牌名一致性校验，不会把别的牌的裁定当成这张牌。

## 版权与来源

本项目代码以 MIT 发布，但**它检索的材料不属于 MIT 授权范围**：

- 《万智牌完整规则》《万智牌比赛规则》《违规处理方针》版权归 Wizards of the Coast 所有；仓库内的中英对照正文与官方 PDF 仅供本地检索与裁判学习使用。
- 牌张数据来源 [Scryfall](https://scryfall.com)，中文译名与卡图来自 [mtgch](https://mtgch.com)，使用时请遵守各自条款。
- `concepts/` 与 `references/` 为依 CR 整理的中文笔记，引用时请注明规则编号，不要用笔记替代官方文本。

万智牌、Magic: The Gathering 及相关标志是 Wizards of the Coast LLC 的商标。本项目与 Wizards of the Coast 无关，也未获其背书。

## 许可证

[MIT](LICENSE)
