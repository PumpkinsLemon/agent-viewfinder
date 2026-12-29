// Optional browser QA. Use a local Playwright installation or point
// CONTEXT_PLAYWRIGHT_MODULE to its index.mjs and CONTEXT_CHROME_BIN to Chrome.
// Also produces both localized README previews in artifacts/preview-*.png.
import assert from 'node:assert/strict';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFixtureHome, ROOT_ID, EMPTY_ID, record, lines, timeAt } from './fixtures.mjs';
import { SessionStore } from '../server/store.mjs';
import { startDashboard } from '../server/http.mjs';
import { createToolHandler } from '../server/tools.mjs';
import { APP_NAME, APP_NAME_ZH, VERSION } from '../server/identity.mjs';
import { appDocument } from '../server/view.mjs';

const { chromium } = await import(process.env.CONTEXT_PLAYWRIGHT_MODULE || 'playwright');
const fixture = await createFixtureHome();
// Fit both previews in one viewport so the fixed sidebar reaches the bottom.
const desktop = { width: 1440, height: 1260 };
const timezoneId = 'Asia/Shanghai';
const mobile = { width: 375, height: 812 };
const narrow = { width: 320, height: 680 };
const tablet = { width: 768, height: 1024 };
const errors = [];
const session = id => `[data-action="open-session"][data-id="${id}"]`;
const call = id => `[data-action="expand-call"][data-id="${id}"]`;
const tab = (scope, id) => scope.locator(`[data-tab="${id}"]:visible`).first().click();
const home = page => page.getByRole('button', { name: 'Agent 取景器 首页' }).first().click();
const waitCount = (page, selector, count) => page.waitForFunction(
  ([selector, count]) => document.querySelectorAll(selector).length === count, [selector, count],
);
const ink = scope => scope.locator('body').evaluate(el => getComputedStyle(el).color);
const screenshot = (page, name, prefix = 'qa') => page.screenshot({
  path: fileURLToPath(new URL(`../artifacts/${prefix}-${name}.png`, import.meta.url)),
  fullPage: true, animations: 'disabled',
});

async function newPage(locale) {
  const page = await browser.newPage({ locale, timezoneId, viewport: desktop, colorScheme: 'light' });
  page.setDefaultTimeout(8_000);
  page.on('pageerror', error => errors.push(error.message));
  return page;
}

async function checkLanguage(scope, lang, preference = 'auto') {
  await scope.locator(`html[lang="${lang}"]`).waitFor({ state: 'attached' });
  const brand = lang === 'en' ? APP_NAME : APP_NAME_ZH;
  assert.equal(await scope.locator('title').textContent(), brand);
  assert.equal(await scope.locator('.brand').textContent().then(s=>s.trim()), brand);
  assert.equal(await scope.locator('.compact-home').getAttribute('aria-label'), brand + (lang==='en' ? ' home' : ' 首页'));
  const picker = scope.getByRole('combobox', { name: lang === 'en' ? 'Language' : '语言', exact: true });
  assert.equal(await picker.inputValue(), preference);
  assert.deepEqual(await picker.locator('option').evaluateAll(opts => opts.map(o => o.value).sort()), ['auto', 'en', 'zh-CN']);
}

async function preview(page, lang, title) {
  await page.getByRole('heading', { name: title, exact: true }).waitFor();
  await page.locator('.skills .skill-row').waitFor();
  await page.locator('.plot-area svg path').first().waitFor({ state: 'attached' });
  await page.mouse.move(1, 1);
  await page.evaluate(() => document.fonts.ready);
  await checkLanguage(page, lang);
  await checkWidth(page, `${lang} desktop`);
  assert.equal(await page.locator('.tip:visible, dialog:visible, :focus-visible').count(), 0);
  if (lang === 'en') assert.doesNotMatch(await page.locator('main, .sidebar').allInnerTexts().then(t => t.join(' ')), /\p{Script=Han}/u);
  await screenshot(page, lang, 'preview');
}

async function checkWidth(scope, name) {
  const [actual, width] = await scope.locator('html').evaluate(el => [
    Math.max(el.scrollWidth, el.ownerDocument.body.scrollWidth), el.clientWidth,
  ]);
  assert.ok(actual <= width + 1, `${name} overflows horizontally (${actual} > ${width})`);
  const clipped = await scope.locator('.toolbar').evaluate(bar => {
    const { left, right } = bar.getBoundingClientRect();
    return [...bar.querySelectorAll('button, #language, #source-filter')].filter(el => {
      const box = el.getBoundingClientRect();
      return box.width && (box.left < left - 1 || box.right > right + 1);
    }).map(el => el.id || el.dataset.action);
  });
  assert.deepEqual(clipped, [], `${name} clips toolbar controls: ${clipped}`);
}

