# 研迹 · Traca

研迹是 DSH 左侧导航中的学术探索页面。首页沿用 NSH 原型的搜索和节点背景，学者详情使用全宽轨迹图与署名关系网。插件本身不调用模型、注册工具或读写对话。它需要访问 OpenAlex。

![在 DSH 中按年份和方向浏览论文](docs/trajectory.png)

[首页](docs/home.png) · [关系网](docs/network.png) · [深色模式](docs/dark.png)

## 安装 DSH 插件

使用 Node.js 22.18+ 或 24+。在项目根目录运行以下命令，插件将生成在 `dist/traca`。插件运行时复用 DSH 的 React，不依赖开发服务器。

```sh
npm ci
npm test
```

在 DSH「插件 → 添加插件」中选择本地安装，填写 `dist/traca` 的绝对路径。也可以使用以下命令。安装后在左栏找到「研迹」。本地安装会链接生成目录，保留该目录。修改源码后运行 `npm run build` 并重新打开 DSH。

```sh
dsh plugin --profile desktop add "link:$PWD/dist/traca" --offline --ignore-scripts
```

插件使用 DSH 的 `sidebar.panellist` 和 `main`，已在 0.3.0-rc.5 测试。界面采用 [shadcn/ui](https://ui.shadcn.com/docs/installation/manual)、Tailwind CSS 与本地 SVG / Canvas。生成的 CSS 仅应用于研迹。未使用 iframe。插件内的主题切换只影响当前页面。

## 探索

- 在「人物与机构」搜索姓名、大学或企业名，用单位和 ORCID 核对同名作者。「论文」支持标题和 DOI，也能从论文署名进入作者主页。「研究方向」支持英文关键词以及「单细胞」「单细胞测序」「单细胞转录组」。可直接输入 OpenAlex A、W、I、T 编号。
- 「学术轨迹」中选择方向、年份或交叉位置的圆圈，查看对应论文。可按 1、2 或 5 年汇总。分类按英文标题关键词匹配，未命中时使用 OpenAlex 的主主题。每篇论文归到一个方向。
- 「关系网络」合并人物、学校与公司。点选节点查看署名证据，再点「继续探索」切换中心。每篇作品对同一个节点只计一次。学校与公司来自作者列表中所有人的署名机构。关系表示共同出现在作品记录中，无法据此认定雇佣、师生或投资关系。
- 可在图表下方点「查看最新」切换到按发表日期倒序的前 100 条记录。每次搜索联网查询 OpenAlex。当前会话保留最多 16 层返回记录。图表默认基于被引最多的前 100 条作品，可能漏掉新论文。OpenAlex 可能截短大型合作的作者列表。主题页面只统计该主题为主主题的作品。匿名查询遇到限流时可稍后重试，也可在右上角输入 OpenAlex 个人密钥，仅当前页面使用。中文姓名先用拼音生成候选，常见机构和主题通过词表转换。多音字、非拼音署名和重名可能产生偏差。

## 独立原型与可选集成

原来的 NSH 0.11 桌面原型仍在 `App.tsx`，使用 `nsh run` 启动，关系图由 nsh-graph 绘制。可通过 `nsh check` 和 `nsh test` 检查。

独立 Skill 位于 `skills/traca`。下方 MCP 供其他客户端自选，二者都不随 DSH 插件启动或安装。MCP 可通过 `OPENALEX_API_KEY` 环境变量提供密钥。

MCP 服务通过标准输入输出运行，使用 Node.js 22.18+ 或 24+，直接加载共享的 TypeScript 数据模块。启动时无需打开研迹窗口。以下命令在仓库根目录执行。

```sh
codex mcp add traca -- "$(command -v node)" "$PWD/mcp.mjs"
```

其他支持 stdio 的客户端可使用以下配置，将路径换为本机绝对路径。

```json
{
  "mcpServers": {
    "traca": {
      "command": "/opt/homebrew/bin/node",
      "args": ["/path/to/traca/mcp.mjs"]
    }
  }
}
```

| 工具 | 示例参数 | 结果 |
| --- | --- | --- |
| traca_search | `{"kind":"topic","query":"单细胞"}` | OpenAlex 候选记录和 ID。kind 支持 entity（人物和机构合查）、author、paper、school、company、topic |
| traca_trail | `{"id":"T11289"}` | 研究方向、每年篇数、论文与原始链接 |
| traca_network | `{"id":"T11289","network":"all"}` | 合并的署名网络及对应作品 ID。也可选 people、schools、companies |
| traca_recent | `{"id":"T11289","since":"2025-01-01","limit":10}` | 按发表日期倒序，含起始日期。适合定期检查时用作品 ID 去重 |

后三个工具支持作者、机构和主题 ID。`limit` 控制返回的节点或论文条数，范围 1 至 30，默认 10。查询原始论文可用 `traca_search` 指定 paper 和作品 ID。检索内容会发送到 OpenAlex。MCP 只返回检索和统计数据，模型推理由调用方完成。

## 后续计划

按 OpenAlex 主题 ID、作者或机构订阅 RSS，按作品 ID 去重，记录首次发现时间，支持「单细胞与空间转录组学」等方向的持续追踪。
