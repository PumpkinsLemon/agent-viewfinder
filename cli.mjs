#!/usr/bin/env node
import { APP_NAME } from './server/identity.mjs';
import { sources } from './server/agents.mjs';
import { SessionStore } from './server/store.mjs';
import { startDashboard } from './server/http.mjs';

const args = process.argv.slice(2);
const command = args.shift();
const options = {};
try {
  while (args.length) {
    const flag = args.shift();
    if (!['--home', '--port', '--session','--source'].includes(flag) || !args.length) throw new Error(`Unknown or incomplete option: ${flag}`);
    options[flag.slice(2)] = args.shift();
  }
  if (options.source && ![...sources,'all'].includes(options.source)) throw Error('Choose --source from '+[...sources,'all'].join(', '));
  if (options.session && options.source) throw Error('Use either --session or --source.');
  if (command === 'serve') {
    const store = new SessionStore(options.home ? { home: options.home } : {});
    const dashboard = await startDashboard(store, { port: options.port === undefined ? 0 : Number(options.port) });
    const url = new URL(dashboard.url);
    if (options.source) url.searchParams.set('source',options.source);
    console.log(`${APP_NAME}\n${url.href}\nPress Ctrl+C to stop. 按 Ctrl+C 停止。`);
    const stop = async () => { await dashboard.close(); process.exit(0); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
  } else if (command === 'summary') {
    const store = new SessionStore(options.home ? { home: options.home } : {});
    console.log(JSON.stringify(options.session ? await store.details(options.session) : await store.overview({ days: 0, source:options.source ?? await store.resolveSource() }), null, 2));
  } else {
    console.log(APP_NAME + ' · Node.js 20+\n\nnode cli.mjs serve [--home /path/to/.codex] [--port 4321] [--source NAME]\nnode cli.mjs summary [--home /path/to/.codex] [--session ID] [--source codex|antigravity|antigravity-cli|claude|gemini|all]\nnode server/index.mjs   # MCP stdio server');
    if (command && !['help', '--help', '-h'].includes(command)) process.exitCode = 1;
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
