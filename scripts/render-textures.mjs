// Bakes the ECLIPSE material textures (brushed titanium, micro grain) into tileable PNGs.
// Procedural SVG filters are re-rasterised on every repaint; a decoded bitmap is cached by the browser.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const brush = (s) => `<svg xmlns='http://www.w3.org/2000/svg' width='${s}' height='${s}'><filter id='b' x='0' y='0'><feTurbulence type='fractalNoise' baseFrequency='0.006 1.4' numOctaves='2' seed='11' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1.3 -0.66'/></filter><rect width='${s}' height='${s}' filter='url(#b)'/></svg>`;
const grain = (s) => `<svg xmlns='http://www.w3.org/2000/svg' width='${s}' height='${s}'><filter id='g' x='0' y='0'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='1' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.9 -0.42'/></filter><rect width='${s}' height='${s}' filter='url(#g)'/></svg>`;

const b = await chromium.launch();
const p = await b.newPage();
for (const [file, svg, size] of [['brush.png', brush(300), 300], ['grain.png', grain(160), 160]]) {
  const data = await p.evaluate(async ({ svg, size }) => {
    const img = new Image();
    img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  }, { svg, size });
  writeFileSync(new URL(`../src/design/eclipse/tex/${file}`, import.meta.url), Buffer.from(data, 'base64'));
  console.log('wrote', file);
}
await b.close();
