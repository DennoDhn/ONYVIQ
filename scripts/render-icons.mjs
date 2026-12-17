// Renders PNG app icons from the original ONYVIQ mark (assets/mark.svg) with the preinstalled Chromium.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const mark = readFileSync(new URL('../assets/mark.svg', import.meta.url), 'utf8');
const tile = (size, pad, radius) => `<!doctype html><html><body style="margin:0;background:transparent">
<div style="width:${size}px;height:${size}px;border-radius:${radius}px;overflow:hidden;position:relative;
background:radial-gradient(90% 70% at 30% 12%, #232832 0%, #12151b 45%, #090b0e 100%);display:grid;place-items:center">
<div style="position:absolute;inset:0;background:radial-gradient(60% 45% at 50% 30%, rgba(214,188,139,0.14), transparent 70%)"></div>
<div style="width:${size - pad * 2}px;height:${size - pad * 2}px;position:relative">${mark.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
</div></body></html>`;

const targets = [
  { file: 'public/icons/icon-192.png', size: 192, pad: 34, radius: 42 },
  { file: 'public/icons/icon-512.png', size: 512, pad: 92, radius: 112 },
  { file: 'public/icons/maskable-512.png', size: 512, pad: 140, radius: 0 },
  { file: 'public/icons/apple-touch-icon.png', size: 180, pad: 30, radius: 0 },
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
