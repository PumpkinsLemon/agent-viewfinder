import { strict as assert } from 'node:assert';
import { readFile, access, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { root } from './files.mjs';

const folder = resolve(process.argv[2] || join(root,'dist','agent-viewfinder'));
const json = async file => JSON.parse(await readFile(join(folder,file),'utf8'));
const data = await mkdtemp(join(tmpdir(),'viewfinder-universal-'));
assert.notEqual(data,homedir());
const time = new Date().toISOString();
const write = async (file,rows)=>{
  const filename = join(data,file);
  await mkdir(join(filename,'..'),{recursive:true});
  await writeFile(filename,rows.map(row=>JSON.stringify(row)).join('\n')+'\n');
};
try {
  const thread='00000000-0000-4000-8000-000000000001';
  await write('.codex/sessions/rollout-'+thread+'.jsonl',[
    {timestamp:time,type:'session_meta',payload:{id:thread}},
    {timestamp:time,type:'token_usage_record',payload:{usage:{total_tokens:11}}},
  ]);
  for (const source of ['antigravity','antigravity-cli']) {
    await write('.gemini/'+source+'/brain/test/.system_generated/logs/transcript.jsonl',[
      {created_at:time,type:'USER_INPUT',step_index:0,content:'Check'},
      {created_at:time,type:'PLANNER_RESPONSE',step_index:1,input_tokens:source==='antigravity'?15:17,output_tokens:2}
    ]);
  }
  await write('.claude/projects/test/demo.jsonl',[
    {timestamp:time,type:'assistant',message:{id:'answer',usage:{input_tokens:20,output_tokens:3},content:'Done'}},
  ]);
  await write('.gemini/tmp/test/chats/session-demo.json',[
    {sessionId:'test',messages:[{timestamp:time,type:'gemini',id:'1',content:'Done',tokens:{total:29}}]},
  ]);
  const codex = await json('.codex-plugin/plugin.json');
  const ag = await json('.antigravity-plugin/plugin.json');
  const gemini = await json('gemini-extension.json');
  const cc = await json('.claude-plugin/plugin.json');
  const pkg = await json('package.json');
  const codexServer=(await json(codex.mcpServers)).mcpServers[codex.name];
  const agServer=(await json('mcp_config.json')).mcpServers.viewfinder;
  for (const m of [codex,ag,gemini,cc]) assert.equal(m.version,pkg.version);
  await access(join(folder,'skills/context/SKILL.md'));
  await access(join(folder,ag.logo));
  for (const [source,config,variable,client,tokens] of [
    ['codex',codexServer,'PLUGIN_ROOT','Codex',11],
    ['claude',cc.mcpServers.viewfinder,'CLAUDE_PLUGIN_ROOT','Claude Code',23],
    ['antigravity',agServer,'PLUGIN_ROOT','Antigravity',17],
    ['antigravity-cli',agServer,'PLUGIN_ROOT','agy',19],
    ['gemini',gemini.mcpServers.viewfinder,'extensionPath','gemini-cli',29],
  ]) {
    assert.equal(config.command,'node');
    const args=config.args.map(arg=>arg.replace('${'+variable+'}',folder));
    assert.deepEqual(args,[join(folder,'server/index.mjs')]);
    const capabilities=source==='antigravity'?{extensions:{'com.google.antigravity/ui':{entrypoints:['global','aux_pane']}}}:{};
    const requests=[
      ['initialize',{protocolVersion:'2025-11-25',capabilities,clientInfo:{name:client,version:'1'}}],
      ['tools/list',{}],['tools/call',{name:'context_panel',arguments:{}}],
      ['tools/call',{name:'context_overview',arguments:{}}],
      ['tools/call',{name:'context_dashboard',arguments:{source:'all'}}],
    ];
    const input=requests.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n';
    const proc=spawnSync(process.execPath,args,{env:{HOME:data,USERPROFILE:data,CODEX_THREAD_ID:thread,CLAUDE_CODE_SESSION_ID:'demo',...config.env},cwd:data,input,encoding:'utf8',timeout:12000});
    assert.equal(proc.status,0,proc.stderr);
    const responses=Object.fromEntries(proc.stdout.trim().split('\n').map(line=>{const r=JSON.parse(line);assert.ok(r.result&&!r.result.isError,line.slice(0,150));return [r.id,r.result]}));
    assert.equal(responses[0].serverInfo.version,pkg.version);
    assert.equal(responses[1].tools.length,7);
    const panel=responses[2].structuredContent;
    assert.equal(panel.session?.source ?? panel.source,source);
    assert.equal(panel.view,['codex','claude'].includes(source)?'session':'overview');
    assert.equal(responses[3].structuredContent.totals.total_tokens,tokens);
    assert.equal(responses[4].structuredContent.totalSessions,5);
    console.log(client,source,panel.view,tokens+' tokens, comparison OK');
  }
} finally {await rm(data,{recursive:true,force:true});}