// Only the first two turns have complete samples. The third has a tool call
// but no reported timing, and the interrupted fourth turn must not skew results.
function speedRecords(id) {
  const event = (at, type, turn_id, fields) => record('event_msg', { type, turn_id, ...fields }, at);
  const answer = (turn, start, end, tokens) => event(end, 'item_completed', turn, {
    thread_id: id, started_at_ms: Date.parse(timeAt(start)), completed_at_ms: Date.parse(timeAt(end)),
    content_token_count: tokens, item: { type: 'AgentMessage', id: `answer-${turn}`, phase: 'final_answer' },
  });
  return [
    record('session_meta', { id, cwd: '/workspace/atlas' }),
    event(1, 'task_started', 'turn-1'),
    record('turn_context', { turn_id: 'turn-1', model: 'recorded-model' }, 1),
    answer('turn-1', 5, 7, 72),
    event(8, 'task_complete', 'turn-1', { time_to_first_token_ms: 2000, duration_ms: 7000 }),
    event(9, 'task_started', 'turn-2'),
    record('response_item', { type: 'function_call', call_id: 'slow-read', name: 'read_file', arguments: '{"path":"src/main.js"}' }, 14),
    record('response_item', { type: 'function_call_output', call_id: 'slow-read', output: 'export default build;' }, 15),
    answer('turn-2', 16, 20, 96),
    event(21, 'task_complete', 'turn-2', { time_to_first_token_ms: 4000, duration_ms: 12000 }),
    event(22, 'task_started', 'turn-3'),
    record('response_item', { type: 'function_call', call_id: 'other-read', name: 'inspect', arguments: '{}' }, 23),
    record('response_item', { type: 'function_call_output', call_id: 'other-read', output: 'Done' }, 24),
    event(25, 'task_complete', 'turn-3'),
    event(26, 'task_started', 'turn-4'),
    event(39, 'turn_aborted', 'turn-4', { time_to_first_token_ms: 8000, duration_ms: 13000 }),
  ];
}

