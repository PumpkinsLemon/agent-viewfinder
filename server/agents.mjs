import { createReadStream } from 'node:fs';
import { realpath, readdir, stat, readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { homedir } from 'node:os';
import { RolloutParser, callInfo, textOf, validTime, usageOf, clean } from './parser.mjs';

export const sources = ['codex', 'antigravity', 'antigravity-cli', 'claude', 'gemini'];
const str = v => typeof v === 'string' && v ? v : undefined;
const number = v => Number.isSafeInteger(v) && v >= 0;
const key = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const print = v => typeof v === 'string' ? v : JSON.stringify(v, null, 2);

// Only accept known transcript layouts. Never recurse into project artifacts,
// hidden settings, conversation databases, or chunk copies of the same steps.
export async function discoverAgents(base, entries) {
  const useUserConfig = base === homedir();
  base = await realpath(base).catch(()=>null);
  if (!base) return;
  const dirs = async dir => {
    try { return await readdir(dir, { withFileTypes: true }); } catch { return []; }
  };
  for (const source of sources.slice(1)) {
    const ag = source.startsWith('antigravity');
    const root = source==='claude' && useUserConfig && process.env.CLAUDE_CONFIG_DIR && path.isAbsolute(process.env.CLAUDE_CONFIG_DIR)
      ? path.join(process.env.CLAUDE_CONFIG_DIR,'projects')
      : path.join(base, ...(ag ? ['.gemini',source,'brain'] : source === 'claude' ? ['.claude','projects'] : ['.gemini','tmp']));
    if (await realpath(root).catch(()=>null) !== root) continue;
    for (const project of await dirs(root)) {
      if (!project.isDirectory() || project.name.startsWith('.')) continue;
      const dir = path.join(root, project.name, ag ? '.system_generated/logs' : source === 'gemini' ? 'chats' : '');
      if (await realpath(dir).catch(()=>null) !== dir) continue;
      const files = (await dirs(dir)).filter(f => f.isFile()).map(f => f.name);
      const names = ag ? [files.includes('transcript_full.jsonl') ? 'transcript_full.jsonl' : 'transcript.jsonl']
        : files.filter(n => source === 'claude' ? /^[\w-]+\.jsonl$/.test(n) : /^session-[\w.-]+\.jsonl?$/.test(n));
      for (const name of names) {
        if (ag && !files.includes(name)) continue;
        const file = path.join(dir,name);
        const info = await stat(file).catch(()=>null);
        if (!info?.isFile() || !info.size) continue;
        const id = ag ? project.name : name.replace(/\.jsonl?$/, '');
        if (!key.test(id) && source !== 'gemini') continue;
        entries.push({ source, file, size: info.size, mtime: info.mtimeMs, archived: false,
          fallbackId: source === 'gemini' ? undefined : source + '-' + id });
      }
    }
  }
}

function usage(p, id, data) {
  if (usageOf(data)) p.accept({ type:'token_usage_record', timestamp:p.timestamp, payload:{ response_id:id, usage:data } });
}
function message(p, role, text, id) {
  if (!text) return;
  p.addMessage(role,text,{id});
  if (role === 'user' && !p.session.title) p.session.title = text.replace(/\s+/g,' ').trim().slice(0,100);
}
function begin(p, time, model, cwd, turn) {
  const s = p.session;
  p.timestamp = validTime(time);
  if (p.timestamp) { s.createdAt ??= p.timestamp; s.updatedAt = p.timestamp; }
  if (turn) {
    p.turnId = turn;
    p.turns.set(turn,clean({ id:turn, startedAt:p.timestamp }));
  }
  if (str(model) || str(cwd)) p.accept({type:'turn_context',timestamp:p.timestamp,payload:{model:str(model),cwd:str(cwd)}});
}
function tool(p, id, name, input) {
  const read = ['Read','read_file'].includes(name);
  const file = str(input?.Path ?? input?.path ?? input?.file_path ?? input?.absolute_path);
  const command = ['run_command','run_shell_command','Bash'].includes(name);
  const normalized = read ? 'read_file' : command ? 'exec_command' : name;
  const args = read ? {path:file} : command ? {cmd:input?.CommandLine ?? input?.command} : input;
  const payload = print(input);
  const c = p.getCall(id,{ name, ...callInfo(normalized,args), arguments:payload,
    turnId:p.turnId, recordedAt:p.timestamp, startedAt:p.session.source==='claude' ? p.timestamp : undefined });
  p.addMessage('tool_call',payload,{id:'call:'+id,callId:id,toolName:name});
  if (read && file && !p.indexOnly) p.session.files.push(clean({path:file,operation:'read',callId:id,timestamp:p.timestamp}));
  return c;
}
function result(p, id, output, status, at, exitCode) {
  const c = p.calls.get(id);
  if (c) p.getCall(id,{output,status,completedAt:at,exitCode});
  p.addMessage('tool_result',output,{id:'output:'+id,callId:id,toolName:c?.name});
}

function antigravity(p, row, batch) {
  const id = 'step-' + row.step_index;
  const text = str(row.content) || '';
  const user = row.type === 'USER_INPUT';
  if (row.type !== 'GENERIC') flush(p,batch);
  begin(p,row.created_at,row.model,null,user ? id : undefined);
  if (row.type === 'GENERIC') { batch.results.push(row); return; }
  if (user) {
    const request = text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/)?.[1].trim();
    return message(p,'user',request || text.split('<ADDITIONAL_METADATA>')[0].trim(),id);
  }
  if (row.type === 'ERROR_MESSAGE') return message(p,'summary',text,id);
  if (row.type !== 'PLANNER_RESPONSE') return;
  message(p,'assistant',text,id);
  const {input_tokens:raw,cache_read_tokens:cached,output_tokens:output} = row;
  const input = number(raw) ? raw + (number(cached) ? cached : 0) : undefined;
  usage(p,id,{ input_tokens:input,cached_input_tokens:cached,output_tokens:output,
    total_tokens:number(input) && number(output) ? input+output : undefined });
  if (!Array.isArray(row.tool_calls)) return;
  for (const [i,t] of row.tool_calls.entries()) {
    const name = t?.name === 'call_mcp_tool' && str(t.args?.ToolName)
      ? 'mcp__'+(str(t.args.ServerName) || 'unknown')+'__'+t.args.ToolName : str(t?.name) || 'unknown';
    batch.calls.push(tool(p,id+'-'+i,name,t?.args));
  }
}

