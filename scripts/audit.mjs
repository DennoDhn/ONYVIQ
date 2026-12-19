// Visual audit: renders every main area, state and theme at several widths.
// Usage: node scripts/audit.mjs <outDir> [baseUrl] [--quick]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'audit';
const base = process.argv[3]?.startsWith('http') ? process.argv[3] : 'http://localhost:4173/';
const quick = process.argv.includes('--quick');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];

async function session({ width, height, persona, mobile = width < 900, theme, density, scale = 1 }, name, steps) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(`${base}#/welcome`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const shot = async (label) => page.screenshot({ path: `${out}/${name}-${label}.png` });
  if (persona) {
    await page.getByRole('button', { name: new RegExp(`^${persona}`) }).first().click();
    await page.waitForTimeout(300);
    if (theme || density) {
      await page.goto(`${base}#/profile`);
      if (theme) await page.getByRole('radio', { name: new RegExp(theme) }).first().click();
      if (density) await page.getByRole('radio', { name: density, exact: true }).first().click();
      await page.goto(`${base}#/global`);
    }
    await page.waitForTimeout(1200);
  }
  await steps(page, shot);
  await ctx.close();
}

const go = async (page, path, wait = 700) => {
  await page.goto(`${base}#/${path}`);
  await page.waitForTimeout(wait);
};
const esc = (page) => page.keyboard.press('Escape').then(() => page.waitForTimeout(250));

const widths = quick ? [390] : [320, 375, 390, 412];

// Phones: global chat in all widths.
for (const w of widths) {
  await session({ width: w, height: 800, persona: 'Amaro' }, `p${w}`, async (page, shot) => {
    await shot('global');
    if (w === 390) {
      await page.locator('.msg__text').last().click();
      await page.waitForTimeout(350);
      await shot('actions');
      await esc(page);
      await page.locator('.msg__avatar').last().click();
      await page.waitForTimeout(350);
      await shot('profile-sheet');
      await esc(page);
      await page.getByRole('button', { name: /^Filter/ }).first().click();
      await page.waitForTimeout(350);
      await shot('filter');
      await esc(page);
      await page.locator('.composer__input').click();
      await page.locator('.composer__input').fill('Hallo @');
      await page.waitForTimeout(300);
      await shot('composer-mention');
      await page.locator('.composer__input').fill('');
      await go(page, 'rooms');
      await shot('rooms');
      await go(page, 'rooms/r-stammtisch');
      await shot('room');
      await go(page, 'private');
      await shot('private');
      await go(page, 'private/conv-7');
      await shot('dm');
      await go(page, 'profile');
      await shot('profile');
      await page.evaluate(() => document.querySelector('.screen, main')?.scrollBy(0, 900));
      await page.mouse.wheel(0, 900);
      await page.waitForTimeout(300);
      await shot('profile-2');
    }
  });
}

// Welcome
await session({ width: 390, height: 844 }, 'p390', async (_p, shot) => shot('welcome'));

// Densities
for (const d of ['Compact', 'Comfort']) {
  await session({ width: 390, height: 800, persona: 'Amaro', density: d }, `p390-${d.toLowerCase()}`, async (_p, shot) => shot('global'));
}

// Themes
const themes = ['Obsidian Gold', 'Midnight Sapphire', 'Royal Emerald', 'Crimson Noir', 'Arctic Platinum', 'Amethyst'];
for (const t of quick ? themes.slice(0, 1) : themes) {
  const slug = t.toLowerCase().replace(/\s+/g, '-');
  await session({ width: 390, height: 800, persona: 'Amaro', theme: t }, `theme-${slug}`, async (_p, shot) => shot('global'));
}

// Roles
await session({ width: 390, height: 800, persona: 'Selin' }, 'p390-mod', async (page, shot) => {
  await go(page, 'council');
  await shot('council');
  await page.locator('.case-row').first().click();
  await page.waitForTimeout(350);
  await shot('case');
});
await session({ width: 390, height: 800, persona: 'Jonte' }, 'p390-youth', async (page, shot) => {
  await shot('global');
  await go(page, 'private');
  await shot('private');
});

// Tablet & desktop
await session({ width: 768, height: 1024, persona: 'Amaro', mobile: true }, 't768', async (page, shot) => {
  await shot('global');
  await go(page, 'private/conv-7');
  await shot('dm');
});
await session({ width: 1440, height: 900, persona: 'Amaro', mobile: false }, 'd1440', async (page, shot) => {
  await shot('global');
  await page.getByRole('button', { name: 'Demo Studio' }).first().click();
  await page.waitForTimeout(400);
  await shot('studio');
  await esc(page);
  await go(page, 'rooms/r-midnight');
  await shot('room');
  await go(page, 'profile');
  await shot('profile');
});
await session({ width: 1440, height: 900, persona: 'Selin', mobile: false }, 'd1440-mod', async (page, shot) => {
  await go(page, 'council');
  await shot('council');
});

await browser.close();
console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'no page errors');
