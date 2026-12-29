import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile,appendFile,mkdir,symlink,realpath,readFile } from 'node:fs/promises';
import path from 'node:path';
import { SessionStore } from '../server/store.mjs';
import { createToolHandler } from '../server/tools.mjs';
import { parseRolloutText } from '../server/parser.mjs';
import { createFixtureHome,lines,timeAt,ROOT_ID,record } from './fixtures.mjs';

async function setup(t) {
  const fixture=await createFixtureHome();
  t.after(fixture.cleanup);
  const home=await realpath(fixture.home);
  const store=new SessionStore({home,agentHome:home});
  const write=async (file,rows)=>{
    const target=path.join(home,file);
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,lines(rows));
    return target;
  };
  return {store,write,file:fixture.filename(ROOT_ID)};
}
const log=(source,id='sample')=>'.gemini/'+source+'/brain/'+id+'/.system_generated/logs/transcript';
const ag=[
  {type:'USER_INPUT',content:'<USER_REQUEST>Review</USER_REQUEST><ADDITIONAL_METADATA>hidden</ADDITIONAL_METADATA>'},
  {type:'PLANNER_RESPONSE',model:'gemini',thinking:'hidden',input_tokens:20,cache_read_tokens:80,output_tokens:12,tool_calls:[
    {name:'read_file',args:{Path:'/skills/build/SKILL.md'}},
    {name:'call_mcp_tool',args:{ServerName:'demo',ToolName:'test'}}]},
  {type:'GENERIC',content:'Created At: 2026-10-23T08:00:00Z\nCompleted At: 2026-10-23T08:00:02Z\nhello',status:'DONE'},
  {type:'GENERIC',content:'bad',status:'ERROR',exit_code:1},
].map((r,i)=>({...r,created_at:timeAt(i),step_index:i}));

test('Antigravity and CLI stay separate, prefer full logs, expose only explicit requests',async t=>{
  const {store,write}=await setup(t);
  await write(log('antigravity')+'.jsonl',ag.slice(0,1));
  await write(log('antigravity')+'_full.jsonl',ag);
  await write(log('antigravity-cli')+'.jsonl',ag);
  const call=createToolHandler(store);
  const defaults=await call('context_overview',{days:0});
  assert.equal(defaults.totalSessions,3);
  assert.equal(store.index.size,4);
  const o=await call('context_overview',{source:'all',days:0,sort:'errors'});
  assert.equal(o.totalSessions,5);
  assert.equal(o.breakdown.length,3);
  const {sessions}=await call('context_overview',{source:'antigravity',days:0});
  assert.equal(sessions[0].title,'Review');
  assert.equal(sessions[0].errorCount,1);
  assert.equal(sessions[0].skillReads,1);
  const d=await store.details(sessions[0].id);
  assert.equal(d.session.totals.total_tokens,112);
  assert.equal(d.calls[0].durationMs,2000);
  assert.equal(d.calls[1].name,'mcp__demo__test');
  assert.equal(d.calls[1].status,'error');
  assert.equal(d.responseSpeed,undefined);
  assert.ok(!JSON.stringify(await store.messages(d.session.id)).includes('hidden'));
  assert.equal((await store.trace(d.session.id,{call_id:d.calls[0].id})).call.output,'hello');
  await assert.rejects(call('context_overview',{source:'../../'}),/Invalid/);
});

