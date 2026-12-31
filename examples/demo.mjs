// A disposable local walkthrough. All requests, including cross-agent searches,
// use this temporary tree. Nothing is copied from the user's home directory.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createFixtureHome, lines, modernRecords, record, ROOT_ID, timeAt } from '../tests/fixtures.mjs';
import { SessionStore } from '../server/store.mjs';
import { startDashboard } from '../server/http.mjs';

export async function startDemo(language = 'en') {
  const zh = language === 'zh-CN';
  const demo = await createFixtureHome({child:false, empty:false, archived:false});
  try {
    const save = async (path, rows) => {
      const file = join(demo.home,path);
      await mkdir(join(file,'..'),{recursive:true});
      await writeFile(file,lines(rows));
    };
    const records = modernRecords();
    for (const {payload} of records) {
      if (payload.type === 'task_complete') payload.time_to_first_token_ms = 1100;
      if (payload.model) payload.model='demo-model';
      if (!zh) {
        if (payload.id === 'message-1') payload.content[0].text = 'Why did the build fail?';
        if (payload.id === 'answer-1') payload.content[0].text = 'The build failed because of a missing export.';
        if (payload.message) payload.message='Found the build error.';
      }
    }
    // Only record a command in the fixture. No commands from the transcript run.
    records.push(record('event_msg', {
      type:'item_completed',turn_id:'turn-2',started_at_ms:Date.parse(timeAt(15)),completed_at_ms:Date.parse(timeAt(16)),
      item:{type:'CommandExecution',id:'skill-read',command:['cat','/workspace/atlas/.agents/skills/debug-build/SKILL.md'],
        status:'completed',exit_code:0,aggregated_output:'Inspect compiler diagnostics first.'}
    },16),record('event_msg',{type:'task_complete',turn_id:'turn-2',started_at:timeAt(14),completed_at:timeAt(21),duration_ms:7000,time_to_first_token_ms:600},21));
    records.sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
    await writeFile(demo.filename(ROOT_ID),lines(records));
    await save('session_index.jsonl',[{id:ROOT_ID,thread_name:zh?'示例 · 排查构建失败':'Demo · Diagnose a failed build'}]);

    // One miniature transcript per other source. The fixed demonstration clock
    // keeps the date filters useful whenever someone clones this repository.
    const stamp = day => new Date(Date.UTC(2026,9,day,7,24)).toISOString();
    for (const [i,source] of ['antigravity','antigravity-cli'].entries()) {
      const created_at=stamp(18+i);
      await save('.gemini/'+source+'/brain/demo/.system_generated/logs/transcript.jsonl',[
        {type:'USER_INPUT',step_index:0,created_at,content:zh?'示例 · 检查依赖':'Demo · Check dependencies'},
        {type:'PLANNER_RESPONSE',step_index:1,created_at,model:'demo-model',input_tokens:2300+i*1560,cache_read_tokens:640,output_tokens:220,
          tool_calls:[{name:'read_file',args:{Path:'package.json'}}]},
        {type:'GENERIC',step_index:2,created_at,status:'DONE',content:'{"private":true}'}
      ]);
    }
    await save('.claude/projects/atlas/demo.jsonl',[
      {type:'user',timestamp:stamp(20),cwd:'/workspace/atlas',message:{content:zh?'示例 · 复查导出':'Demo · Review exports'}},
      {type:'assistant',timestamp:stamp(20),message:{id:'review',model:'demo-model',content:[{type:'tool_use',id:'read',name:'Read',input:{file_path:'src/index.js'}}],usage:{input_tokens:3260,cache_read_input_tokens:750,output_tokens:110}}},
      {type:'user',timestamp:stamp(20),message:{content:[{type:'tool_result',tool_use_id:'read',content:'export { main } from "./main.js";'}]}}
    ]);
    await save('.gemini/tmp/atlas/chats/session-demo.json',[{sessionId:'demo',messages:[
      {id:'ask',type:'user',timestamp:stamp(21),content:zh?'示例 · 规划测试':'Demo · Plan tests'},
      {id:'answer',type:'gemini',model:'demo-model',timestamp:stamp(21),content:zh?'先检查入口文件。':'Check the entry point first.',tokens:{input:1550,output:132,total:1682,cached:150}}
    ]}]);

    const store = new SessionStore({home:demo.home,agentHome:demo.home,timezone:'UTC',now:()=>new Date('2026-10-23T09:00:00Z')});
    const dashboard = await startDashboard(store);
    return {
      url:dashboard.url+'#session='+ROOT_ID,
      async close() { try { await dashboard.close(); } finally { await demo.cleanup(); } }
    };
  } catch (error) { await demo.cleanup(); throw error; }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const lang = process.argv[2] ?? Intl.DateTimeFormat().resolvedOptions().locale;
  const zh = /^zh/i.test(lang);
  const demo = await startDemo(zh?'zh-CN':'en');
  console.log(zh?'Agent 取景器 · 仅使用模拟会话':'Agent Viewfinder · Sample conversations only');
  console.log(demo.url);
  console.log(zh?'打开上方完整地址，点「1 次失败」。按 Ctrl+C 停止。':'Open the full link above and choose “1 failure”. Press Ctrl+C to stop.');
  const stop = async () => { await demo.close(); process.exit(0); };
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
}
