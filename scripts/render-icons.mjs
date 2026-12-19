// Renders PNG app icons from the original ONYVIQ mark (assets/mark.svg) with the preinstalled Chromium.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const mark = readFileSync(new URL('../assets/mark.svg', import.meta.url), 'utf8');
// Obsidian tile, one warm key light from the upper left, a fine inner bevel and the facet mark.
const tile = (size, pad, radius) => `<!doctype html><html><body style="margin:0;background:transparent">
<div style="width:${size}px;height:${size}px;border-radius:${radius}px;overflow:hidden;position:relative;
background:radial-gradient(120% 90% at 18% 0%, #262a31 0%, #12151a 42%, #07080a 100%);display:grid;place-items:center">
<div style="position:absolute;inset:0;background:radial-gradient(70% 55% at 30% 18%, rgba(216,191,142,0.16), transparent 70%)"></div>
<div style="position:absolute;inset:0;background:repeating-linear-gradient(90deg, rgba(255,255,255,0.018) 0 1px, transparent 1px 3px)"></div>
<div style="position:absolute;inset:0;border-radius:${radius}px;box-shadow:inset 0 ${Math.max(1, size / 160)}px 0 rgba(255,240,215,0.14), inset 0 -${Math.max(1, size / 120)}px ${size / 40}px rgba(0,0,0,0.55)"></div>
<div style="width:${size - pad * 2}px;height:${size - pad * 2}px;position:relative;filter:drop-shadow(0 ${size / 64}px ${size / 32}px rgba(0,0,0,0.6))">${mark.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
</div></body></html>`;

const targets = [
  { file: 'public/icons/icon-192.png', size: 192, pad: 30, radius: 42 },
  { file: 'public/icons/icon-512.png', size: 512, pad: 80, radius: 112 },
  { file: 'public/icons/maskable-512.png', size: 512, pad: 140, radius: 0 },
  { file: 'public/icons/apple-touch-icon.png', size: 180, pad: 26, radius: 0 },
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(tile(t.size, t.pad, t.radius));
  const buf = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  writeFileSync(new URL(`../${t.file}`, import.meta.url), buf);
  console.log('wrote', t.file);
}
await browser.close();