test('incomplete Antigravity batches never guess a result or skill read',async t=>{
  const {store,write}=await setup(t);
  await write(log('antigravity')+'.jsonl',ag.slice(0,3));
  const d=await store.details('antigravity-sample');
  assert.ok(d.calls.every(c=>!c.hasOutput&&!c.status&&!c.skills));
  assert.equal((await store.messages(d.session.id,{kind:'tool_result'})).total,1);
});
test('external symlinks and unrelated artifacts are ignored',async t=>{
  const {store,write,file}=await setup(t);
  const wrong=await write(log('antigravity')+'.backup',ag);
  await symlink(file,wrong.replace('.backup','.jsonl'));
  await symlink(path.dirname(wrong),path.join(path.dirname(wrong),'chunks'));
  assert.deepEqual((await store.overview({source:'antigravity'})).sources,['codex']);
});
test('Claude Code counts cache reads and writes once per message and joins tool IDs',async t=>{
  const {store,write}=await setup(t);
  const m={id:'same',model:'opus',usage:{input_tokens:5,cache_read_input_tokens:20,cache_creation_input_tokens:10,output_tokens:9}};
  await write('.claude/projects/test/id.jsonl',[
    {type:'user',message:{content:'Test'}},
    {type:'assistant',message:{...m,content:[{type:'text',text:'checking'}]}},
    {type:'assistant',message:{...m,content:[{type:'tool_use',id:'abc',name:'Bash',input:{command:'npm test'}}]}},
    {type:'user',message:{content:[{type:'tool_result',tool_use_id:'abc',is_error:true,content:'failure'}]}}
  ].map((row,i)=>({...row,timestamp:timeAt(i)})));
  const d=await store.details('claude-id');
  assert.equal(d.usage.length,1);
  assert.equal(d.session.totals.total_tokens,44);
  assert.equal(d.turns.length,1);
  assert.equal(d.calls[0].status,'error');
});
test('Gemini CLI supports JSON and JSONL with patches and rewinds',async t=>{
  const {store,write}=await setup(t);
  const u={id:'u',type:'user',timestamp:timeAt(0),content:[{text:'Demo'}]};
  const a={id:'r',type:'gemini',timestamp:timeAt(1),tokens:{input:3,output:1,total:4},toolCalls:[{name:'read_file',args:{path:'a'},id:'tool'}]};
  await write('.gemini/tmp/a/chats/session-one.jsonl',[{sessionId:'one'},u,a,{$patch:{id:'r',toolCalls:[{id:'tool',status:'success'}]}},{...a,id:'gone'},{$rewindTo:'gone'}]);
  await write('.gemini/tmp/b/chats/session-two.json',[{sessionId:'two',messages:[u,a]}]);
  const o=await store.overview({source:'gemini',days:0});
  assert.equal(o.totals.total_tokens,8);
  const d=await store.details('gemini-one');
  assert.equal(d.calls[0].name,'read_file');
  assert.equal(d.calls[0].status,'success');
});
test('append checkpoints replay partial lines, tool completions, rewrites and truncation',async t=>{
  const {store,file}=await setup(t);
  const check=async()=>{
    await store.scan(true);
    const s=await store.get(ROOT_ID);
    const expected=parseRolloutText((await readFile(file,'utf8')).replace(/\n$/,''));
    assert.deepEqual({...s,title:expected.title},expected);
    const row=(await store.overview({days:0,search:ROOT_ID})).sessions[0];
    assert.deepEqual(row.composition,s.composition);
    assert.equal(row.callCount,s.calls.length);
    assert.equal(row.skillReads,(await store.details(ROOT_ID)).session.skillReads);
  };
  await check();
  const more=lines([record('response_item',{type:'function_call',call_id:'more',name:'read_file',arguments:{path:'/skills/extra/SKILL.md'}})]);
  await appendFile(file,more.slice(0,20));
  await check();
  await appendFile(file,more.slice(20)+lines([record('response_item',{type:'function_call_output',call_id:'more',output:'🌏'})]));
  await check();
  await writeFile(file,lines([record('session_meta',{id:ROOT_ID,forked_from_id:'parent'}),record('session_meta',{id:'parent'})]));
  await check();
  assert.equal((await store.get(ROOT_ID)).id,ROOT_ID);
});

test('switching sources keeps Codex as the default and sorting precedes pagination',async t=>{
  const {store,write}=await setup(t);
  await write(log('antigravity')+'.jsonl',ag);
  await write(log('antigravity-cli')+'.jsonl',ag.slice(0,1));
  const call=createToolHandler(store);
  const first=await call('context_overview',{source:'all',sort:'tokens',days:0,limit:1});
  assert.equal(first.sessions[0].id,ROOT_ID);
  const second=await call('context_overview',{source:'all',sort:'tokens',days:0,limit:1,offset:1});
  assert.equal(second.sessions[0].source,'antigravity');
  assert.equal((await call('context_dashboard',{source:'antigravity-cli'})).source,'antigravity-cli');
  assert.equal((await call('context_dashboard',{source:'antigravity'})).totalSessions,1);
  assert.equal((await call('context_dashboard',{})).source,'codex');
  assert.equal(store.cache.size,0);
  for (const slot of store.index.values()) {
    const row=await slot.value;
    assert.ok(!row.messages && row.calls.every(c=>!c.arguments&&!c.output));
  }
});
