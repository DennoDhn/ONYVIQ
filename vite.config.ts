import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const commit = (process.env.GITHUB_SHA ?? 'local').slice(0, 7);

// Relative base + hash routing: works under https://<user>.github.io/<Repo>/ regardless of
// repository name casing, and survives refresh/deep links without a 404 fallback.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(commit),
    __APP_BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 400 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/*.png', 'demo/*.svg'],
      manifest: {
        id: './',
        name: 'ONYVIQ – Connect Beyond',
        short_name: 'ONYVIQ',
        description: 'Premium-Textchat. Öffentliche Demo-Vorschau mit fiktiven Inhalten.',
        lang: 'de',
        dir: 'ltr',
        start_url: './#/global',
        scope: './',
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
      workbox: {
        cacheId: 'onyviq-shell',
        // Small chat portraits (96 px, ~2.4 KB each) are precached so avatars survive an offline
        // reload; larger portrait sizes are cached on first view only (no preloading of big files).
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}', 'assets/p[0-9][0-9]-96-*.webp'],
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        // No runtime caching of API responses: there is no API in the demo.
        runtimeCaching: [
          {
            urlPattern: /\/assets\/p\d\d-(192|300)-[\w-]+\.webp$/,
            handler: 'CacheFirst',
            options: { cacheName: 'onyviq-portraits', expiration: { maxEntries: 40 } },
          },
        ],
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
