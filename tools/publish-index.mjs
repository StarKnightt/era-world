// Puts the one-file build at the repo root, which is what GitHub Pages serves.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'dist', 'index.html'), 'utf8');
fs.writeFileSync(path.join(root, 'index.html'), html);
fs.writeFileSync(path.join(root, '.nojekyll'), '');
console.log(`[build] index.html ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
