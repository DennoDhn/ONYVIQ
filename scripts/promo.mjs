// Trailer and pictures for the start, from promo/scene.html and promo/poster.html.
//   node scripts/promo.mjs look 1.5 5 8      single moments into promo/out, to look at
//   node scripts/promo.mjs stills            pictures into docs/promo and public files of the live build
//   node scripts/promo.mjs video [wide]      MP4 into docs/promo (needs ffmpeg)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { once } from 'node:events';
import { chromium } from '@playwright/test';

const at = (p) => new URL(`../${p}`, import.meta.url);
const [what = 'stills', ...rest] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const open = async (file, width, height, scale = 1) => {
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  p.on('pageerror', (e) => console.error(e.message));
  await p.goto(at(`promo/${file}`).href);
  await p.evaluate(() => window.ready);
  return p;
};
mkdirSync(at('promo/out'), { recursive: true });
mkdirSync(at('docs/promo'), { recursive: true });

if (what === 'look') {
  const wide = rest.includes('wide');
  const p = await open(`scene.html${wide ? '?wide' : ''}`, wide ? 1920 : 1080, wide ? 1080 : 1920);
  for (const t of rest.filter((x) => x !== 'wide')) {
    await p.evaluate((x) => window.seek(x), Number(t));
    await p.screenshot({ path: at(`promo/out/look-${wide ? 'w' : 'p'}-${t}.png`).pathname });
  }
}

if (what === 'stills')
  for (const [name, w, h] of [['onyviq-start-hochformat', 1080, 1920], ['onyviq-start-beitrag', 1080, 1350], ['onyviq-start-quer', 1200, 630]]) {
    const p = await open(`poster.html?${name}`, w, h);
    await p.screenshot({ path: at(`docs/promo/${name}.jpg`).pathname, type: 'jpeg', quality: 93 });
  }

if (what === 'video') {
  const wide = rest.includes('wide');
  const [w, h] = wide ? [1920, 1080] : [1080, 1920];
  const fps = 30;
  const pages = await Promise.all(Array.from({ length: 4 }, () => open(`scene.html${wide ? '?wide' : ''}`, w, h)));
  const total = Math.round((await pages[0].evaluate(() => window.LENGTH)) * fps);
  const out = at(`docs/promo/onyviq-trailer-${wide ? '16x9' : '9x16'}.mp4`).pathname;
  // A silent sound track: some platforms refuse films without one.
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-shortest', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-map_metadata', '-1', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < total; i += pages.length) {
    const frames = await Promise.all(
      pages.map(async (p, k) => {
        if (i + k >= total) return null;
        await p.evaluate((x) => window.seek(x), (i + k) / fps);
        return p.screenshot({ type: 'jpeg', quality: 96 });
      }),
    );
    for (const f of frames) if (f && !ff.stdin.write(f)) await once(ff.stdin, 'drain');
  }
  ff.stdin.end();
  await once(ff, 'exit');
  console.log(`${out}: ${total / fps} s`);
}
await browser.close();
