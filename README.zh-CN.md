<h1 align="center">Agent Viewfinder</h1>

<p align="center">
  <strong>哪次请求最费 Token？哪条命令报错了？</strong><br>
  用 Agent 取景器查看本机 Codex、Claude Code、Antigravity 和 Gemini CLI 的会话。
</p>

<p align="center">
  <a href="#安装"><strong>安装</strong></a> ·
  <a href="#试用模拟会话">试用</a> ·
  <a href="https://github.com/PumpkinsLemon/agent-viewfinder/releases/download/v0.6.0/agent-viewfinder-0.6.0-universal.zip">下载通用包</a> ·
  <a href="./README.md">English</a>
</p>

![一次使用 2,750 个 Token 的模拟会话。依次查看失败命令、技能返回内容和五个本机来源的用量。](./assets/walkthrough-zh-CN.gif)

示例里的两次请求共用了 **2,750 个 Token**。点开 **1 次失败**，就能查到 `npm run build` 运行了 3 秒，退出码为 1，报错原文是 `Build failed: missing export`。

## 安装

需要 **Node.js 20+**。只选自己用的客户端即可。无需安装 npm 依赖、额外申请 API 密钥或另开常驻应用。插件按需读取[本机日志](#数据与隐私)。

### Codex

```sh
codex plugin marketplace add PumpkinsLemon/agent-viewfinder
codex plugin add agent-viewfinder@pumpkinslemon-plugins
```

打开一个本地会话，发送 **「用 Agent 取景器查看当前会话」**。在 Codex 桌面版里，面板会在会话旁打开。如果客户端没有提供会话 ID，从列表中选择即可。

### Claude Code、Antigravity 和 Gemini CLI

[**下载 v0.6.0 通用安装包**](https://github.com/PumpkinsLemon/agent-viewfinder/releases/download/v0.6.0/agent-viewfinder-0.6.0-universal.zip)。完整解压 `agent-viewfinder` 文件夹，保留隐藏目录。请在**解压后的文件夹内**执行对应命令。无需安装 Codex。

<details>
<summary><strong>Claude Code</strong> · 临时试用或长期安装</summary>

只想试一次时，运行下面这条命令，进入 Claude Code 后输入 `/agent-viewfinder:context`。

```sh
claude --plugin-dir .
```

如果在自己的项目里临时试用，把 `.` 换成解压目录的绝对路径。长期使用时，请把文件夹放在固定位置，在该目录运行以下命令，保留末尾的斜杠。

```sh
claude plugin install agent-viewfinder --marketplace ./
```

旧版可依次执行 `claude plugin marketplace add ./` 和 `claude plugin install agent-viewfinder@viewfinder-local`。出现信任提示时，请先检查目录内容。[插件文档](https://code.claude.com/docs/en/plugins-reference)

</details>

<details>
<summary><strong>Antigravity 桌面版</strong> · 直接打开侧栏，无需命令行</summary>

将整个 `agent-viewfinder` 文件夹放入 `~/.gemini/config/plugins/`。重启客户端，在会话旁点 **＋ → Plugins → Agent Viewfinder**。左侧 **Plugins** 可打开总览。

仅当前项目使用时，把文件夹放进项目的 `.agents/plugins/`。桌面版和 CLI 共享全局插件目录，选一种安装方式即可。[插件文档](https://antigravity.google/docs/plugins/)

</details>

<details>
<summary><strong>Antigravity CLI</strong> · 用 agy 安装</summary>

```sh
agy plugin install .
```

新开会话，输入 `/mcp` 检查工具。[MCP Apps 文档](https://antigravity.google/docs/mcp-apps/)

</details>

<details>
<summary><strong>Gemini CLI</strong> · 安装扩展</summary>

```sh
gemini extensions install .
```

查看权限后新开会话。用 `gemini mcp list` 检查 **viewfinder**。[扩展文档](https://geminicli.com/docs/extensions/reference/)

</details>

终端会直接返回文字。可以试着问 **「用 Agent 取景器看看我最近的会话，哪些工具调用失败了？」** Claude Code 和 Gemini CLI 的日志解析仍为实验性支持。

## 试用模拟会话

用一次模拟的构建失败试试面板。只需 Git 和 Node.js 20+。演示只读取临时目录里的样例，不会读取你自己的 Agent 历史记录。

```sh
git clone --depth 1 https://github.com/PumpkinsLemon/agent-viewfinder.git
cd agent-viewfinder
node examples/demo.mjs zh-CN
```

用浏览器打开终端打印的完整地址，请勿分享。命令中的 `zh-CN` 指定样例语言，界面语言可从地球图标切换。用完按 **Ctrl+C** 停止。演示脚本在仓库源码里，v0.6.0 的 ZIP 未包含它。

| 试着点一下 | 能查到什么 |
| --- | --- |
| **1 次失败** | 查看失败的命令、耗时、退出码和报错原文。 |
| **技能读取 → debug-build** | 读文件返回的文本占 **5 个 Token**。紧随其后的整次请求用了 **1,650 个 Token**，其中还包含其他上下文，无法据此算出技能费用。 |
| **响应速度** | 对比首个 Token 延迟和整轮耗时。第一轮用了 **12 秒**，第二轮用了 **7 秒**。 |
| **全部 Agent** | 对比五个模拟来源，再点进其中一个查看具体会话。 |

## 查看自己的会话

- **等了很久，时间花在哪儿？** 在会话概览的「工具调用」下展开 **最慢调用**，点进一条查看详情。多个调用可能并行，耗时相加可能超过实际等待时间。
- **用了 2,750 个 Token，为什么上下文只占 1.5%？** 前者是示例中两次请求的累计用量。后者只看最近一次输入，占 100,000 个 Token 窗口中的 1,500 个。
- **哪个项目用量最高？** 切换来源，按项目和日期筛选，再按用量、调用或失败次数给会话排序。不同来源的 Token 统计口径可能有差异。
- **想看当时的原文？** 在「消息记录」里搜索工具输出，或到「会话资料」查看文件活动、上下文压缩、模型切换和智能体关系。

<details>
<summary><strong>展开查看完整的会话面板和多 Agent 总览</strong></summary>

![模拟的 Codex 会话，包含两次请求、工具调用和技能读取](./assets/preview.png)

![七天的模拟数据，涵盖 Codex、Claude Code、Antigravity 桌面版和 CLI、Gemini CLI](./assets/agents-zh-CN.png)

</details>

<details>
<summary><strong>支持读取哪些日志？</strong></summary>

- **Codex** · `~/.codex/sessions` 和归档目录<br>
  当前会话、用量、工具、技能和已记录的响应时间。
- **Antigravity 桌面版和 CLI** · `~/.gemini/{antigravity,antigravity-cli}/brain/<id>/.system_generated/logs/`<br>
  每个会话只取一份记录，优先读取 `transcript_full.jsonl`，其次是 `transcript.jsonl`。输入包含新增与缓存读取。完整的工具调用批次按位置匹配，详情中有标记。
- **Claude Code（实验）** · `~/.claude/projects/<项目>/*.jsonl`<br>
  按消息 ID 去重，输入包含缓存读取与写入。
- **Gemini CLI（实验）** · `~/.gemini/tmp/<项目>/chats/session-*.json` 或 `.jsonl`<br>
  读取记录中的 Token 和调用，跳过超过 64 MiB 的文件。

插件会识别本机已有的日志来源。点工具栏的地球图标可切换 **跟随系统**、**简体中文** 和 **English**，会话及工具输出保留原文。

</details>

<details>
<summary><strong>统计口径与限制</strong></summary>

| 指标 | 统计方式 |
| --- | --- |
| Token 用量 | 一轮对话可能包含多次模型请求。图表横轴是请求序号，缺失的数据会显示为断点。会话总量优先采用日志中的最新累计值。Codex 的输入已包含缓存输入，输出已包含推理 Token。缓存命中率等于缓存输入除以总输入。 |
| 时间范围 | 近 7 天和近 30 天的汇总按请求日期计算。会话列表中每一行仍显示该会话的完整用量。浏览器按本地时区统计。 |
| 工具调用 | 失败的执行也计一次。「全部记录」还包括 `exec`、`wait` 等编排记录和 `untrusted_input` 等宿主记录，因此条数可能更多。「已返回」表示工具有输出，日志未明确标记成功或失败。 |
| 技能读取 | 同一次调用里，同名技能只计一次。多次调用可以重复计数。仅统计成功或有返回结果的 `SKILL.md` 读取。间接读取可能漏记，读取文件也无法证明整个技能流程已完成。 |
| 文本量 | 插件使用内置的 `o200k_base` 在本机对日志保存的命令输出分词。混合命令可能同时返回多个文件的内容，整段输出只能计一次。遇到截断或结构化输出时，界面可能只显示字符数或读取次数。 |
| 耗时与关联 | 「记录间隔」表示两条日志之间的时间差。工具和智能体的上下级关系以日志明确记录的父级 ID 为准。「同轮下一次请求」只表示时间顺序。 |
| 响应速度 | 每项只统计有对应数据的已完成轮次。首个 Token 延迟由 Codex 直接记录，可能早于文字显示。输出速度用最终回复的文本 Token 数除以该条消息耗时估算。整轮耗时包含工具执行和等待。各项显示中位数，两项耗时指标在样本达到 10 轮时另显示第 90 百分位数（按最近秩计算）。 |

</details>

## 数据与隐私

插件在本地只读解析日志，不采集使用数据，也不主动向外部服务发送请求。**通过 MCP 查询时，结果会返回给发起查询的宿主**，其中可能包含消息、文件路径、命令参数和输出。分享调用记录或截图前，请先检查这些内容。

<details>
<summary><strong>日志位置与读取上限</strong></summary>

Claude Code 支持以绝对路径设置的 `CLAUDE_CONFIG_DIR`。Codex 默认日志目录为 `~/.codex`。可以用 `CODEX_HOME` 更改，也可以用 `CONTEXT_CODEX_HOME` 单独为插件指定目录。插件读取 `sessions/` 和 `archived_sessions/` 下的 `rollout-*.jsonl`，从 `session_index.jsonl` 获取会话标题。解析时会跳过不完整的行，不解码加密的推理内容。

使用默认目录时，通过文件名发现其他来源，按来源或会话 ID 请求时才读取对应记录。指定独立的 Codex 目录后只扫描该目录。每个来源最多处理最近修改的 2,000 份日志。索引只保存在进程内存中，刷新时复用未变化的文件，对近期追加写入的 Codex 日志增量解析。每个会话最多保留 20,000 条文本记录，每段最多返回 80,000 个 UTF-16 码元。可用 `CONTEXT_TIME_ZONE` 指定默认统计时区。

</details>

## 浏览器和命令行

想用浏览器查看**自己的会话记录**，请运行以下命令。如果已经克隆仓库或解压通用包，只需在对应目录执行最后一行。

```sh
git clone https://github.com/PumpkinsLemon/agent-viewfinder.git
cd agent-viewfinder
node cli.mjs serve
```

打开终端打印的完整 `127.0.0.1` 地址。地址包含临时访问令牌，请勿分享。按 **Ctrl+C** 停止服务。

在项目目录中，还可以指定日志目录和端口、输出 JSON 会话摘要，或按 ID 查看某个会话的详情。

```sh
node cli.mjs serve --source all
node cli.mjs serve --home /path/to/.codex --port 4321
node cli.mjs summary --source all
node cli.mjs summary --session YOUR_SESSION_ID
```

## 更多用法

遇到问题，或[希望支持其他日志来源](https://github.com/PumpkinsLemon/agent-viewfinder/issues/new)？请说明客户端、版本和预期行为。提交前请移除示例里的私人信息。

<details>
<summary><strong>更新 Codex 插件或从 ZIP 安装</strong></summary>

```sh
codex plugin marketplace upgrade pumpkinslemon-plugins
codex plugin add agent-viewfinder@pumpkinslemon-plugins
```

升级后重新打开 **Agent 取景器** 标签页。

**Codex** · 如果已经下载通用包，可以在解压目录里运行下面两条命令，无需重复从 GitHub 安装。

```sh
codex plugin marketplace add .
codex plugin add agent-viewfinder@viewfinder-local
```

</details>

<details>
<summary><strong>接入其他 MCP 客户端</strong></summary>

使用本地 stdio 服务，将示例中的路径替换为实际的绝对路径。

```json
{
  "mcpServers": {
    "agent-viewfinder": {
      "command": "node",
      "args": ["/absolute/path/to/agent-viewfinder/server/index.mjs"]
    }
  }
}
```

| 工具 | 用途 |
| --- | --- |
| `context_panel` | 打开当前会话，或用 `session_id` 指定会话。 |
| `context_dashboard` | 用 `source` 指定来源，传入 `all` 可对比不同 Agent。 |
| `context_overview` | 按来源、时间、项目和关键词筛选会话，按最近活跃、用量、调用或失败次数排序。 |
| `context_session` | 查看用量、轮次、事件、文件和调用摘要。 |
| `context_trace` | 按工具、状态或轮次筛选。传入 `call_id` 可查看参数和输出。 |
| `context_messages` | 按文本或消息类型搜索记录。 |
| `context_fleet` | 查看日志中明确记录的智能体父子关系。 |

交互面板需要宿主支持 MCP Apps。更多细节见[工具定义](./server/tools.mjs)和 [Agent 取景器技能说明](./skills/context/SKILL.md)。

</details>

<details>
<summary><strong>测试、打包与安装本地开发版</strong></summary>

```sh
npm run check
npm test
npm run package
npm run universal
```

通用包以 `-universal.zip` 结尾，普通包使用 Codex 插件格式。两者都位于 `dist/`，含中英文说明。如需安装本地开发版，先生成独立的本地插件市场，再将它添加到 Codex。

```sh
npm run marketplace
codex plugin marketplace add ./dist/marketplace
codex plugin add agent-viewfinder@agent-viewfinder-local
```

更新源码后，先运行 `npm run marketplace`，再运行 `codex plugin add agent-viewfinder@agent-viewfinder-local`。

</details>

## 许可与致谢

本项目独立开发，采用 [MIT 许可](./LICENSE)。功能参考 [dsh-context](https://github.com/bowenliang123/dsh-context)，界面设计参考 [apple-design-skill](https://github.com/dickwu/apple-design-skill)。

图标来自 [Lucide](./assets/LUCIDE-LICENSE)，离线分词使用 [tiktoken 词表](./assets/TIKTOKEN-LICENSE)。面板通过 [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) 和 [OpenAI MCP Extensions](https://github.com/openai/mcp-extensions) 接入宿主。