// Antigravity has no tool IDs. Only pair complete contiguous batches by position.
function flush(p,batch) {
  const {calls,results} = batch;
  const start = Number(calls[0]?.id.split('-')[1]);
  const paired = calls.length === results.length && results.every((r,i)=>r.step_index === start+i+1);
  for (const [i,r] of results.entries()) {
    const body = str(r.content) || '';
    const times = body.match(/^Created At: ([^\n]+)\n(?:Completed At: ([^\n]+)\n?)?/);
    const output = body.slice(times?.[0].length || 0) || str(r.error);
    p.timestamp = validTime(r.created_at);
    if (!paired) { message(p,'tool_result',output,'step-'+r.step_index); continue; }
    const c = calls[i];
    c.pairing = 'position';
    c.startedAt = validTime(times?.[1]);
    c.recordedAt = p.timestamp;
    const code = Number.isInteger(r.exit_code) ? r.exit_code : undefined;
    const status = r.status === 'ERROR' || code ? 'error' : new Map([['DONE','success'],['CANCELED','cancelled'],['RUNNING','running']]).get(r.status);
    result(p,c.id,output,status,validTime(times?.[2]),code);
  }
  batch.calls = []; batch.results = [];
}

function claude(p,row) {
  const m = row.message;
  if (!['assistant','user'].includes(row.type) || !m || row.isMeta) return;
  const id = str(row.uuid) || 'line-'+p.line;
  const user = row.type === 'user';
  const parts = Array.isArray(m.content) ? m.content : [{type:'text',text:m.content}];
  const text = textOf(parts.filter(b=>b?.type==='text'));
  begin(p,row.timestamp,m.model,row.cwd,user && text ? id : undefined);
  message(p,row.type,text,id);
  if (!user && m.usage) {
    const {input_tokens:raw,cache_read_input_tokens:cached,cache_creation_input_tokens:write,output_tokens:output} = m.usage;
    const input = number(raw) ? raw+(cached??0)+(write??0) : undefined;
    usage(p,str(m.id) || str(row.requestId) || id,{input_tokens:input,cached_input_tokens:cached,cache_write_input_tokens:write,
      output_tokens:output,total_tokens:number(input)&&number(output)?input+output:undefined});
  }
  for (const b of parts) {
    if (b?.type==='tool_use' && str(b.id)) tool(p,b.id,str(b.name)||'unknown',b.input);
    if (b?.type==='tool_result' && str(b.tool_use_id)) result(p,b.tool_use_id,textOf(b.content),b.is_error?'error':'returned',p.timestamp);
  }
}

