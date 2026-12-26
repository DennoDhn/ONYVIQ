import { mkdirSync } from 'node:fs';
import { test, type Page } from '@playwright/test';
import { newPerson, register, send } from '../live/helpers';

/**
 * Moving pictures for the trailer, taken from the running app: a conversation as it arrives, frame by frame.
 *   OUT=promo/clip CLIP=yes npx playwright test --config playwright.gallery.config.ts clip
 * All people are invented accounts of this test.
 */
const OUT = process.env.OUT ?? 'out/clip';
test.skip(process.env.CLIP !== 'yes', 'only for making the trailer');

const TALK: [string, string][] = [
  ['Mira', 'Moin zusammen! Wer ist heute noch am Hafen unterwegs?'],
  ['Jonas', 'Ich! Der Wind hat nachgelassen, das Licht ist großartig.'],
  ['Aylin', 'Hat jemand einen Tipp für ein ruhiges Café in Rostock?'],
  ['Tomke', 'In der Östlichen Altstadt gibt es ein kleines mit Hinterhof.'],
  ['Aylin', 'Klingt perfekt, danke dir!'],
  ['Jonas', 'Mittwoch spielen wir online Kniffel. Ihr seid eingeladen.'],
  ['Mira', 'Da bin ich dabei. Um wie viel Uhr geht es los?'],
];

test('clip', async ({ browser }) => {
  mkdirSync(OUT, { recursive: true });
  const people: Record<string, Page> = {};
  for (const n of ['Mira', 'Jonas', 'Aylin', 'Tomke']) await register((people[n] = await newPerson(browser)), n);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', locale: 'de-DE', reducedMotion: 'reduce' });
  const me = await ctx.newPage();
  await register(me, 'Leuchtturm');
  await me.goto('./#/global');
  await me.addStyleTag({ content: '.demobar { display: none } *, ::before, ::after { caret-color: transparent !important }' });
  let i = 0;
  const shot = () => me.screenshot({ path: `${OUT}/chat-${String(i++).padStart(2, '0')}.png` });
  for (const [who, text] of TALK) {
    await people[who]!.goto('./#/global');
    await send(people[who]!, text);
    await me.locator('.msg__text', { hasText: text }).waitFor();
    await me.waitForTimeout(250);
    await shot();
  }
  const line = 'Ich auch. Ich bringe Kekse mit.';
  for (let n = 4; n < line.length + 3; n += 3) {
    await me.locator('.composer__input').fill(line.slice(0, n));
    await shot();
  }
  await me.getByRole('button', { name: 'Senden' }).click();
  await me.locator('.msg__text', { hasText: line }).waitFor();
  await me.waitForTimeout(400);
  await shot();
});
