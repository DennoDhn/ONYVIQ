// Builds everything outside the server and packs one file: release/onyviq-<version>-<commit>.tar.gz
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] });
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const dirty = git('status', '--porcelain') !== '';
if (dirty && !process.argv.includes('--allow-dirty')) {
  console.error('Es gibt nicht gesicherte Änderungen. Erst committen oder --allow-dirty angeben.');
  process.exit(1);
}
const id = `${version}-${git('rev-parse', '--short=8', 'HEAD')}${dirty ? '-dirty' : ''}`;

process.env.SOURCE_DATE_EPOCH = git('log', '-1', '--format=%ct');
process.env.GITHUB_SHA = git('rev-parse', 'HEAD');
if (!process.argv.includes('--skip-build')) {
  sh('npm', ['run', 'build:live']);
  sh('npm', ['run', 'build:server']);
}
const root = `release/onyviq-${id}`;
rmSync('release', { recursive: true, force: true });
mkdirSync(root, { recursive: true });
cpSync('dist-live', `${root}/web`, { recursive: true });
cpSync('dist-server', `${root}/server`, { recursive: true });
cpSync('deploy', `${root}/deploy`, { recursive: true, filter: (f) => !f.startsWith(join('deploy', 'test')) });
// Drafts to be completed by the operator: sudo onyviq legal
mkdirSync(`${root}/legal`);
for (const f of ['01-impressum', '02-datenschutz', '03-nutzungsbedingungen']) cpSync(`docs/rechtsentwuerfe/${f}.md`, `${root}/legal/${f}.md`);
writeFileSync(`${root}/RELEASE`, `${id}\n`);

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
// Compressed once here instead of on every request on a small server.
for (const f of walk(`${root}/web`)) if (/\.(js|css|html|svg|webmanifest)$/.test(f)) writeFileSync(`${f}.gz`, gzipSync(readFileSync(f), { level: 9 }));
const files = walk(root).map((f) => relative(root, f)).sort();
writeFileSync(`${root}/SHA256SUMS`, files.map((f) => `${hash(join(root, f))}  ${f}\n`).join(''));

// Same content, same file: fixed order, owner, rights and time.
const file = `onyviq-${id}.tar.gz`;
execFileSync('bash', ['-o', 'pipefail', '-c', 'tar --sort=name --owner=0 --group=0 --numeric-owner --mode=u=rwX,go=rX --mtime="$1" -C release -cf - "$2" | gzip -n9 > "release/$3"', 'tar', git('log', '-1', '--format=%cI'), `onyviq-${id}`, file]);
writeFileSync(`release/${file}.sha256`, `${hash(`release/${file}`)}  ${file}\n`);
console.log(`SHA-256 ${hash(`release/${file}`)}`);
console.log(`release/${file}  ${(readFileSync(`release/${file}`).length / 1e6).toFixed(1)} MB`);
