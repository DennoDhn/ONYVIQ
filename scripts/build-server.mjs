// Bundles the server into dist-server/: two files plus the migrations. Nothing has to be installed on the server.
import { build } from 'esbuild';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const out = new URL('../dist-server/', import.meta.url).pathname;
rmSync(out, { recursive: true, force: true });
const result = await build({
  entryPoints: { main: 'server/src/main.ts', cli: 'server/src/cli.ts' },
  outdir: out,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'esm',
  sourcemap: true,
  legalComments: 'none',
  define: { __VERSION__: JSON.stringify(version) },
  // Optional native driver of `pg`; the JavaScript driver is used.
  external: ['pg-native'],
  // Bundled CommonJS packages expect these three.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; import { fileURLToPath as __f } from 'node:url'; const require = __cr(import.meta.url); const __filename = __f(import.meta.url); const __dirname = __f(new URL('.', import.meta.url));",
  },
  metafile: true,
  logLevel: 'warning',
});
cpSync('server/migrations', `${out}migrations`, { recursive: true });
writeFileSync(`${out}package.json`, JSON.stringify({ name: 'onyviq-server', version, private: true, type: 'module' }, null, 2) + '\n');
for (const [file, o] of Object.entries(result.metafile.outputs)) if (file.endsWith('.mjs')) console.log(`${file}  ${(o.bytes / 1024).toFixed(0)} kB`);
