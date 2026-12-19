// Renders the documentation screenshots from a running preview (npm run preview).
// Usage: node scripts/screenshots.mjs [baseUrl]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:4173/';
const out = new URL('../docs/screenshots/', import.meta.url).pathname;
const browser = await chromium.launch();

async function shot(name, { width, height, persona, path, theme, mobile }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: !!mobile, hasTouch: !!mobile, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(`${base}#/welcome`);
  if (persona) {
    await page.getByRole('button', { name: new RegExp(`^${persona}`) }).click();
    if (theme) {
      await page.goto(`${base}#/profile`);
      await page.getByRole('radio', { name: new RegExp(`^${theme}`) }).click();
    }
    await page.goto(`${base}#/${path}`);
  }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}${name}.png` });
  await ctx.close();
}

await shot('mobile-welcome', { width: 390, height: 844, mobile: true });
await shot('mobile-global', { width: 390, height: 844, persona: 'Amaro', path: 'global', mobile: true });
await shot('mobile-private', { width: 390, height: 844, persona: 'Amaro', path: 'private/conv-7', mobile: true });
await shot('mobile-council', { width: 390, height: 844, persona: 'Selin', path: 'council', mobile: true });
await shot('desktop-global', { width: 1440, height: 900, persona: 'Amaro', path: 'global' });
await shot('desktop-light-private', { width: 1440, height: 900, persona: 'Amaro', path: 'private/conv-7', theme: 'Platin' });
await shot('mobile-saphir-global', { width: 390, height: 844, persona: 'Amaro', path: 'global', theme: 'Saphir', mobile: true });
await shot('mobile-platin-global', { width: 390, height: 844, persona: 'Amaro', path: 'global', theme: 'Platin', mobile: true });
await shot('mobile-profile', { width: 390, height: 844, persona: 'Amaro', path: 'profile', mobile: true });
await browser.close();
console.log('screenshots written to', out);
