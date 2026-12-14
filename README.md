# 万智牌裁判手册 · DeepSeek Harness 插件

在 DeepSeek Harness（DSH）的**主对话框里提问**，在**右侧「裁决」页**看结论和依据。点牌名查官方释疑，点 CR 条号读中英原文。

[安装插件](#安装插件) · [试着问一题](#试着问一题) · [常见问题](#常见问题) · [数据与索引](#数据与索引)

第一次打开，点「红月在场，克撒传会牺牲吗？」就能看示例裁决。先核对场上条件和识别出的牌名，比如这里的「红月」指「腥红之月」。

<p align="center">
  <a href="plugin/mtg-judge/docs/start.png"><img src="plugin/mtg-judge/docs/start.png" width="300" alt="裁决首页提示在主对话框提问，下方可点开克撒传和约墓两个示例"></a>
  <a href="plugin/mtg-judge/docs/sidebar.png"><img src="plugin/mtg-judge/docs/sidebar.png" width="330" alt="克撒传示例的结论、适用条件，以及由红月识别出的腥红之月牌面和释疑入口"></a>
</p>

## 安装插件

准备好 Git、Node.js 20 或更高版本和 DeepSeek Harness。首次下载规则和牌张数据需要联网。

**1. 下载仓库并生成索引。** 在终端依次运行以下命令，看到「完成。」后再继续。

```bash
git clone https://github.com/Kuuusoda/mtg_judge_dsh_plugin.git
cd mtg_judge_dsh_plugin
npm run data
```

**2. 添加本地插件。** 在同一目录运行下面的命令，复制它输出的绝对路径。在 DSH 的 **Plugins → Add plugin** 中选择这个路径，然后重新加载 DSH。

```bash
node -p "require('node:path').resolve('plugin/mtg-judge')"
```

**3. 验证安装。** 点主对话输入框右侧的**天平图标**，打开「裁决」页，点第一个示例。能看到示例结论和两张牌的牌名，就说明侧栏已能读取牌张数据。请保留仓库里的 `materials/` 目录。

## 试着问一题

在 **DSH 主对话框** 发送下面的问题，保持侧栏右上角的「跟随对话」开启。

> 红月在场，我打出克撒传。它会立刻牺牲吗？请核对最新单卡释疑和现行 CR，把结论和依据显示在右栏。

1. **看结论。** 主对话发布裁决后，右栏会从示例切换到这次的问题。如果出现「待确认前提」，先在主对话里补充缺失的场上信息。
2. **查依据。** 向下滚到「裁决步骤」，点 **CR 704.5s**。在高亮的条文中找到「有至少一个章节异能」这个条件，再点顶部「返回裁决」回到刚才的位置。
3. **核对版本。** 点「克撒传」的牌名或「看全部释疑」，核对释疑日期，再看裁决页底部的 CR 版本。首次使用时若显示「打开单卡页」，点进去即可联网查询。截图记录的是示例当时的版本，临场裁决请以现行官方文本为准。

<p align="center">
  <a href="plugin/mtg-judge/docs/steps.png"><img src="plugin/mtg-judge/docs/steps.png" width="340" alt="裁决步骤逐条列出引用，第三步可以点击 CR 704.5s，底部标明 CR 版本"></a>
  <a href="plugin/mtg-judge/docs/rule.png"><img src="plugin/mtg-judge/docs/rule.png" width="340" alt="CR 页定位并高亮 704.5s 的中英文原文，顶部可返回裁决"></a>
</p>

### 还能怎么用

| 想做什么 | 可以这样试 |
| --- | --- |
| 对比进场顺序 | 在主对话问「红月和约墓都在场，其他地还是沼泽吗？换一下进场顺序呢？」 |
| 处理比赛问题 | 在主对话问「竞争级别比赛中，牌手忘了自己的维持触发，到抓完牌才发现。还需要确认哪些事实？请列出适用的 IPG 条款。」 |
| 直接查牌或条文 | 在「单卡」搜中英文牌名或别名。在「CR」搜 `117.5`，在「MTR」搜 `MTR 4.1`，在「IPG」搜 `IPG 2.1`，也可以从「专题」浏览层系统等指南。 |

## 常见问题

- **找不到天平图标？** 点左侧栏「设置」上方的「万智牌裁判手册」，或从右侧栏 **+ → 指南** 打开。若都没有，检查添加的路径是否以 `plugin/mtg-judge` 结尾，并重新加载 DSH。
- **主对话回答了，右栏没变化？** 先确认「跟随对话」已开启。正在读条文或单卡时，点「有新裁决 · 查看」。只有主对话调用 `mtg_brief` 发布后，右栏才会更新。可以追问「请用 mtg_brief 把这次的裁决和依据显示在右栏。」
- **识别错牌？** 在「单卡」用英文全名确认牌面，再把正确牌名补到主对话中。别名只覆盖已收录的叫法。
- **提示缺少裁判材料？** 检查仓库下的 `materials/index/cards.json` 和 `names.json`。缺少文件时，在仓库根目录重跑 `npm run data` 并重新加载 DSH。若只有英文 CR 下载失败，可用 `npm run data -- --skip-cr` 先生成牌张索引，联网后再更新规则。
- **断网能用吗？** 建好索引后可以直接在侧栏查本地规则、牌面和已缓存的释疑。新牌、卡图和首次查询的释疑需要联网。主对话能否离线回答取决于 DSH 使用的模型。

## 六个工具

| 工具 | 作用 | 例子 |
| --- | --- | --- |
| `mtg_rule` | 查完整规则：编号取条文中英文原文，关键词检索条文与概念页 | `query: "613.6"`、`query: "从属关系"`、`query: "702.19"` |
| `mtg_card` | 查单卡 Oracle 牌面：类别、费用、规则文本、P/T、关键字、赛制合法性、Scryfall 编号与卡图 | `name: "闪电击"`、`name: "Lightning Bolt"`（支持纠错） |
| `mtg_name` | 中英牌名互译（3.5 万张官方名册，含双面牌各面） | `name: "变境"` → Scapeshift |
| `mtg_rulings` | 通过 Scryfall 查询 WotC 释疑，按抓取时间缓存一天，可强制刷新 | `name: "约墓", refresh: true` |
| `mtg_judge_doc` | 查 MTR / IPG / 专题指南：章节编号取整节，关键词检索；无参数返回目录 | `query: "IPG 2.1"`、`query: "贿赂"` |
| `mtg_brief` | 拆解原问、核对引用、发布裁决 | `question: "血月与约墓的互动"` |

面板数据来自 Host 的 `/mtg-judge/api` 路由（与 agent 工具共用同一套服务），卡图由本机代理转发。

模块职责、证据优先级和回归样例见 [`plugin/mtg-judge/docs/knowledge.md`](plugin/mtg-judge/docs/knowledge.md)。

<details>
<summary>查看仓库目录和测试文件</summary>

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

</details>

## 数据与索引

```bash
npm run data                       # CR + 牌张快照 + 索引
npm run data -- --skip-cards --no-build  # 只更新英文 CR
npm run data -- --skip-cr          # 只更新牌张与索引
npm run data -- --no-build         # 只下载，不构建索引
npm run build                      # 已有 materials/source/card_name_index.json 时重建索引
```

`materials/` 里的 markdown（规则、MTR、IPG、专题、概念页）是纯文本，无需构建。更新文件或重建索引后，重新加载插件以清除进程内缓存。

插件自动更新和 `npm run data` 都将下载的 CR 存入 `materials/source/current-cr.txt.cache`。Git 只跟踪英文基准文件 `current-cr.txt`。单卡释疑在首次联网查询后缓存在本机，离线使用前请先查询所需牌张。

**中英名册已随仓库提供**（`source/mtgch_name_index.json`，精简格式，含 3.55 万英文名与 3.53 万中文名）。它来自 mtgch，没有公开的批量接口，因此 `npm run data` 不会覆盖它。若你删掉这个文件，`npm run data` 仍能构建英文索引，只是 `mtg_name` 会退化为英文查询。

## 自测

```bash
npm test
```

会通过插件真正的 `apply()` 入口注册工具，逐项调用并校验返回值是否符合各自声明的输出 schema（Harness 会拒绝不符合的结果，所以测试里先挡一遍）。需要先执行 `npm run data`。

## 配置

只有在移动材料目录或希望强制离线时，才需要修改 `plugin/mtg-judge/cordis.patch.yml`。将示例路径换成实际绝对路径，使用默认位置时省略 `materialsDir`。

```yaml
- insert:
    - id: mtg-judge
      name: '@local/dsh-mtg-judge'
      config:
        materialsDir: /path/to/materials  # 默认 <插件目录>/../../materials
        offline: false                    # true 时插件只用本地数据
```

修改后重新加载插件。有关本地数据和安全的说明见 [SECURITY.md](SECURITY.md)。

## 已知限制

- 在线检查版本只覆盖[英文完整规则](https://magic.wizards.com/en/rules)。中文译文、MTR 和 IPG 随仓库更新，比赛前请到 [WPN 规则文档页](https://wpn.wizards.com/en/rules-documents) 核对赛事文件。单卡释疑按需查询，可能使用缓存。
- 工具会核对引用的条号是否存在，无法保证每一步推理都正确。请核对场上条件和条文的适用范围。一般级别赛事还需要查阅本库未收录的 JAR。
- 牌库是快照：新系列卡牌在本地缺失时由 Scryfall 兜底（`offline: true` 时不兜底）。
- 双面牌/连体牌的逐面规则文本不在紧凑索引里，联网时自动从 Scryfall 补齐，离线时只给出牌面名称提示。
- 章节正文超过约 7000 字会截断，结果里会注明原始字数。
- 名册里少数 Alchemy 重印牌（如 Ancestral Recall）指向的 Scryfall 编号可能是重平衡版本；`mtg_rulings` 已做牌名一致性校验，不会把别的牌的裁定当成这张牌。

## 版权与来源

本项目代码以 MIT 发布，但**它检索的材料不属于 MIT 授权范围**：

- 《万智牌完整规则》《万智牌比赛规则》《违规处理方针》版权归 Wizards of the Coast 所有；中英对照正文仅供本地检索与裁判学习。官方 PDF 未入库。
- 牌张数据来源 [Scryfall](https://scryfall.com)，中文牌名表来自 [mtgch](https://mtgch.com)。卡图通过这两个服务加载。译文、牌名表和截图中的第三方内容保留各自权利，分发前请核对授权。
- `concepts/` 与 `references/` 为依 CR 整理的中文笔记，引用时请注明规则编号，不要用笔记替代官方文本。

万智牌、Magic: The Gathering 及相关标志是 Wizards of the Coast LLC 的商标。本项目与 Wizards of the Coast 无关，也未获其背书。

## 许可证

[MIT](LICENSE) 适用于本项目原创代码。界面图标另见 [Lucide 许可](plugin/mtg-judge/docs/LUCIDE-LICENSE.txt)。