async function checkSpeed(store, id, lang) {
  const zh = lang === 'zh-CN';
  const title = zh ? '排查构建耗时' : 'Investigate a slow build';
  await appendFile(join(fixture.home, 'session_index.jsonl'), lines([{ id, thread_name: title }]));
  await store.scan(true);
  const page = await newPage(zh ? 'zh-CN' : 'en-US');
  await page.setViewportSize({ width: desktop.width, height: 820 });
  await page.goto(`${dashboard.url}#session=${id}`);
  await page.getByRole('heading', { name: title, exact: true }).waitFor();
  await checkLanguage(page, lang);
  const speed = page.locator('.turns details.speed');
  const summary = speed.locator('summary');
  assert.match(await summary.innerText(), zh ? /响应速度/ : /Response speed/);
  if (zh) await summary.click();
  else await page.locator('.session-meta button[data-action="show-speed"]').click();
  const metric = key => speed.locator(`.speed-metrics button[data-speed="${key}"]`);
  const rows = speed.locator('.speed-rows .speed-row');
  const samples = async (key, median, expected) => {
    await rows.first().waitFor();
    assert.equal(await metric(key).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await rows.locator('b').allInnerTexts(), expected);
    assert.deepEqual(await speed.locator('.speed-stats b').allInnerTexts(), [median, zh ? '第 2 轮' : 'Turn 2']);
    assert.ok(await speed.locator('.speed-rows').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  };
  assert.match(await speed.locator('.speed-coverage').innerText(), zh ? /已完成 3 轮，2 轮有记录/ : /2 of 3 completed turns/);
  assert.match(await metric('ttft').innerText(), zh ? /首个 Token/ : /First token/);
  assert.match(await metric('rate').innerText(), zh ? /输出速度/ : /Output speed/);
  assert.match(await metric('duration').innerText(), zh ? /整轮耗时/ : /Turn duration/);
  await samples('ttft', '3.00 s', ['2.00 s', '4.00 s']);
  await page.mouse.move(1, 1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot(page, `speed-${lang}`);
  for (const viewport of [tablet, mobile, narrow]) {
    await page.setViewportSize(viewport);
    await rows.first().waitFor();
    await checkWidth(page, `${lang} response speed at ${viewport.width}`);
  }
  await metric('rate').click();
  const rate = n => n + (zh ? ' Token/秒' : ' tokens/s');
  await samples('rate', rate(30), [rate(36), rate(24)]);
  await checkWidth(page, `${lang} output speed at 320`);
  await metric('duration').click();
  await samples('duration', '9.50 s', ['7.00 s', '12.00 s']);
  await checkWidth(page, `${lang} turn duration at 320`);
  await metric('ttft').click();
  await speed.locator('button.speed-row').click();
  assert.equal(await page.locator('#trace-turn').inputValue(), 'turn-2');
  await waitCount(page, '.trace-row', 1);
  assert.ok(await page.locator(call('slow-read')).isVisible());
  await page.close();
}

let dashboard, browser;
try {
  // The skill read is a native command record. Neither this nor the hostile
  // markup below reads files or sends a command to a real shell.
  await appendFile(fixture.filename(ROOT_ID), lines([
    record('event_msg', {
      type: 'item_completed', turn_id: 'turn-2',
      started_at_ms: Date.parse(timeAt(15)), completed_at_ms: Date.parse(timeAt(16)),
      item: {
        type: 'CommandExecution', id: 'skill-read', command: ['/bin/zsh', '-lc', 'cat /workspace/atlas/.agents/skills/debug-build/SKILL.md'],
        status: 'completed', exit_code: 0, aggregated_output: 'Inspect compiler diagnostics first.',
      },
    }, 20),
    record('response_item', {
      type: 'message', id: 'untrusted-markup', role: 'assistant',
      content: [{ text: '<img src=x onerror="window.__injected=true">' }],
    }, 21),
  ]));
  const store = new SessionStore({ home: fixture.home, agentHome: fixture.home, timezone: timezoneId, now: () => new Date('2026-10-23T09:00:00Z') });
  dashboard = await startDashboard(store);
  browser = await chromium.launch({ headless: true, ...(process.env.CONTEXT_CHROME_BIN ? { executablePath: process.env.CONTEXT_CHROME_BIN } : {}) });
  const page = await newPage('zh-CN');
  await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
  await page.goto(dashboard.url);
  await waitCount(page, '.session-card', 3);
  await checkLanguage(page, 'zh-CN');
  assert.match(await page.locator('.stats').first().innerText(), /2,?750/);
  assert.equal(await page.locator('[data-action="theme"]').count(), 0);
  const lightInk = await ink(page);
  await screenshot(page, 'overview-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await screenshot(page, 'overview-dark');
  const darkInk = await ink(page);
  assert.notEqual(darkInk, lightInk, 'Browser did not respond to a system appearance change');

  await page.locator('#session-search').fill('构建诊断');
  await waitCount(page, '.session-card', 1);
  await page.locator(session(ROOT_ID)).first().waitFor();
  await page.locator('#session-search').fill('');
  await waitCount(page, '.session-card', 3);
  await page.locator(session(ROOT_ID)).first().click();
  await page.locator('.session-meta').first().waitFor();
  await page.locator('[data-action="skill"]').first().waitFor();
  await screenshot(page, 'session-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await screenshot(page, 'session-light');
  await preview(page, 'zh-CN', '构建诊断');
  await tab(page, 'resources');
  await page.getByText('src/main.js', { exact: false }).first().waitFor();
  await page.getByText(/Inspector|检查导出/).first().waitFor();
  await tab(page, 'trace');
  await page.locator(call('call-b')).click();
  await page.locator('.trace-detail pre').filter({ hasText: 'Build failed: missing export' }).waitFor();
  assert.match(await page.locator('.trace-detail').first().innerText(), /exit\s*1|退出码\D*1/i);
  await page.locator('#trace-status').selectOption('error');
  await waitCount(page, '.trace-row', 1);
  assert.ok(await page.locator(call('call-b')).isVisible());
  await page.locator('#trace-status').selectOption('');
  await page.locator(call('skill-read')).waitFor();
  await page.locator('#trace-search').fill('exec_command');
  await page.locator(call('call-d')).waitFor({ state: 'hidden' });
  await page.locator(call('skill-read')).waitFor();
  await page.locator('#trace-search').fill('');
  await page.locator(call('call-d')).waitFor();

  await tab(page, 'overview');
  await page.locator('.stat[data-action="info"]').click();
  const info = page.getByRole('dialog', { name: '会话信息' });
  await info.waitFor();
  assert.ok((await info.innerText()).includes(ROOT_ID));
  await page.keyboard.press('Escape');
  await info.waitFor({ state: 'hidden' });

  const plot = page.locator('.plot-area');
  await plot.press('Home');
  assert.equal(await plot.getAttribute('aria-valuenow'), '1');
  await plot.press('ArrowRight');
  assert.equal(await plot.getAttribute('aria-valuenow'), '2');
  await plot.press('Enter');
  const readout = page.locator('.readout');
  const selected = await readout.innerText();
  assert.match(selected, /请求 #2\b/);
  await page.locator('#language').selectOption('en');
  await checkLanguage(page, 'en', 'en');
  assert.equal(await page.locator('h1').innerText(), '构建诊断', 'A language change must preserve the original session title');
  assert.match(await readout.innerText(), /Request #2\b/);
  await readout.getByRole('button', { name: 'View calls in this turn' }).waitFor();
  await page.locator('#language').selectOption('auto');
  await checkLanguage(page, 'zh-CN');
  assert.equal(await readout.innerText(), selected);
  await page.locator('[data-action="metric"][data-key="output_tokens"]').click();
  await page.locator('.plotbox[data-metric="output_tokens"]').waitFor();
  assert.equal(await readout.innerText(), selected);
  await readout.locator('[data-action="trace-turn"]').click();
  assert.equal(await page.locator('#trace-turn').inputValue(), 'turn-2');
  await waitCount(page, '.trace-row', 2);
  assert.ok(await page.locator(call('call-d')).isVisible());
  assert.ok(await page.locator(call('skill-read')).isVisible());

  await tab(page, 'overview');
  await page.locator('[data-action="errors"]').click();
  await waitCount(page, '.trace-row', 1);
  assert.equal(await page.locator('#trace-status').inputValue(), 'error');
  assert.equal(await page.locator(call('call-b')).getAttribute('aria-expanded'), 'true');
  await page.locator('.trace-detail pre').filter({ hasText: 'Build failed: missing export' }).waitFor();
  await page.locator('#language').selectOption('en');
  await checkLanguage(page, 'en', 'en');
  assert.equal(await page.locator('#trace-status').inputValue(), 'error');
  assert.equal(await page.locator(call('call-b')).getAttribute('aria-expanded'), 'true');
  await page.locator('.trace-detail pre').filter({ hasText: 'Build failed: missing export' }).waitFor();
  await page.locator('#language').selectOption('auto');

  // Start with a fresh deep link so previous trace selections cannot supply
  // the drill-down result, even if the list keeps state between tabs.
  assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('session'), ROOT_ID);
  await page.reload();
  await page.locator('[data-action="skill"]:visible').first().click();
  await page.locator('.trace-detail pre').filter({ hasText: 'debug-build/SKILL.md' }).waitFor();
  await waitCount(page, '.trace-row', 1);
  await screenshot(page, 'skill');
  assert.match(await page.locator('.impact').innerText(), /单独读取技能文件/);
  assert.match(await page.locator('.impact').innerText(), /o200k_base/);
  assert.match(await page.locator('.impact').innerText(), /同轮下一次请求 #2/);
  await page.locator('.impact [data-action=request]').click();
  assert.match(await page.locator('.readout').innerText(), /请求 #2/);
  await tab(page,'trace');
  for (const viewport of [mobile, narrow, tablet]) {
    await page.setViewportSize(viewport);
    await checkWidth(page, `Trace at ${viewport.width}`);
    if (viewport.width === mobile.width) await screenshot(page, 'mobile-trace');
  }
  await page.setViewportSize(mobile);
  await tab(page, 'messages');
  await page.locator('.message').first().waitFor();
  await page.locator('#message-search').fill('onerror');
  await waitCount(page, '.message', 1);
  await page.locator('.message summary').click();
  assert.match(await page.locator('.message-body').innerText(), /<img src=x/);
  assert.equal(await page.evaluate(() => window.__injected), undefined);
  await checkWidth(page, 'Mobile transcript');
  await tab(page, 'overview');
  await page.locator('[data-action="skill"]').first().waitFor();
  await checkWidth(page, 'Mobile session');
  await screenshot(page, 'mobile-session');
  await page.setViewportSize(desktop);
  await home(page);
  await page.locator(session(EMPTY_ID)).first().click();
  await page.locator('.session-meta').first().waitFor();
  assert.equal(await page.locator('.window-card').count(), 0);
  assert.equal(await page.locator('.trace-row, [data-action="skill"]').count(), 0);
  assert.equal(await ink(page), lightInk);
  await screenshot(page, 'empty');

  const totalOnlyId = '00000000-0000-4000-8000-000000000005';
  await writeFile(fixture.filename(totalOnlyId), lines([
    record('session_meta', { id: totalOnlyId, cwd: '/workspace/total-only' }),
    record('token_usage_record', { response_id: 'total-only-1', thread_id: totalOnlyId, usage: { total_tokens: 200 }, thread_token_usage: { total_tokens: 200 } }, 22),
  ]));
  await store.scan(true);
  await home(page);
  await page.locator('#project-filter option[value="/workspace/total-only"]').waitFor({ state: 'attached' });
  await page.locator('#project-filter').selectOption('/workspace/total-only');
  await waitCount(page, '.session-card', 1);
  await page.locator(session(totalOnlyId)).first().waitFor();
  assert.match(await page.locator('.stats').first().innerText(), /200/);
  assert.doesNotMatch(await page.locator('.stats, .legend').allInnerTexts().then(v => v.join(' ')), /输入|输出|缓存/);
  await page.close();

  // Exercise the actual postMessage resource without the HTTP renderer.
  const host = await newPage('en-US');
  const updateHost = params => host.evaluate(params => document.querySelector('#view').contentWindow.postMessage({
    jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params,
  }, '*'), params);
  const callTool = createToolHandler(store);
  const proxied = [];
  await host.exposeFunction('callLocalTool', async (name, args, metadata) => {
    proxied.push(name);
    return callTool(name, args, metadata);
  });
  const { html } = await appDocument();
  // An opaque app origin denies localStorage. Manual selection should still
  // work until the panel closes and win over further host locale changes.
  await host.setContent('<style>body{margin:0}</style><iframe id="view" style="border:0;width:100%;height:950px"></iframe>');
  await host.evaluate(({ html, sessionId }) => {
    const frame = document.getElementById('view');
    window.addEventListener('message', async event => {
      if (event.source !== frame.contentWindow) return;
      const message = event.data;
      const reply = result => frame.contentWindow.postMessage({ jsonrpc: '2.0', id: message.id, result }, '*');
      if (message.method === 'ui/initialize') {
        window.initialAppInfo = message.params.appInfo;
        reply({ protocolVersion: '2026-01-26', hostInfo: { name: 'Codex Desktop', version: '26.1022.11436' }, hostCapabilities: { serverTools: {} }, hostContext: { theme: 'dark', locale: 'zh-CN' } });
      } else if (message.method === 'ui/notifications/initialized') {
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: {} } }, '*');
        const data = await window.callLocalTool('context_panel', {}, { 'openai/threadId': sessionId });
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { content: [], structuredContent: data } }, '*');
      } else if (message.method === 'tools/call') {
        const data = await window.callLocalTool(message.params.name, message.params.arguments);
        reply({ content: [], structuredContent: data });
      }
    });
    frame.srcdoc = html;
  }, { html, sessionId: ROOT_ID });
  const view = host.frameLocator('#view');
  await view.locator('.session-meta').first().waitFor();
  assert.deepEqual(await host.evaluate(()=>window.initialAppInfo), {name:APP_NAME,version:VERSION});
  assert.equal(await view.locator('html').evaluate(() => {
    try { return localStorage.length; } catch (error) { return error.name; }
  }), 'SecurityError');
  await view.getByText('构建诊断', { exact: false }).first().waitFor();
  await checkLanguage(view, 'zh-CN');
  assert.equal(await ink(view), darkInk, 'MCP host appearance should override browser preference');
  assert.equal(proxied.filter(name => name === 'context_panel').length, 1);
  assert.equal(proxied.includes('context_overview'), false, 'Thread opening must not query unrelated sessions');
  await screenshot(host, 'mcp-dark');
  await updateHost({ locale: 'en-GB' });
  await checkLanguage(view, 'en');
  await host.setViewportSize(narrow);
  await checkWidth(view, 'English MCP session at 320');
  await view.locator('#language').selectOption('zh-CN');
  await updateHost({ theme: 'light', locale: 'fr-FR' });
  await view.locator('html[data-theme="light"]').waitFor({ state: 'attached' });
  await checkLanguage(view, 'zh-CN', 'zh-CN');
  await checkWidth(view, 'Chinese MCP session at 320');
  await view.locator('#language').selectOption('auto');
  await checkLanguage(view, 'en');
  await updateHost({ locale: 'zh-Hans' });
  await checkLanguage(view, 'zh-CN');
  await host.setViewportSize({ width: 420, height: 980 });
  await view.locator('.skills .skill-row').waitFor();
  const positions = await view.locator('.skills, .plotbox').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().top));
  assert.equal(positions.length,2);
  assert.ok(positions[0]<positions[1], 'In a narrow panel skill reads precede the trend');
  await view.getByRole('button', { name: '刷新数据' }).first().click();
  await tab(view, 'trace');
  await view.locator(call('call-b')).click();
  await view.locator('.trace-detail pre').filter({ hasText: 'Build failed: missing export' }).waitFor();
  await checkWidth(view, 'MCP narrow panel');
  assert.equal(await ink(view), lightInk);
  assert.ok(proxied.includes('context_session'));
  assert.ok(proxied.includes('context_trace'));
  await screenshot(host, 'mcp-light');
  await host.setViewportSize(narrow);
  await view.locator('.compact-home').click();
  await view.locator('#session-search').waitFor();
  await view.locator('[data-action="bound"]').waitFor();
  await checkWidth(view, 'Chinese MCP overview at 320');
  await updateHost({ locale: 'en-US' });
  await checkLanguage(view, 'en');
  await checkWidth(view, 'English MCP overview at 320');
  await view.locator('[data-action="bound"]').click();
  await view.getByRole('heading', { name: '构建诊断', exact: true }).waitFor();
  await host.close();

  // Use the same synthetic session and a localized fixture title for the
  // English README. Real session titles and message contents are user data.
  const title = 'Diagnose a failed build';
  await appendFile(join(fixture.home, 'session_index.jsonl'), lines([{ id: ROOT_ID, thread_name: title }]));
  await store.scan(true);
  const english = await newPage('en-US');
  await english.goto(`${dashboard.url}#session=${ROOT_ID}`);
  await preview(english, 'en', title);
  assert.match(await english.locator('.trend h2').innerText(), /^Token usage/);
  assert.match(await english.locator('.side-turn').first().innerText(), /Turn 1/);
  const language = english.locator('#language');
  await language.selectOption('zh-CN');
  await english.reload();
  await checkLanguage(english, 'zh-CN', 'zh-CN');
  assert.equal(await english.locator('h1').innerText(), title);
  await language.selectOption('auto');
  await english.reload();
  await checkLanguage(english, 'en');
  await english.locator('.skills .skill-row').waitFor();
  for (const viewport of [tablet, mobile, narrow]) {
    await english.setViewportSize(viewport);
    await checkWidth(english, `English session at ${viewport.width}`);
    if (viewport.width === mobile.width) await screenshot(english, 'mobile-en');
  }
  await tab(english, 'trace');
  await english.locator(call('call-b')).click();
  await english.locator('.trace-detail pre').filter({ hasText: 'Build failed: missing export' }).waitFor();
  await checkWidth(english, 'English trace at 320');

  // A completed turn with only event timestamps has no reported samples.
  const untimedId = '00000000-0000-4000-8000-000000000007';
  await writeFile(fixture.filename(untimedId), lines([
    record('session_meta', { id: untimedId, cwd: '/workspace/atlas' }),
    record('event_msg', { type: 'task_started', turn_id: 'untimed' }, 1),
    record('event_msg', { type: 'task_complete', turn_id: 'untimed' }, 8),
  ]));
  await store.scan(true);
  await english.goto(`${dashboard.url}#session=${untimedId}`);
  await english.reload(); // Session deep links are read on startup.
  await english.locator('.turns').waitFor();
  assert.equal(await english.locator('.speed, [data-action="show-speed"]').count(), 0);
  await english.close();

  const timedId = '00000000-0000-4000-8000-000000000006';
  await writeFile(fixture.filename(timedId), lines(speedRecords(timedId)));
  await checkSpeed(store, timedId, 'en');
  await checkSpeed(store, timedId, 'zh-CN');
  const logs = join(fixture.home,'.gemini','antigravity','brain','demo','.system_generated','logs');
  await mkdir(logs,{recursive:true});
  await writeFile(join(logs,'transcript.jsonl'),lines([
    {step_index:0,type:'USER_INPUT',created_at:timeAt(1),content:'Check the build'},
    {step_index:1,type:'PLANNER_RESPONSE',created_at:timeAt(2),input_tokens:5000,cache_read_tokens:750,output_tokens:180,model:'Gemini',tool_calls:[{name:'run_command',args:{CommandLine:'npm test'}}]},
    {step_index:2,type:'GENERIC',created_at:timeAt(3),status:'ERROR',content:'Created At: 2026-10-23T08:00:02Z\nCompleted At: 2026-10-23T08:00:05Z\nTest failure'},
  ]));
  await store.scan(true);
  assert.ok(store.sources.includes('antigravity'));
  for (const lang of ['zh-CN','en']) {
    const panel=await newPage(lang);
    await panel.setViewportSize(narrow);
    await panel.goto(dashboard.url);
    await panel.locator('#source-filter').selectOption('all');
    await panel.locator('.comparison').waitFor();
    await checkWidth(panel,'Agent comparison');
    await panel.locator('#session-sort').selectOption('tokens');
    await panel.locator('.session-card[data-id="antigravity-demo"]').waitFor();
    await panel.locator('.comparison [data-id="antigravity"]').click();
    await waitCount(panel,'.session-card',1);
    await panel.locator('.session-card').click();
    await panel.locator('.session-summary').waitFor();
    await checkWidth(panel,'Antigravity details');
    await panel.locator('.slow-tools summary').click();
    await panel.locator('[data-action="slow-call"]').click();
    await panel.locator('.payload').last().waitFor();
    assert.match(await panel.locator('.payload').last().innerText(),/Test failure/);
    await panel.locator('#source-filter').selectOption('codex');
    await panel.locator('#project-filter').waitFor();
    await panel.close();
  }
  await checkAntigravity(store);
  await previewAgents();
  assert.deepEqual(errors, []);
  console.log('Browser QA passed: Agent Viewfinder identity, agent comparison, localized previews, language selection and persistence, session navigation, response speed, skill reads, trace filters, message safety, sparse data, responsive layouts, OS and MCP locale and theme changes, MCP handshake and tool proxy.');
} finally {
  await browser?.close();
  await dashboard?.close();
  await fixture.cleanup();
}

