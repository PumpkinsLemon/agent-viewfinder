<p align="center">
  <img src="./assets/icon.svg" width="64" height="64" alt="">
</p>

<h1 align="center">Agent Viewfinder</h1>

<p align="center">
  Compare local coding agents by token usage, then open a session to see which calls failed or took the longest.
</p>

<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="https://github.com/PumpkinsLemon/agent-viewfinder/releases/latest">Latest release</a>
</p>

## Quick start

**Use the client you already have.** The universal ZIP includes adapters for Claude Code, Antigravity App and CLI, Gemini CLI, and Codex. Each host launches the same local, read-only tools on demand. There is no background app, shell hook, account connection or separate web server to manage.

Download and unzip the [**universal package**](https://github.com/PumpkinsLemon/agent-viewfinder/releases/download/v0.6.0/agent-viewfinder-0.6.0-universal.zip). Open a terminal in the extracted `agent-viewfinder` folder with Node.js 20+ on your PATH. Choose **one** route below. If you have the source checkout, run `npm run universal` first and use `dist/agent-viewfinder`.

| Your client | How to use it |
| --- | --- |
| [Claude Code](https://code.claude.com/docs/en/plugins-reference) | Run `claude --plugin-dir .` for one session. From a project use the full plugin path instead of `.`. Ask for this chat's token usage or invoke `/agent-viewfinder:context`. |
| [Antigravity App](https://antigravity.google/docs/plugins/) | Put the entire unzipped folder in `~/.gemini/config/plugins/` or in the project's `.agents/plugins/` and reopen the app. In a conversation choose **+ → Plugins → Agent Viewfinder**. Use the left sidebar's **Plugins** for a full overview. No CLI is required for a manual install. |
| [Antigravity CLI](https://antigravity.google/docs/mcp-apps/) | Run `agy plugin install .` once. In a new conversation check `/mcp` and ask for recent usage. The CLI and desktop app share a plugin folder. |
| [Gemini CLI](https://geminicli.com/docs/extensions/reference/) | Run `gemini extensions install .`, review the permissions and start a new session. Check `gemini mcp list` for **viewfinder**. |
| Codex | Run `codex plugin marketplace add .` then `codex plugin add agent-viewfinder@viewfinder-local` if you haven't already installed Agent Viewfinder. |
| Other local MCP clients | Configure stdio using the [example below](#reference). The host can query supported sources. Reading a new client's own logs requires a compatible parser. |

To keep the plugin across Claude Code sessions, choose a stable folder and run `claude plugin install agent-viewfinder --marketplace ./` there. In Claude Code you can also run `/plugin install agent-viewfinder --marketplace ./` from that folder. On older versions, use `claude plugin marketplace add ./` followed by `claude plugin install agent-viewfinder@viewfinder-local`. Review any folder trust prompt before continuing.

> Show my recent sessions with Agent Viewfinder. Which tool calls failed?

Terminals receive text. Hosts with MCP Apps can show an interactive view. If the host doesn't provide a reliable ID, choose a session from the list. The plugin never treats the most recently modified file as your current chat. The server can read other supported sources when asked. Only connect it to a client you trust. See [Privacy](#privacy).

### Install directly from GitHub in Codex

To install from the GitHub marketplace, run these commands once. Skip this step if you installed the universal package.

```sh
codex plugin marketplace add PumpkinsLemon/agent-viewfinder
codex plugin add agent-viewfinder@pumpkinslemon-plugins
```

In the Codex desktop app, open a local chat and send this message.

> Open Agent Viewfinder for this chat.

The **Agent Viewfinder** panel opens beside the conversation. If you see a session list, choose your chat. If Codex hasn't picked up the plugin yet, restart the app.

## Compare agents

> Open Agent Viewfinder and compare usage across all agents.

![Agent Viewfinder comparing token usage across five simulated agent sources](./assets/agents-en.png)

*Seven days of simulated activity. Each row opens the sessions for that agent.*

Use the agent menu in the toolbar to switch between detected sources. **All agents** compares requests with recorded totals for the selected period. Select an agent to see its sessions. Sort full sessions by tokens, calls or failures, then expand **Slowest calls** to open a specific call. Some durations measure the interval between log entries. Parallel calls can overlap.

| Source | Local transcripts | Coverage |
| --- | --- | --- |
| Codex | `~/.codex/sessions` and archives | Current thread, usage, tools, skills and reported timing |
| Antigravity and Antigravity CLI | `~/.gemini/{antigravity,antigravity-cli}/brain/<id>/.system_generated/logs/` | Reads one transcript per conversation, preferring `transcript_full.jsonl` over `transcript.jsonl`. Input combines fresh and cached tokens. Total adds output. Complete tool batches are matched by position and labeled accordingly. |
| Claude Code (experimental) | `~/.claude/projects/<project>/*.jsonl` | Message IDs deduplicate usage. Input includes cache reads and writes. |
| Gemini CLI (experimental) | `~/.gemini/tmp/<project>/chats/session-*.json[l]` | Recorded token fields and tool calls. Files over 64 MiB are skipped. |

A [local browser](#browser-and-cli) is optional for terminal users who want the same charts. Token definitions vary across providers. Missing first-token timing stays blank. Use `node cli.mjs summary --source antigravity-cli` for a local summary.

## Choose your language

Use the globe in the toolbar to switch between **English**, **简体中文**, and **System**. The panel remembers your choice when local storage is available. Messages and tool output stay in their original language.

**System** is the default. It uses the host app's language when available, then falls back to your browser or system language. Chinese locales use Simplified Chinese. All other locales use English.

## Walk through a session

![Two requests, 2,750 tokens, four tool calls, one failure and one skill read](./assets/preview-en.png)

*This simulated Codex session investigates a failed build.*

Why does the screenshot show **2,750 tokens** but only **1.5%** context usage? The session total adds up both requests (1,100 + 1,650). Context usage compares the latest input (1,500 tokens) with the recorded window size (100,000 tokens).

| What do you want to know? | Where to look |
| --- | --- |
| Which request used more tokens? | Select **Request #2** in **Token usage**. It used 1,500 input and 150 output tokens. Choose **View calls in this turn** to inspect the tool calls. |
| Why did the build fail? | Click **1 failure**. The failed call opens with exit code `1` and the message `Build failed: missing export`. |
| How much text did the skill return? | Select **debug-build** under **Skill reads**. The saved output of the `SKILL.md` read measures 5 tokens. The 1,650 tokens shown below it belong to the entire next request. |

**Can I see the cost of a skill?** Codex reports usage per request. The logs don't show how many tokens to attribute to a particular skill.

**How quickly did Codex respond?** Select **Response speed** next to the session title or expand it under **Turns**. Compare first-token latency, estimated final answer speed, and total turn duration. Select a row with a chevron to inspect that turn's calls.

Open **All sessions** to filter sessions by project and compare daily usage over 7 days, 30 days, or all time. Within a session, search **Messages** for a message or tool result. Open **Session details** to inspect context compaction, model changes, file activity, and linked agents.

You can also ask Codex directly, for example, *“Which skills did you read in this chat, and how many times?”*

<details>
<summary><strong>How the numbers are calculated</strong></summary>

| Metric | Interpretation |
| --- | --- |
| Usage | A turn can contain several model requests. The chart plots requests in order, with gaps for missing values. Session totals use the latest cumulative record when available. Cached input is part of input, and reasoning tokens are part of output. Cache hit rate is cached input divided by input. |
| Date filters | The 7-day and 30-day summaries group usage by request date. Individual session rows still show the full session. The browser uses its local time zone. |
| Tool calls | Failed executions count. **All records** also includes orchestration such as `exec` and `wait`, plus host records such as `untrusted_input`. This explains why the record count can exceed the tool count. A result marked **Returned** has no explicit success or failure status. |
| Skill reads | A successful or returned read of `SKILL.md` counts once per skill name per call. The same skill can appear in several calls. A read alone cannot confirm that the workflow finished. Indirect reads may go undetected. |
| Text size | The bundled `o200k_base` tokenizer measures saved command output locally. A mixed command can return text from several files. Count its output only once. Truncated or structured output may have only a character count or a read count. |
| Timing and relationships | **Log interval** measures the time between log entries. Tool and agent relationships come from explicit parent IDs. The next request in a turn is linked by time alone. |
| Response speed | Each metric uses completed turns with a valid measurement. First-token latency comes from Codex and may precede visible text. Output speed divides final answer tokens by the recorded message duration. Total turn duration includes tools and waits. The panel shows the median and, for time metrics with at least 10 samples, the nearest-rank 90th percentile. |

</details>

## Privacy

Agent Viewfinder reads log files locally and leaves them unchanged. It has no analytics service and makes no outbound requests of its own. **MCP queries return data to the calling host**, which may include messages, file paths, command arguments, and output. Review those details before sharing a trace or screenshot.

<details>
<summary><strong>Log locations and limits</strong></summary>

The default Codex root is `~/.codex`. Claude Code also supports an absolute `CLAUDE_CONFIG_DIR`. Set `CODEX_HOME` to change it or `CONTEXT_CODEX_HOME` to override it for this plugin. The reader looks for `rollout-*.jsonl` under `sessions/` and `archived_sessions/`, plus titles in `session_index.jsonl`. It skips incomplete lines and does not decode encrypted reasoning.

With the default home, the plugin discovers other sources by filename. It reads their transcripts when requested by source or session ID. A custom Codex home isolates scans to that home. Each source covers up to 2,000 recently modified logs. Indexes stay in process memory. Refreshes reuse unchanged files and resume recent append-only Codex logs. The transcript retains up to 20,000 entries per session and returns up to 80,000 UTF-16 code units per text segment. Set `CONTEXT_TIME_ZONE` to change the default aggregation time zone.

</details>

## Browser and CLI

To try the dashboard without installing the plugin, run the following commands in a terminal.

```sh
git clone https://github.com/PumpkinsLemon/agent-viewfinder.git
cd agent-viewfinder
node cli.mjs serve
```

Open the full `127.0.0.1` URL printed in the terminal. Keep it private because it contains a temporary access token. Press **Ctrl+C** to stop the server.

From the project directory, you can also choose a log directory and port, list sessions as JSON, or inspect one session by ID.

```sh
node cli.mjs serve --home /path/to/.codex --port 4321
node cli.mjs summary --source all
node cli.mjs summary --session YOUR_SESSION_ID
```

## Reference

<details>
<summary><strong>Update an existing installation</strong></summary>

```sh
codex plugin marketplace upgrade pumpkinslemon-plugins
codex plugin add agent-viewfinder@pumpkinslemon-plugins
```

Reopen the **Agent Viewfinder** tab after updating. Your existing `context_*` calls and language preference still work.

</details>

<details>
<summary><strong>Connect another MCP client</strong></summary>

Use a local stdio server and replace the path with the absolute path to your checkout.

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

| Tool | Purpose |
| --- | --- |
| `context_panel` | Open the current session or a specific `session_id`. |
| `context_dashboard` | Open the dashboard for one `source` or use `all` to compare agents. |
| `context_overview` | Choose a source, filter sessions and sort by activity, tokens, calls or failures. |
| `context_session` | Inspect usage, turns, events, files, and call summaries. |
| `context_trace` | Filter by tool, status, or turn. Supply a `call_id` to see arguments and output. |
| `context_messages` | Search the transcript by text or message type. |
| `context_fleet` | Follow recorded parent and child agent links. |

The interactive panel requires a host with MCP Apps support. See the [tool definitions](./server/tools.mjs) and [Agent Viewfinder skill](./skills/context/SKILL.md) for details.

</details>

<details>
<summary><strong>Test, package, and install a development build</strong></summary>

```sh
npm run check
npm test
npm run package
npm run universal
```

Use the `-universal.zip` for non-Codex clients. The standard ZIP targets the original plugin format. Both include the bilingual guides. To install a local build, generate a separate marketplace and add it to Codex.

```sh
npm run marketplace
codex plugin marketplace add ./dist/marketplace
codex plugin add agent-viewfinder@agent-viewfinder-local
```

After editing the source, rerun `npm run marketplace` followed by `codex plugin add agent-viewfinder@agent-viewfinder-local`.

</details>

## License and credits

Independent project released under the [MIT License](./LICENSE). Inspired by [dsh-context](https://github.com/bowenliang123/dsh-context) and [apple-design-skill](https://github.com/dickwu/apple-design-skill).

Built with [Lucide icons](./assets/LUCIDE-LICENSE) and the [tiktoken vocabulary](./assets/TIKTOKEN-LICENSE). The panel uses [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) and [OpenAI MCP Extensions](https://github.com/openai/mcp-extensions).
