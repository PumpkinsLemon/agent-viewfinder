import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { hostSession, hostSource, supportsUI, textSummary } from '../server/host.mjs';
import { SessionStore } from '../server/store.mjs';
import { TOOLS, createToolHandler } from '../server/tools.mjs';
import { lines,timeAt } from './fixtures.mjs';

const run=promisify(execFile);
const config=name=>({clientInfo:{name}});
const google={extensions:{'com.google.antigravity/ui':{entrypoints:['global','aux_pane']}}};

async function workspace(t) {
  const root=await realpath(await mkdtemp(join(tmpdir(),'viewfinder test-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const write=async (path,rows)=>{
    const file=join(root,path);
    await mkdir(join(file,'..'),{recursive:true});
    await writeFile(file,lines(rows));
  };
  const store=new SessionStore({home:join(root,'.codex'),agentHome:root});
  return {root,store,write};
}
const claude=[{type:'user',message:{content:'PRIVATE_MESSAGE'},timestamp:timeAt(1)},
  {type:'assistant',timestamp:timeAt(2),message:{model:'claude',content:[{type:'text',text:'OK'}],usage:{input_tokens:100,output_tokens:8}}}];
const ag=[{step_index:0,type:'USER_INPUT',created_at:timeAt(1),content:'Hello'},
  {step_index:1,type:'PLANNER_RESPONSE',created_at:timeAt(2),model:'Gemini',input_tokens:41,output_tokens:7}];
const pathFor=source=>'.gemini/'+source+'/brain/s1/.system_generated/logs/transcript.jsonl';

test('select host by capability, configured adapter or client name, never an unrelated thread',()=>{
  for(const [name,wanted] of [['Claude Code','claude'],['claude-ai','claude'],['Gemini CLI','gemini'],['Antigravity','antigravity'],['agy','antigravity-cli'],['Antigravity CLI','antigravity-cli'],['codex-desktop','codex'],['other','auto']]) {
    assert.equal(hostSource(config(name),'',{}),wanted);
  }
  assert.equal(hostSource({capabilities:google},'antigravity'),'antigravity');
  assert.equal(hostSource(config('language-server'),'antigravity'),'antigravity-cli');
  assert.equal(supportsUI({capabilities:google}),true);
  assert.equal(supportsUI(config('gemini-cli')),false);
  const env={CODEX_THREAD_ID:'other',CLAUDE_CODE_SESSION_ID:'session'};
  assert.equal(hostSession('claude',env),'claude-session');
  assert.equal(hostSession('antigravity',env),undefined);
  assert.equal(hostSession('claude',{CLAUDE_CODE_SESSION_ID:'../../other'}),undefined);
});
test('side panel, global dashboard and Codex thread coexist without new tools',()=>{
  const tool=name=>TOOLS.find(t=>t.name===name)._meta;
  assert.equal(tool('context_panel')['openai/ui'].entrypoints[0].type,'thread');
  assert.equal(tool('context_panel')['com.google.antigravity/ui'].entrypoints[0].type,'aux_pane');
  assert.equal(tool('context_dashboard')['com.google.antigravity/ui'].entrypoints[0].type,'global');
  assert.equal(TOOLS.length,7);
});
test('only Claude Code installed: autodiscovery, current ID, exact match, summary with no raw text',async t=>{
  const {root,store,write}=await workspace(t);
  await write('.claude/projects/repo/first.jsonl',claude);
  await write('.claude/projects/repo/second.jsonl',claude);
  const handler=createToolHandler(store,{preferredSource:'claude',currentSessionId:'claude-first'});
  const current=await handler('context_panel',{}, {thread_id:'wrong'});
  assert.equal(current.session.id,'claude-first');
  assert.equal((await handler('context_panel',{session_id:'claude-second'})).session.id,'claude-second');
  const overview=await handler('context_overview');
  assert.equal(overview.totalSessions,2);assert.deepEqual(overview.sources,['claude']);
  assert.match(textSummary(current,'en'),/108 tokens/);
  assert.match(textSummary(overview,'zh-CN'),/2 个会话/);
  assert.match(textSummary(current,'zh-CN'),/108 Token/);
  assert.doesNotMatch(textSummary(overview),/PRIVATE_MESSAGE/);
  const {stdout}=await run(process.execPath,[fileURLToPath(new URL('../cli.mjs',import.meta.url)),'summary'],{env:{HOME:root}});
  assert.equal(JSON.parse(stdout).source,'claude');
});
test('only Antigravity desktop or CLI: empty panel input resolves to a picker for that source',async t=>{
  for (const source of ['antigravity','antigravity-cli']) {
    const {store,write}=await workspace(t);
    await write(pathFor(source),ag);
    const handler=createToolHandler(store,{preferredSource:source});
    const p=await handler('context_panel',{},{thread_id:'other'});
    assert.equal(p.view,'overview');
    assert.equal(p.source,source); assert.deepEqual(p.sources,[source]);
    assert.equal(p.totals.total_tokens,48);
    assert.equal((await handler('context_session',{session_id:p.sessions[0].id})).session.source,source);
    assert.equal((await createToolHandler(store,{preferredSource:'auto'})('context_dashboard',{})).source,source);
  }
});
test('one host with several sources only parses the selected source until comparison is requested',async t=>{
  const {store,write}=await workspace(t);
  await write('.claude/projects/demo/a.jsonl',claude);
  await write(pathFor('antigravity'),ag);
  await write(pathFor('antigravity-cli'),ag);
  const handler=createToolHandler(store,{preferredSource:'antigravity'});
  const panel=await handler('context_panel',{});
  assert.equal(panel.totalSessions,1);
  assert.equal(store.cache.size,0);assert.equal(store.index.size,1);
  assert.equal((await handler('context_dashboard',{source:'all'})).totalSessions,3);
});
test('Gemini-only and empty profiles have no phantom Codex option',async t=>{
  const {store,write}=await workspace(t);
  const handler=createToolHandler(store,{preferredSource:'gemini'});
  assert.equal((await handler('context_panel',{})).totalSessions,0);
  await write('.gemini/tmp/demo/chats/session-demo.jsonl',[{sessionId:'test'},
    {id:'1',timestamp:timeAt(0),type:'user',content:'test'},{id:'2',timestamp:timeAt(1),type:'gemini',tokens:{total:9}}]);
  await store.scan(true);
  const overview=await handler('context_dashboard',{});
  assert.deepEqual(overview.sources,['gemini']);
  assert.equal(overview.totals.total_tokens,9);
});

test('real stdio subprocess identifies Claude Code and keeps the MCP summary small',async t=>{
  const {write,root}=await workspace(t);
  await write('.claude/projects/test/active.jsonl',claude);
  await write(pathFor('antigravity'),ag);
  const {spawnSync}=await import('node:child_process');
  const input=[['initialize',{clientInfo:{name:'Claude Code',version:'1'},capabilities:{},protocolVersion:'2025-11-25'}],
    ['tools/call',{name:'context_panel',arguments:{}}],['tools/call',{name:'context_overview',arguments:{}}]]
    .map(([method,params],i)=>JSON.stringify({jsonrpc:'2.0',id:i+1,method,params})).join('\n')+'\n';
  const child=spawnSync(process.execPath,[fileURLToPath(new URL('../server/index.mjs',import.meta.url))],{
    input,encoding:'utf8',env:{HOME:root,CLAUDE_CODE_SESSION_ID:'active',CODEX_THREAD_ID:'wrong',AGENT_VIEWFINDER_HOST:'claude'}
  });
  assert.equal(child.status,0,child.stderr);
  const results=Object.fromEntries(child.stdout.trim().split('\n').map(line=>{const r=JSON.parse(line);return [r.id,r.result]}));
  assert.equal(results[2].structuredContent.session.id,'claude-active');
  assert.match(results[2].content[0].text,/Claude Code/);
  assert.equal(results[2].structuredContent.calls,undefined);
  assert.equal(results[3].structuredContent.totalSessions,1);
  assert.equal(results[3].structuredContent.source,'claude');
});
