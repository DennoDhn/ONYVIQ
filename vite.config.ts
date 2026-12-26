import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LEGAL_CSS, legalBody, legalHtml } from './src/domain/legalPage';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
/** `demo` (default): simulated world for GitHub Pages. `live`: talks to the ONYVIQ server. */
const live = process.env.VITE_APP_MODE === 'live';
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const adapter = live ? './src/adapters/api' : './src/adapters/demo';
const ABOUT = 'Eine neue Community entsteht: ein Textchat für Erwachsene mit Global Chat, Themenwelten und privaten Nachrichten. Ab 18 Jahren.';
const commit = (process.env.GITHUB_SHA ?? 'local').slice(0, 7);

// Relative base + hash routing: works under https://<user>.github.io/<Repo>/ regardless of
// repository name casing, and survives refresh/deep links without a 404 fallback.
// A release carries the time of its commit, so that the same commit always gives the same files.
const epoch = Number(process.env.SOURCE_DATE_EPOCH);
const builtAt = epoch ? new Date(epoch * 1000) : new Date();

export default defineConfig({
  base: live ? '/' : './',
  resolve: {
    alias: [
      { find: /^#adapter\/ui$/, replacement: at(`${adapter}/ui/index.tsx`) },
      { find: /^#adapter\/council$/, replacement: at(`${adapter}/ui/council.tsx`) },
      { find: /^#adapter\/later$/, replacement: at(`${adapter}/later.ts`) },
      { find: /^#adapter\/communities$/, replacement: at(`${adapter}/communities.ts`) },
      { find: /^#adapter$/, replacement: at(`${adapter}/index.ts`) },
      { find: /^#portraits$/, replacement: at(`${adapter}/portraits.ts`) },
    ],
  },
  server: live ? { proxy: { '/api': { target: 'http://127.0.0.1:3000', ws: true, changeOrigin: false } } } : undefined,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(commit),
    __APP_BUILD_TIME__: JSON.stringify(builtAt.toISOString()),
  },
  build: { outDir: live ? 'dist-live' : 'dist', target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 400, modulePreload: { polyfill: false } },
  plugins: [
    react(),
    {
      // The bundler notes where a module lies relative to this folder, and that would change the file names.
      name: 'onyviq-same-everywhere',
      enforce: 'post',
      renderChunk: (code) => ({ code: code.replace(/^\/\/ (?:\.\.\/)+/gm, '// ').replace(/__VITE_PRELOAD__[\da-f]{32}/g, '__VITE_PRELOAD__'), map: null }),
    },
    live && {
      name: 'onyviq-live',
      buildStart() {
        for (const file of ['01-impressum', '02-datenschutz', '03-nutzungsbedingungen']) {
          const slug = file.slice(3);
          const text = readFileSync(at('./docs/rechtsentwuerfe/' + file + '.md'), 'utf8').replace(/\r/g, '');
          this.emitFile({ type: 'asset', fileName: 'entwurf-' + slug + '.html', source: legalHtml('Entwurf', legalBody(text), '<strong>Interner Entwurf · ungeprüft und nicht freigegeben</strong><p>Angaben in 【Klammern】 sind noch offen.</p>').replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="robots" content="noindex">') });
        }
        this.emitFile({ type: 'asset', fileName: 'entwurf.css', source: LEGAL_CSS });
        // Picture for previews of the address in messengers and networks (scripts/promo.mjs stills).
        this.emitFile({ type: 'asset', fileName: 'vorschau.jpg', source: readFileSync(at('./docs/promo/onyviq-start-quer.jpg')) });
      },
      transformIndexHtml: (html: string) =>
        html
          .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${ABOUT}" />`)
          // The start page may be found. Everything behind it needs an account.
          .replace(/\n\s*<meta name="robots"[^>]*>/, '')
          .replace('</title>', `</title>
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="ONYVIQ" />
    <meta property="og:locale" content="de_DE" />
    <meta property="og:title" content="ONYVIQ – Connect Beyond" />
    <meta property="og:description" content="${ABOUT}" />
    <meta property="og:url" content="https://onyviq.de/" />
    <meta property="og:image" content="https://onyviq.de/vorschau.jpg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="ONYVIQ auf drei Handys in den Farben Saphir, Obsidian und Platin" />
    <meta name="twitter:card" content="summary_large_image" />`),
      // Demo pictures live in the public folder and must not reach the live site.
      writeBundle: () => rmSync(at('./dist-live/demo'), { recursive: true, force: true }),
    },
    VitePWA({
      registerType: 'prompt',
      // Registered in src/app/pwa.ts.
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/*.png', ...(live ? [] : ['demo/*.svg'])],
      manifest: {
        id: live ? '/' : './',
        name: 'ONYVIQ – Connect Beyond',
        short_name: 'ONYVIQ',
        description: live ? 'Premium-Textchat für Erwachsene.' : 'Premium-Textchat. Öffentliche Demo-Vorschau mit fiktiven Inhalten.',
        lang: 'de',
        dir: 'ltr',
        start_url: live ? '/#/global' : './#/global',
        scope: live ? '/' : './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#090B0E',
        theme_color: '#090B0E',
        categories: ['social'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // src/sw.js: what is stored, for how long, and how a new version takes over.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectManifest: {
        rollupFormat: 'iife',
        // Small chat portraits (96 px, ~2.4 KB each) are stored at once so avatars survive an offline
        // reload; larger portrait sizes are kept on first view only (no preloading of big files).
        globIgnores: live ? ['demo/**', 'push.js'] : ['push.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}', ...(live ? [] : ['assets/p[0-9][0-9]-96-*.webp'])],
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
