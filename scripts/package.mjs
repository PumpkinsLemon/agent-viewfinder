import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { root } from './files.mjs';
import { validatePlugin } from './check.mjs';
import { zipFiles } from './zip.mjs';

const { manifest, files } = await validatePlugin();
const entries = await Promise.all(files.map(async file => ({ name: `${manifest.name}/${file}`, data: await readFile(path.join(root, file)) })));
await mkdir(path.join(root, 'dist'), { recursive: true });
// The archive is named after the product. The enclosed directory matches the install ID.
const product = manifest.extensions['com.openai'].interface.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const destination = path.join(root, 'dist', `${product}-${manifest.version}.zip`);
await writeFile(destination, zipFiles(entries));
console.log(`${destination}\n${entries.length} files, one plugin; no logs, dependencies, or marketplace catalog included.`);
