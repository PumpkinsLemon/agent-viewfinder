# Agent Viewfinder · Agent 取景器

Choose your client below. Run commands from the unzipped folder with Node.js 20+.
在解压后的目录里选择自己的客户端，按对应方法启用即可。需要 Node.js 20+，无需安装其他 Agent。

| Client · 客户端 | Command · 命令 |
| --- | --- |
| Claude Code · 本次启动 | `claude --plugin-dir .` |
| Claude Code · 长期使用 | `claude plugin install agent-viewfinder --marketplace ./` |
| Antigravity App · 无需 CLI | Copy the whole folder into `~/.gemini/config/plugins/` and reopen the app. 将整个文件夹放入该目录并重新打开，在对话旁点 **＋ → Plugins → Agent Viewfinder**。 |
| Antigravity CLI | `agy plugin install .` |
| Gemini CLI | `gemini extensions install .` |
| Codex | `codex plugin marketplace add . && codex plugin add agent-viewfinder@viewfinder-local` |
| Other local MCP host · 其他本机 MCP 客户端 | `node /absolute/path/to/agent-viewfinder/server/index.mjs` (stdio) |
| Optional local browser · 可选浏览器 | `node cli.mjs serve` |

Claude Code users can also invoke `/agent-viewfinder:context`. If a client asks for folder trust, review the contents before approving.

Ask “Show my recent sessions with Agent Viewfinder.” If the host provides a side panel, choose **Agent Viewfinder**. Terminals return text. Use `node cli.mjs summary` to inspect data without a client. Keep the folder if your host references this location.

安装后说「用 Agent 取景器查看最近会话」。支持侧栏的客户端里可以点 **Agent Viewfinder**。终端显示文本。也可以用 `node cli.mjs summary` 查看摘要。如果客户端从本目录加载插件，请保留此目录。

Local logs are read only on request. MCP responses may enter your model context. Grant access only to trusted clients.
插件按需只读本机日志。MCP 返回内容可能进入模型上下文，请仅在可信客户端启用。