// Generate both guides from the same private, synthetic seven-day workspace.
// Only the toolbar and aggregate data are in frame. No real transcripts are used.
async function previewAgents() {
  const demo = await createFixtureHome({child:false,empty:false,archived:false});
  let service;
  try {
    const save = async (dir,file,rows) => {
      const folder = join(demo.home,dir);
      await mkdir(folder,{recursive:true});
      await writeFile(join(folder,file),lines(rows));
    };
    const timestamp = i => new Date(Date.UTC(2026,9,17+i,7,24)).toISOString();
    const usage = [4120,1860,5980,3520,7250,5260,4360];
    for (const [i,input] of usage.entries()) {
      const stamp=timestamp(i);
      const source = ['antigravity','antigravity-cli','claude','gemini','antigravity','claude','antigravity-cli'][i];
      if (source.startsWith('antigravity')) {
        await save('.gemini/'+source+'/brain/test-'+i+'/.system_generated/logs','transcript.jsonl',[
          {type:'USER_INPUT',step_index:0,created_at:stamp,content:'Review tests'},
          {type:'PLANNER_RESPONSE',step_index:1,created_at:stamp,input_tokens:input,cache_read_tokens:1200,output_tokens:380,
            tool_calls:[{name:'read_file',args:{Path:'/workspace/atlas/skills/review/SKILL.md'}}]},
          {type:'GENERIC',step_index:2,created_at:stamp,status:'DONE',content:'Review changes.'},
        ]);
      } else if (source==='claude') {
        await save('.claude/projects/atlas','example-'+i+'.jsonl',[
          {type:'user',timestamp:stamp,cwd:'/workspace/atlas',message:{content:'Review tests'}},
          {type:'assistant',timestamp:stamp,message:{id:'message',content:[{type:'tool_use',name:'Bash',input:{command:'npm test'},id:'tests'}],usage:{input_tokens:input,cache_read_input_tokens:350,output_tokens:280}}},
          {type:'user',timestamp:stamp,message:{content:[{type:'tool_result',tool_use_id:'tests',content:'Done'}]}},
        ]);
      } else {
        await save('.gemini/tmp/atlas/chats','session-demo.json',[{sessionId:'demo',messages:[
          {type:'user',id:'ask',timestamp:stamp,content:'Review tests'},
          {type:'gemini',id:'response',timestamp:stamp,tokens:{input,output:420,total:input+420,cached:500},content:'Done'}
        ]}]);
      }
    }
    const store=new SessionStore({home:demo.home,agentHome:demo.home,timezone:timezoneId,now:()=>new Date('2026-10-23T09:00:00Z')});
    service=await startDashboard(store);
    for (const lang of ['en','zh-CN']) {
      await appendFile(join(demo.home,'session_index.jsonl'),lines([{
        id:ROOT_ID,thread_name:lang==='en' ? 'Diagnose a failed build' : '构建诊断',
      }]));
      await store.scan(true);
      const page=await newPage(lang);
      await page.setViewportSize({width:1280,height:930});
      await page.goto(service.url);
      await page.locator('#source-filter').selectOption('all');
      await waitCount(page,'.comparison .row',5);
      await page.locator('[data-days="7"]').click();
      await page.locator('main[aria-busy="false"] .comparison').waitFor();
      await page.locator('.intro h1').click();
      await page.mouse.move(1,1);
      await page.evaluate(()=>document.fonts.ready);
      // The chart height scales with the viewport. End in the gutter after
      // the comparison, independent of locale, font metrics and scrollbars.
      for (let i=0;i<4;i++) {
        const target=await page.locator('.comparison').evaluate(el=>Math.round(el.getBoundingClientRect().bottom+20));
        if (Math.abs(page.viewportSize().height-target) <= 2) break;
        await page.setViewportSize({width:1280,height:target});
      }
      await checkLanguage(page,lang);
      await checkWidth(page,'Agent overview '+lang);
      assert.equal(await page.locator('#source-filter').inputValue(),'all');
      assert.equal(await page.locator('.comparison .row').count(),5);
      assert.ok(await page.locator('.comparison').evaluate(el=>el.getBoundingClientRect().bottom <= innerHeight));
      assert.ok(await page.locator('.library').evaluate(el=>el.getBoundingClientRect().top >= innerHeight));
      const starts=await page.locator('.comparison .track').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().left));
      assert.equal(new Set(starts).size,1,'Usage bars must share a baseline');
      if (lang==='en') assert.doesNotMatch(await page.locator('main, .sidebar').allInnerTexts().then(t=>t.join(' ')), /\p{Script=Han}/u);
      await page.screenshot({path:fileURLToPath(new URL(`../artifacts/agents-${lang}.png`,import.meta.url)),animations:'disabled'});
      await page.setViewportSize({width:861,height:900});
      await checkWidth(page,lang+' desktop sidebar');
      assert.ok(await page.locator('.brand').evaluate(el=>el.getBoundingClientRect().right <= el.parentElement.getBoundingClientRect().right));
      await page.setViewportSize(narrow);
      await checkWidth(page,lang+' agent overview at 320');
      await page.close();
    }
  } finally {
    await service?.close();
    await demo.cleanup();
  }
}

