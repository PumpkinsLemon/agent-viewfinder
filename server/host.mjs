// No probing installed clients, credentials, or shell history. Prefer the actual
// caller over the list of transcripts found on disk. One stdio process per host.
import { sources } from './agents.mjs';

export function hostSource(params = {}, hint = process.env.AGENT_VIEWFINDER_HOST, env = process.env) {
  const name = String(params.clientInfo?.name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const caps = params.capabilities ?? {};
  const googleUI = [caps, caps.extensions, caps.experimental].some(v => v?.['com.google.antigravity/ui']);
  if (googleUI) return 'antigravity';
  if (hint === 'antigravity' || name.includes('antigravity') || name === 'agy') {
    if (name === 'agy' || name.includes('cli')) return 'antigravity-cli';
    // The native plugin is shared. Desktop advertises the UI extension, the
    // command-line client may identify itself simply as a language server.
    if (hint === 'antigravity' && !supportsUI(params) && !name.includes('antigravity')) return 'antigravity-cli';
    return 'antigravity';
  }
  if (sources.includes(hint)) return hint;
  if (name.includes('claude')) return 'claude';
  if (name.includes('gemini')) return 'gemini';
  if (name.includes('codex') || name.includes('chatgpt')) return 'codex';
  if (env.CLAUDE_CODE_SESSION_ID) return 'claude';
  if (env.CODEX_THREAD_ID || env.CODEX_SESSION_ID) return 'codex';
  return 'auto';
}

export function hostSession(source, env = process.env) {
  if (source === 'codex') return env.CODEX_THREAD_ID || env.CODEX_SESSION_ID;
  if (source === 'claude' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(env.CLAUDE_CODE_SESSION_ID ?? '')) {
    return 'claude-' + env.CLAUDE_CODE_SESSION_ID;
  }
}

export function supportsUI(params = {}) {
  const caps = params.capabilities ?? {};
  return [caps, caps.extensions, caps.experimental].some(v =>
    v?.['io.modelcontextprotocol/ui'] || v?.['com.google.antigravity/ui'] || v?.['openai/ui']);
}

const names = {codex:'Codex', claude:'Claude Code', gemini:'Gemini CLI',
  antigravity:'Antigravity', 'antigravity-cli':'Antigravity CLI', all:'All agents'};
const integer = n => Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
const count = (n,unit,cn,zh) => zh ? integer(n)+cn : integer(n)+' '+unit+(n===1?'':'s');

// A CLI needs useful output without an iframe or a second server. Keep full
// structured results for compatible hosts. Summaries never include message bodies.
export function textSummary(data, locale = Intl.DateTimeFormat().resolvedOptions().locale) {
  const zh = /^zh(?:-|_|$)/i.test(locale);
  const tokens = n => integer(n)+(zh?' Token':' tokens');
  const sessions = n => count(n,'session',' 个会话',zh);
  const failures = n => n ? count(n,'failure',' 次失败',zh) : null;
  const activity = s => [count(s.toolCount,'tool call',' 次工具调用',zh),count(s.skillReads,'skill read',' 次技能读取',zh)];
  if (data.view === 'overview') {
    const header = [zh && data.source==='all' ? '全部 Agent' : names[data.source], data.days ? data.days+(zh?' 天':'d') : (zh?'全部时间':'All time'),
      sessions(data.totalSessions),tokens(data.totals?.total_tokens),...activity(data)];
    const comparison = data.source==='all' ? data.breakdown.map(row=>
      [names[row.source], sessions(row.sessions), tokens(row.requests?row.tokens:undefined)].join(' · ')) : [];
    const rows = data.sessions.slice(0,8).map(s => [
      names[s.source], s.id, s.updatedAt, s.model, tokens(s.totals?.total_tokens), failures(s.errorCount)
    ].filter(Boolean).join(' · '));
    return [header.join(' · '), ...comparison, ...rows,
      data.totalSessions>data.offset+rows.length ? (zh?'更多会话，请使用 ':'More sessions via ')+'context_overview offset='+(data.offset+rows.length) : '',
      !data.totalSessions ? (zh?'没有匹配的会话。可尝试 days=0 或检查是否已保存本机记录。':'No matching local sessions. Try days=0 or check local transcript logging.') : '',
    ].filter(Boolean).join('\n');
  }
  if (data.view === 'session') {
    const s=data.session;
    return [names[s.source]+' · '+s.id,s.model,
      [tokens(s.totals?.total_tokens),...activity(s),failures(s.errorCount)].filter(Boolean).join(' · '),
      data.responseSpeed?.timeToFirstTokenMs ? (zh?'首 Token 延迟中位数 ':'Median first token ')+integer(data.responseSpeed.timeToFirstTokenMs.median)+' ms' : null,
      ...data.calls.filter(c=>c.status==='error').slice(0,3).map(c=>(zh?'调用失败 ':'Failed ')+(c.name || 'tool')+' · '+c.id),
      zh?'传入以上会话 ID，使用 context_trace 查调用，context_messages 查记录。':'Use context_trace with this session_id for calls, or context_messages for the transcript.'].filter(Boolean).join('\n');
  }
  return JSON.stringify(data);
}
