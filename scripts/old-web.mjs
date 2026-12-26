// Builds the web part of earlier versions for the update test: node scripts/old-web.mjs <folder> <name>=<commit> …
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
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
    symlinkSync(resolve('node_modules'), join(tree, 'node_modules'));
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'], { cwd: tree, stdio: 'inherit', env: { ...process.env, VITE_APP_MODE: 'live', GITHUB_SHA: commit } });
    cpSync(join(tree, 'dist-live'), out, { recursive: true });
  } finally {
    rmSync(join(tree, 'node_modules'), { force: true });
    git('worktree', 'remove', '--force', tree);
  }
  console.log(`${name}: ${out}`);
}
