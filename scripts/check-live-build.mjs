// The live build must not contain anything from the demo: no invented people, messages, figures or pictures.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dir = 'dist-live';
const seed = readFileSync('src/adapters/demo/seed.ts', 'utf8');
// Names and longer sentences taken from the demo seed itself, so the check follows the seed.
const names = [...seed.matchAll(/nick: '([^']{3,})'/g)].map((m) => m[1]);
const lines = [...seed.matchAll(/'([^'\n]{45,})'/g)].map((m) => m[1]).slice(0, 80);
const words = ['simuliert', 'Demo Studio', 'fiktiv', 'onyviq.demo', ...names, ...lines];
const problems = [];
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const files = walk(dir);
for (const f of files) {
  if (/\/p\d+-\d+-.*\.webp$/.test(f) || f.includes('/demo/')) problems.push(`${f}: demo picture`);
  if (!/\.(js|html|css|webmanifest)$/.test(f)) continue;
  const text = readFileSync(f, 'utf8');
  for (const w of words) if (text.includes(w)) problems.push(`${f}: "${w}"`);
}
if (!existsSync(join(dir, 'push.js'))) problems.push('push.js missing');
if (names.length < 3) problems.push('the check found no names in the demo seed; adapt it');
// What a phone has to load before the chat appears.
const START_LIMIT = 120_000;
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const start = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].reduce((n, m) => n + gzipSync(readFileSync(join(dir, m[1]))).length, 0);
if (start === 0 || start > START_LIMIT) problems.push(`start JavaScript ${start} bytes gzip, limit ${START_LIMIT}`);
if (problems.length) {
  console.error('Live build not acceptable:\n' + [...new Set(problems)].join('\n'));
  process.exit(1);
}
console.log(`Live build clean: ${files.length} files, ${words.length} demo markers checked, start JavaScript ${(start / 1000).toFixed(1)} kB gzip.`);