async function checkAntigravity(store) {
  // Render the bundled document through the standard MCP Apps bridge, never
  // the local HTTP server. Antigravity reuses the panel for a new tool result.
  const host = await newPage('zh-CN');
  await host.setViewportSize({width:400,height:820});
  const call=createToolHandler(store,{preferredSource:'antigravity'});
  await host.exposeFunction('invokeTool',(name,args)=>call(name,args));
  await host.setContent('<style>body{margin:0}</style><iframe id="panel" style="border:0;width:100%;height:810px"></iframe>');
  await host.evaluate(html=>{
    const frame=document.querySelector('#panel');
    const send=data=>frame.contentWindow.postMessage({jsonrpc:'2.0',...data},'*');
    window.showTool=async args=>send({method:'ui/notifications/tool-result',params:{structuredContent:await window.invokeTool('context_panel',args)}});
    window.addEventListener('message',async e=>{
      if(e.source!==frame.contentWindow) return;
      const {method,id,params}=e.data;
      if(method==='ui/initialize') send({id,result:{
        protocolVersion:'2026-01-26',hostInfo:{name:'Antigravity',version:'2.42.0'},
        hostCapabilities:{serverTools:{},'com.google.antigravity/ui':{entrypoints:['aux_pane','global']}},
        hostContext:{locale:'zh-CN',theme:'light'},
      }});
      if(method==='ui/notifications/initialized') await window.showTool({});
      if(method==='tools/call') send({id,result:{structuredContent:await window.invokeTool(params.name,params.arguments)}});
    });
    frame.srcdoc=html;
  },(await appDocument()).html);
  const panel=host.frameLocator('#panel');
  await panel.locator('.session-card').waitFor();
  assert.equal(await panel.locator('#source-filter').inputValue(),'antigravity');
  await panel.locator('.session-card').click();
  await tab(panel,'trace');
  await panel.locator('.trace-trigger').click();
  await panel.locator('.trace-detail pre').last().waitFor();
  await host.evaluate(()=>window.showTool({}));
  await panel.locator('.session-card').waitFor();
  assert.equal(await panel.locator('.trace-detail').count(),0);
  await host.evaluate(()=>window.showTool({session_id:'antigravity-demo'}));
  await panel.locator('.session-summary').waitFor();
  await checkWidth(panel,'Antigravity aux pane');
  await tab(panel,'trace');
  assert.equal(await panel.locator('.trace-trigger').getAttribute('aria-expanded'),'false');
  await host.close();
}
