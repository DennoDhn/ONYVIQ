// Builds the web part of earlier versions for the update test: node scripts/old-web.mjs <folder> <name>=<commit> …
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [target, ...versions] = process.argv.slice(2);
if (!target || !versions.length) throw new Error('node scripts/old-web.mjs <folder> <name>=<commit> …');
mkdirSync(target, { recursive: true });
for (const [name, commit] of versions.map((v) => v.split('='))) {
  const out = resolve(target, name);
  if (existsSync(out)) continue;
  const tree = resolve(target, `.tree-${name}`);
  const git = (...args) => execFileSync('git', args, { stdio: ['ignore', 'ignore', 'inherit'] });
  git('worktree', 'add', '--detach', '--force', tree, commit);
  try {
    // An earlier version may need packages this one no longer has. Those with the same list share one installation.
    const lock = createHash('sha256').update(JSON.stringify({ ...JSON.parse(readFileSync(join(tree, 'package-lock.json'), 'utf8')), version: '' }).replace(/"":\{"name":"[^"]*","version":"[^"]*"/, '')).digest('hex').slice(0, 12);
    const shared = resolve(target, `.packages-${lock}`);
    if (!existsSync(join(shared, 'node_modules'))) {
      mkdirSync(shared, { recursive: true });
      for (const f of ['package.json', 'package-lock.json']) cpSync(join(tree, f), join(shared, f));
      execFileSync('npm', ['ci', '--no-audit', '--no-fund', '--loglevel', 'error'], { cwd: shared, stdio: ['ignore', 'ignore', 'inherit'] });
    }
    symlinkSync(join(shared, 'node_modules'), join(tree, 'node_modules'));
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'], { cwd: tree, stdio: 'inherit', env: { ...process.env, VITE_APP_MODE: 'live', GITHUB_SHA: commit } });
    cpSync(join(tree, 'dist-live'), out, { recursive: true });
  } finally {
    rmSync(join(tree, 'node_modules'), { force: true });
    git('worktree', 'remove', '--force', tree);
  }
  console.log(`${name}: ${out}`);
}
