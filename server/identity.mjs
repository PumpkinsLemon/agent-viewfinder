// Use the plugin manifest for the MCP and CLI identity.
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));
export const PLUGIN_ID = manifest.name;
export const APP_NAME = manifest.extensions['com.openai'].interface.displayName;
export const VERSION = manifest.version;
export const APP_NAME_ZH = 'Agent 取景器';