async function gemini(p,entry) {
  if (entry.size > 64*1024*1024) throw Error('Gemini transcript too large');
  const raw = await readFile(entry.file,'utf8');
  const rows = entry.file.endsWith('.json') ? [raw] : raw.split('\n');
  const messages = new Map();
  for (const line of rows) {
    if (!line.trim()) continue;
    p.line++;
    let r;
    try { r=JSON.parse(line); } catch { p.malformedLines++; continue; }
    if (!r) continue;
    if (r.$rewindTo) {
      const ids=[...messages.keys()];
      ids.slice(Math.max(0,ids.indexOf(r.$rewindTo))).forEach(id=>messages.delete(id));
    } else if (r.$patch) {
      for (const patch of r.$patch.updates ?? [r.$patch]) {
        const prev=messages.get(patch.id);
        if (!prev) continue;
        const merged={...prev,...patch};
        if (prev.toolCalls && patch.toolCalls) merged.toolCalls=prev.toolCalls.map(t=>({...t,...patch.toolCalls.find(u=>u.id===t.id)}));
        messages.set(patch.id,merged);
      }
    } else {
      const data=r.$set ?? r;
      if (str(data.sessionId) && key.test(data.sessionId)) p.session.id='gemini-'+data.sessionId;
      if (Array.isArray(data.messages)) messages.clear();
      for (const m of data.messages ?? [data]) if (str(m?.id)) messages.set(m.id,m);
    }
  }
  for (const m of messages.values()) {
    if (!['user','gemini'].includes(m.type)) continue;
    const user=m.type==='user';
    begin(p,m.timestamp,m.model,null,user?m.id:undefined);
    message(p,user?'user':'assistant',textOf(m.content),m.id);
    const t=m.tokens;
    if (t && !user) usage(p,m.id,{input_tokens:t.input,output_tokens:t.output,cached_input_tokens:t.cached,reasoning_output_tokens:t.thoughts,total_tokens:t.total});
    for (const [i,c] of (m.toolCalls??[]).entries()) {
      const id=str(c.id)||m.id+'-'+i;
      tool(p,id,str(c.name)||'unknown',c.args);
      result(p,id,print(c.resultDisplay ?? textOf(c.result)) || undefined,
        new Map([['success','success'],['error','error'],['cancelled','cancelled'],['executing','running']]).get(c.status));
    }
  }
}

export async function parseAgent(entry,indexOnly) {
  const p = new RolloutParser({...entry,indexOnly});
  p.session.source=entry.source;
  if (entry.source==='gemini') await gemini(p,entry);
  else {
    const batch={calls:[],results:[]};
    const stream=createReadStream(entry.file,{encoding:'utf8'});
    try {
      for await (const line of createInterface({input:stream,crlfDelay:Infinity})) {
        p.line++;
        if (!line.trim()) continue;
        let row;
        try { row=JSON.parse(line); } catch { p.malformedLines++; continue; }
        if (!row) continue;
        if (entry.source==='claude') claude(p,row);
        else if (number(row.step_index)) antigravity(p,row,batch);
      }
      flush(p,batch);
    } finally { stream.destroy(); }
  }
  if (!p.session.updatedAt) throw Error('Unrecognized transcript');
  return p.finish();
}
