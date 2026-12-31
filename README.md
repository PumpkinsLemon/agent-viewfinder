<h1 align="center">Agent Viewfinder</h1>

<p align="center">
  <strong>Which request used the most tokens? Which command failed?</strong><br>
  Inspect local sessions in Codex, Claude Code, Antigravity and Gemini CLI.
</p>

<p align="center">
  <a href="#install"><strong>Install</strong></a> ·
  <a href="#try-the-demo">Demo</a> ·
  <a href="https://github.com/PumpkinsLemon/agent-viewfinder/releases/download/v0.6.0/agent-viewfinder-0.6.0-universal.zip">Download ZIP</a> ·
  <a href="./README.zh-CN.md">中文</a>
</p>

![A sample build session with 2,750 tokens. Inspect the failed command, a skill read and usage across five local sources.](./assets/walkthrough-en.gif)

The sample session used **2,750 tokens** across two requests. Select **1 failure** to find the command behind it. After 3 seconds, `npm run build` exited with code 1 and reported `Build failed: missing export`.

## Install

Use **Node.js 20+** and the client you already have. No npm install, extra API key or background app required. The plugin reads [local logs](#privacy) on demand.

### Codex

```sh
codex plugin marketplace add PumpkinsLemon/agent-viewfinder
codex plugin add agent-viewfinder@pumpkinslemon-plugins
```

In Codex Desktop, ask **“Open Agent Viewfinder for this chat.”** The panel opens beside the conversation. If the client doesn't provide a session ID, pick the chat from the list.

### Claude Code, Antigravity and Gemini CLI

[**Download the universal ZIP for v0.6.0**](https://github.com/PumpkinsLemon/agent-viewfinder/releases/download/v0.6.0/agent-viewfinder-0.6.0-universal.zip). Extract the entire `agent-viewfinder` folder, including hidden directories. Run the command for your client **inside that folder**. You don't need Codex.

<details>
<summary><strong>Claude Code</strong> · One session or a permanent install</summary>

Load the plugin for one session. Then run `/agent-viewfinder:context`.

```sh
claude --plugin-dir .
```

To launch from your project, replace `.` with the absolute path to the extracted folder. For a persistent install, keep the folder in a stable location and run this command inside it. Keep the trailing slash.

```sh
claude plugin install agent-viewfinder --marketplace ./
```

Older clients can use `claude plugin marketplace add ./` followed by `claude plugin install agent-viewfinder@viewfinder-local`. Review the folder before accepting any trust prompt. [Plugin reference](https://code.claude.com/docs/en/plugins-reference)

</details>

<details>
<summary><strong>Antigravity App</strong> · Open a side panel without the CLI</summary>

Copy the whole `agent-viewfinder` folder into `~/.gemini/config/plugins/`. Reopen the app and choose **+ → Plugins → Agent Viewfinder** beside a chat. Open **Plugins** in the left sidebar for the full overview.

For one project, place the folder in that project's `.agents/plugins/`. The App and CLI share the global plugin directory. Choose one installation method. [Plugin guide](https://antigravity.google/docs/plugins/)

</details>

<details>
<summary><strong>Antigravity CLI</strong> · Install with agy</summary>

```sh
agy plugin install .
```

Start a new chat and check `/mcp`. [MCP Apps guide](https://antigravity.google/docs/mcp-apps/)

</details>

<details>
<summary><strong>Gemini CLI</strong> · Install the extension</summary>

```sh
gemini extensions install .
```

Review the permissions and start a new session. Check `gemini mcp list` for **viewfinder**. [Extension guide](https://geminicli.com/docs/extensions/reference/)

</details>

Terminals return text. In any supported client, try **“Use Agent Viewfinder to show my recent sessions. Which calls failed?”** Claude Code and Gemini CLI log parsing is experimental.

## Try the demo

Explore a failed build with **synthetic logs**. You only need Git and Node.js 20+. The demo reads a temporary sample workspace and starts a local browser view. It leaves your own agent history alone.

```sh
git clone --depth 1 https://github.com/PumpkinsLemon/agent-viewfinder.git
cd agent-viewfinder
node examples/demo.mjs en
```

Open the full address printed in the terminal. Keep it private. The command sets the sample language. Use the globe in the panel to change the interface language. Press **Ctrl+C** to stop. The demo script is in the repository, separate from the v0.6.0 ZIP.

| Try this | What you’ll see |
| --- | --- |
| Select **1 failure** | See the failed command, its duration, exit code and output. |
| Select **debug-build** under **Skill reads** | The file read returned **5 tokens** of text. The following request used **1,650 tokens** across its entire context. The logs can't assign a cost to that skill. |
| Open **Response speed** | Compare time to first token and total turn duration. The first turn took **12 s** and the second took **7 s**. |
| Choose **All agents** | Compare the five sample sources, then open an agent's sessions. |

## Investigate your own sessions

- **See why a turn was slow.** In the session overview, expand **Slowest calls** to inspect a specific command. Calls can overlap. Adding up their durations can overstate the time you waited.
- **Understand the context window.** The demo used 2,750 tokens over two requests. **Context used** is 1.5% because the last request had 1,500 input tokens in a 100,000-token window.
- **Compare projects and agents.** Switch sources, filter by project and date, or sort whole sessions by tokens, calls or failures. Providers count tokens differently.
- **Find the original evidence.** Search **Messages** for a tool result, or open **Session details** for file activity, compaction, model changes and linked agents.

<details>
<summary><strong>View full screenshots of the panel and the multi-agent dashboard</strong></summary>

![A simulated Codex session showing two requests, usage, tool calls and a skill read](./assets/preview-en.png)

![Seven simulated days of activity across Codex, Claude Code, Antigravity App and CLI, and Gemini CLI](./assets/agents-en.png)

</details>

<details>
<summary><strong>Which logs can I inspect?</strong></summary>

- **Codex** · `~/.codex/sessions` and archives<br>
  Current thread, usage, tools, skills and recorded timing.
- **Antigravity App and CLI** · `~/.gemini/{antigravity,antigravity-cli}/brain/<id>/.system_generated/logs/`<br>
  Reads one transcript per chat, preferring `transcript_full.jsonl` over `transcript.jsonl`. Input includes fresh and cached tokens. Complete tool batches are matched by position and labeled.
- **Claude Code (experimental)** · `~/.claude/projects/<project>/*.jsonl`<br>
  Message IDs deduplicate usage. Input includes cache reads and writes.
- **Gemini CLI (experimental)** · `~/.gemini/tmp/<project>/chats/session-*.json` or `.jsonl`<br>
  Recorded token fields and tool calls. Files over 64 MiB are skipped.

The picker lists detected sources. Choose **System**, **English** or **简体中文** with the globe in the toolbar. Your messages and tool output keep their original language.

</details>

<details>
<summary><strong>How the numbers are calculated</strong></summary>

| Metric | Interpretation |
| --- | --- |
| Usage | A turn can contain several model requests. The chart plots requests in order, with gaps for missing values. Session totals use the latest cumulative record when available. For Codex, input includes cached input and output includes reasoning tokens. Cache hit rate is cached input divided by input. |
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

The default Codex root is `~/.codex`. Set `CODEX_HOME` to move the Codex root, or `CONTEXT_CODEX_HOME` to override it for this plugin. Claude Code also supports an absolute `CLAUDE_CONFIG_DIR`. For Codex, the reader looks for `rollout-*.jsonl` under `sessions/` and `archived_sessions/`, plus titles in `session_index.jsonl`. It skips incomplete lines and does not decode encrypted reasoning.

With the default home, the plugin discovers other sources by filename. It reads their transcripts when requested by source or session ID. A custom Codex home isolates scans to that home. Each source covers up to 2,000 recently modified logs. Indexes stay in process memory. Refreshes reuse unchanged files and resume recent append-only Codex logs. The transcript retains up to 20,000 entries per session and returns up to 80,000 UTF-16 code units per text segment. Set `CONTEXT_TIME_ZONE` to change the default aggregation time zone.

</details>

## Browser and CLI

To browse **your own history** without installing a plugin, run the commands below. From a source checkout or the extracted universal ZIP, you only need the last line.

```sh
git clone https://github.com/PumpkinsLemon/agent-viewfinder.git
cd agent-viewfinder
node cli.mjs serve
```

Open the full `127.0.0.1` URL printed in the terminal. Keep it private because it contains a temporary access token. Press **Ctrl+C** to stop the server.

From the project directory, you can also choose a log directory and port, list sessions as JSON, or inspect one session by ID.

```sh
node cli.mjs serve --source all
node cli.mjs serve --home /path/to/.codex --port 4321
node cli.mjs summary --source all
node cli.mjs summary --session YOUR_SESSION_ID
```

## Reference

To report a problem or [request another log source](https://github.com/PumpkinsLemon/agent-viewfinder/issues/new), share the client, its version and the behavior you expected. Remove private content from examples.

<details>
<summary><strong>Codex updates and local ZIP installs</strong></summary>

```sh
codex plugin marketplace upgrade pumpkinslemon-plugins
codex plugin add agent-viewfinder@pumpkinslemon-plugins
```

Reopen **Agent Viewfinder** after updating. If you prefer to install from the universal ZIP, run these commands in the extracted folder instead of registering the GitHub marketplace.

```sh
codex plugin marketplace add .
codex plugin add agent-viewfinder@viewfinder-local
```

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
| `context_panel` | Open a known session or show the session picker. |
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

Use the `-universal.zip` for non-Codex clients. The standard ZIP uses the Codex plugin format. Both include the bilingual guides. To install a local build, generate a separate marketplace and add it to Codex.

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
