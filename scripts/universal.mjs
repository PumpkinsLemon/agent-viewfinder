// Build a single local directory. Each host reads its own manifest and starts
// exactly the same stdio server. No postinstall, hooks, or global file edits.
import { mkdir, readFile, writeFile, mkdtemp, rename, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { root } from './files.mjs';
import { validatePlugin } from './check.mjs';
import { APP_NAME_ZH } from '../server/identity.mjs';
import { zipFiles } from './zip.mjs';

const {manifest,files} = await validatePlugin({syntax:false});
const {version, description, license, repository} = manifest;
const {displayName} = manifest.extensions['com.openai'].interface;
const name = 'agent-viewfinder';
const output = join(root,'dist');
await mkdir(output,{recursive:true});
const dir = await mkdtemp(join(output,'.viewfinder-'));
const entries = new Map();
const json = (file, data) => entries.set(file, Buffer.from(JSON.stringify(data,null,2)+'\n'));
const server = (variable, host) => ({
  command:'node', args:['${'+variable+'}/server/index.mjs'],
  env:{AGENT_VIEWFINDER_HOST:host},
});
for (const file of files) {
  if (/^(server|web|assets|skills)\//.test(file) || ['cli.mjs','LICENSE','README.md','README.zh-CN.md'].includes(file))
    entries.set(file,await readFile(join(root,file)));
}
// Claude Code reads its inline config in isolation. Do not ship a project
// .mcp.json that an unrelated client would try to load on opening this folder.
// Claude substitutes this placeholder on invocation, including after /clear.
// Other hosts load the same skill and ignore the conditional sentence.
const skill='skills/context/SKILL.md';
entries.set(skill,Buffer.from(entries.get(skill).toString().replace('In Claude Code use the current skill session ID if supplied.',
  'Only in Claude Code, if `${CLAUDE_SESSION_ID}` expands to a real ID, use `claude-${CLAUDE_SESSION_ID}` as the session_id. Ignore unexpanded placeholders.')));
json('.claude-plugin/plugin.json',{
  name,version,description,license,repository,author:{name:'PumpkinsLemon'},network:{hosts:[]},mcpServers:{viewfinder:server('CLAUDE_PLUGIN_ROOT','claude')},
});
json('.claude-plugin/marketplace.json',{
  name:'viewfinder-local',description,owner:{name:'PumpkinsLemon'},plugins:[{name,source:'./',description,version}],
});
json('.antigravity-plugin/plugin.json',{
  $schema:'https://antigravity.google/schemas/v1/plugin.json',name,displayName,version,description,license,repository,
  logo:'assets/icon.svg', suggestedPrompts:['Open Agent Viewfinder','用 Agent 取景器查看最近的会话'],
});
json('mcp_config.json',{mcpServers:{viewfinder:server('PLUGIN_ROOT','antigravity')}});
json('gemini-extension.json',{name,version,description,mcpServers:{viewfinder:server('extensionPath','gemini')}});
const codex = JSON.parse(await readFile(join(root,'.codex-plugin/plugin.json'),'utf8'));
codex.mcpServers='./.codex-plugin/mcp.json';
json('.codex-plugin/plugin.json',codex);
json('.codex-plugin/mcp.json',{mcpServers:{[manifest.name]:{...server('PLUGIN_ROOT','codex'),cwd:'${PLUGIN_ROOT}'}}});
json('.agents/plugins/marketplace.json',{
  name:'viewfinder-local',interface:{displayName},
  plugins:[{name:manifest.name,source:{source:'local',path:'./'},policy:{installation:'AVAILABLE',authentication:'ON_INSTALL'},category:'Developer Tools'}],
});
json('package.json',{name,version,description,license,private:true,type:'module',engines:{node:'>=20'}});
// Client installers may omit other hosts' hidden directories when copying.
entries.set('server/identity.mjs',Buffer.from(
  'export const PLUGIN_ID = '+JSON.stringify(name)+';\n'+
  'export const APP_NAME = '+JSON.stringify(displayName)+';\n'+
  'export const VERSION = '+JSON.stringify(version)+';\n'+
  'export const APP_NAME_ZH = '+JSON.stringify(APP_NAME_ZH)+';\n'));
entries.set('START.md',await readFile(join(root,'scripts','START.md')));
const destination=join(output,name);
// Refuse to replace an unrelated directory. Only refresh the generated build.
const existing=await readdir(destination).catch(error=>{
  if (error.code!=='ENOENT') throw error;
  return [];
});
if (existing.length) {
  const meta=JSON.parse(await readFile(join(destination,'package.json'),'utf8'));
  if (meta.name!==name || !meta.private || !existing.includes('START.md')) throw Error('Unexpected output directory: '+destination);
}
for (const [file,data] of entries) {
  await mkdir(join(dir,file,'..'),{recursive:true});
  await writeFile(join(dir,file),data);
}
const archive=join(output,name+'-'+version+'-universal.zip');
await writeFile(archive,zipFiles([...entries].sort(([a],[b])=>a.localeCompare(b)).map(([file,data])=>({name:name+'/'+file,data}))));
try {
  await rename(dir,destination);
} catch (err) {
  if (!['EEXIST','ENOTEMPTY'].includes(err.code)) throw err;
  const previous = await mkdtemp(join(output,'.previous-'));
  const old = join(previous,name);
  await rename(destination,old);
  try { await rename(dir,destination); }
  catch (error) { await rename(old,destination); throw error; }
  await rm(previous,{force:true,recursive:true});
}
console.log('Built',destination,'and',archive,'('+entries.size+' files)');
