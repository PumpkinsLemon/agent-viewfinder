import test from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from './demo.mjs';

for (const language of ['en', 'zh-CN']) {
  test('The README demo uses five sample sources and reproduces the walkthrough in '+language,async t=>{
    const demo = await startDemo(language);
    t.after(()=>demo.close());
    const url = new URL(demo.url);
    assert.equal(url.hostname,'127.0.0.1');
    const html=await fetch(url);
    assert.equal(html.status,200);
    assert.equal((await fetch(url.origin)).status,401);
    const call=async (name,args={})=>{
      const response=await fetch(new URL('/api/tool',url),{
        method:'POST',headers:{Authorization:'Bearer '+url.searchParams.get('token'),'Content-Type':'application/json'},
        body:JSON.stringify({name,arguments:args}),
      });
      assert.equal(response.status,200);
      return response.json();
    };
    const session_id = new URLSearchParams(url.hash.slice(1)).get('session');
    const summary=await call('context_overview',{source:'all',days:0});
    assert.equal(summary.totalSessions,5);
    assert.deepEqual(summary.sources,['codex','antigravity','antigravity-cli','claude','gemini']);
    assert.ok(summary.sessions.every(row=>row.title.startsWith(language==='en'?'Demo ·':'示例 ·')));
    const data=await call('context_session',{session_id});
    assert.equal(data.session.totals.total_tokens,2750);
    assert.equal(data.session.lastInputTokens/data.session.contextWindow,0.015);
    assert.equal(data.session.toolCount,4);
    assert.equal(data.session.errorCount,1);
    assert.deepEqual(data.turns.map(turn=>turn.durationMs),[12000,7000]);
    const failure=data.calls.find(c=>c.status==='error');
    const {call:detail}=await call('context_trace',{session_id,call_id:failure.id});
    assert.deepEqual(JSON.parse(detail.arguments),['npm','run','build']);
    assert.equal(detail.exitCode,1);
    assert.equal(detail.durationMs,3000);
    assert.match(detail.output,/Build failed: missing export/);
    const skill=data.calls.find(c=>c.skills?.includes('debug-build'));
    assert.equal(skill.outputTextTokens,5);
    assert.equal(data.usage.find(row=>row.id===skill.nextUsageId).total_tokens,1650);
  });
}
