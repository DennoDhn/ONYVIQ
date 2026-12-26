import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { test, type Browser, type Page } from '@playwright/test';
import { liveEnv, team } from '../live/helpers';

/**
 *   OUT=out/after npx playwright test --config playwright.gallery.config.ts
 * Everybody and everything in the pictures is invented. No picture shows the set-up of a second factor.
 */
const OUT = process.env.OUT ?? 'out/gallery';
const ONLY = process.env.ONLY?.split(',');
const later = process.env.LATER === 'yes';
/** Pictures for the start page and advertising: sharp, without the label of the stage, without reports or ads that only an official or a paying source could give. */
const promo = process.env.PROMO === 'yes';
const PEOPLE = ['Mira', 'Jonas', 'Aylin', 'Tomke', 'Ruben', 'Elif', 'Kjell', 'Nadja'];
const LINES: [number, string][] = [
  [0, 'Moin zusammen! Wer ist heute noch am Hafen unterwegs?'],
  [1, 'Ich! Der Wind hat nachgelassen, das Licht ist großartig.'],
  [2, 'Hat jemand einen Tipp für ein ruhiges Café in Rostock? Gern mit WLAN.'],
  [3, 'In der Östlichen Altstadt gibt es ein kleines mit Hinterhof. Nachmittags ist es dort meist leer.'],
  [2, 'Klingt perfekt, danke dir!'],
  [4, 'Am Mittwoch spielen wir online eine Runde Kniffel. Ihr seid eingeladen, auch wer neu ist.'],
  [5, 'Da bin ich dabei. Um wie viel Uhr geht es los?'],
  [4, 'Um 20 Uhr im Stammtisch. Erinnerung lässt sich im Termin einschalten.'],
  [6, 'Heute zum ersten Mal hier. Angenehm ruhig, gefällt mir.'],
  [7, 'Willkommen! Schau dich in Ruhe um, und frag einfach, wenn etwas unklar ist.'],
];

async function seed(ownerNick: string) {
  const db = new pg.Client(liveEnv().ownerUrl);
  await db.connect();
  const ids: string[] = [];
  const ranks = ['ambassador', 'regular', 'member', 'insider', 'elite', 'regular', 'member', 'legacy'];
  for (const [i, nick] of PEOPLE.entries()) {
    const { rows } = await db.query(`insert into users (email, email_key, password_hash, adult_confirmed_at, terms_version, created_at) values ($1, $1, 'x', now(), 'alpha-1', now() - interval '200 days') returning id`, [`${nick.toLowerCase()}@example.org`]);
    ids.push(rows[0].id);
    await db.query('insert into profiles (user_id, nick, nick_key, rank, hue, bio, title) values ($1, $2, lower($2), $3, $4, $5, $6)', [rows[0].id, nick, ranks[i], (i * 47) % 360, i === 0 ? 'Fotografiert am liebsten morgens am Wasser.' : '', i === 0 ? 'top-helper' : i === 3 ? 'veteran' : null]);
  }
  const { rows: owner } = await db.query('select user_id from profiles where nick = $1', [ownerNick]);
  const say = async (room: string, list: [number, string][]) => {
    const { rows } = await db.query('select last_seq, last_rev from channels where id = $1', [room]);
    let [seq, rev] = [Number(rows[0].last_seq), Number(rows[0].last_rev)];
    for (const [n, [who, text]] of list.entries())
      await db.query(`insert into messages (channel_id, seq, rev, author_id, client_id, text, created_at) values ($1, $2, $3, $4, $5, $6, now() - make_interval(mins => $7))`, [room, ++seq, ++rev, who === 8 ? owner[0].user_id : ids[who], `seed-${room}-${n}-xxxx`, text, (list.length - n) * 3]);
    await db.query('update channels set last_seq = $2, last_rev = $3 where id = $1', [room, seq, rev]);
  };
  await say('global', LINES);
  await say('r-stammtisch', LINES.slice(4));
  const { rows: me } = await db.query('select user_id from profiles where nick = $1', [ownerNick]);
  for (const id of [...ids, me[0].user_id]) await db.query(`insert into room_members (room_id, user_id) values ('r-stammtisch', $1), ('r-tech', $1) on conflict do nothing`, [id]);
  await db.query(`insert into community_events (title, description, room_id, host_id, starts_at, ends_at, status, created_by) values ('Kniffel am Mittwoch', 'Offene Runde, auch für Neue.', 'r-stammtisch', $1, now() + interval '26 hours', now() + interval '28 hours', 'approved', $1)`, [ids[4]]);
  for (const [i, [kind, title]] of ([['feature', 'Räume nach Entfernung sortieren'], ['world', 'Themenwelt für Gartenfreunde'], ['improvement', 'Größere Schrift im Profil']] as const).entries())
    await db.query(`insert into wishes (user_id, kind, title, body, status) values ($1, $2, $3, 'Das würde mir im Alltag helfen.', $4)`, [ids[i], kind, title, i === 1 ? 'planned' : 'open']);
  await db.query(`insert into cases (category, priority, status, reporter_id, subject_id, channel_id, excerpt) values ('harassment', 'high', 'open', $1, $2, 'global', 'Synthetischer Beispieltext'), ('spam', 'normal', 'open', $2, $3, 'global', 'Noch ein Beispieltext')`, [ids[0], ids[6], ids[1]]);
  if (later) {
    const h = (n: number) => `now() + interval '${n} hours'`;
    await db.query(`insert into community_events (title, description, host_id, starts_at, ends_at, status, created_by, decided_by, audience, category, region, place, provider) values
      ('Spaziergang an der Förde', 'Eine gemütliche Runde von etwa sechs Kilometern. Wir machen Pausen und nehmen alle mit.', $1, ${h(50)}, ${h(53)}, 'approved', $1, $1, 'community', 'sport', 'DE-SH', 'Kiellinie, Kiel', ''),
      ('Lesung im Hafenkino', 'Ein Abend mit kurzen Geschichten von der Küste.', $2, ${h(99)}, ${h(101)}, 'approved', $2, $1, 'commercial', 'kultur', 'DE-MV', 'Hafenkino, Rostock', 'Beispielkino, Rostock')`, [ids[0], ids[1]]);
    await db.query(`insert into traffic_reports (kind, region, place, details, source, source_name, source_url, author_id, updated_at, expires_at) values
      ('roadworks', 'DE-SH', 'B76, Kiel Richtung Eckernförde', 'Rechte Spur gesperrt, Umleitung ist ausgeschildert.', 'official', 'Beispielbehörde', 'https://example.org/baustelle', $1, now() - interval '3 hours', ${h(60)}),
      ('jam', 'DE-SH', 'A7, Rendsburg Richtung Norden', 'Stockend vor der Hochbrücke.', 'member', '', '', $1, now() - interval '12 minutes', ${h(1)}),
      ('transit', 'DE-SH', 'Fähre Laboe', 'Fällt wegen Wind aus.', 'member', '', '', $2, now() - interval '40 minutes', ${h(3)})`, [ids[1], ids[2]]);
    await db.query(`insert into listings (kind, category, title, body, price, region, city, provider, author_id, decided_by, status, starts_at, expires_at) values
      ('offer', 'fahrzeuge', 'Damenrad, 28 Zoll', 'Gut gepflegt, neue Reifen, Licht funktioniert. Abholung in der Innenstadt.', '80 €', 'DE-SH', 'Kiel', '', $1, $3, 'active', now() - interval '2 hours', ${h(500)}),
      ('request', 'hilfe', 'Wer hilft beim Tragen eines Regals?', 'Samstagvormittag, dauert eine halbe Stunde. Kaffee gibt es auch.', '', 'DE-SH', 'Kiel', '', $2, $3, 'active', now() - interval '5 hours', ${h(500)}),
      ('ad', 'gastronomie', 'Frühstück mit Blick aufs Wasser', 'Sonntags von 9 bis 13 Uhr. Eine erfundene Anzeige zur Ansicht.', '', 'DE-SH', 'Kiel', 'Beispielcafé, Kiel', $2, $3, 'active', now() - interval '1 hour', ${h(500)})`, [ids[0], ids[3], ids[4]]);
    await db.query(`insert into mod_signals (rule, step, room_id, user_id, detail, status) values ('repeat', 4, 'global', $1, '4 gleiche Nachrichten oder Links in 10 Minuten', 'open'), ('heated', 4, 'r-stammtisch', $2, 'Viele verletzende Nachrichten verschiedener Personen', 'open')`, [ids[1], ids[2]]);
    await db.query(`insert into metrics_daily (day, metric, dim, value) values (current_date, 'modbot.open', 'global', 48), (current_date, 'modbot.open', 'room', 21), (current_date, 'modbot.command', 'hilfe', 17), (current_date, 'modbot.command', 'melden', 6), (current_date, 'modbot.command', 'ruhe', 9), (current_date, 'modbot.missed', '', 4) on conflict do nothing`);
    await db.query(`insert into listings (kind, category, title, body, price, region, city, provider, author_id, status) values ('offer', 'fahrzeuge', 'Fahrradanhänger', 'Für zwei Kinder, ruf an unter 0431 000000.', '60 €', 'DE-SH', 'Kiel', '', $1, 'review'), ('ad', 'gastronomie', 'Mittagstisch im Hafen', 'Werktags von 12 bis 14 Uhr. Eine erfundene Anzeige.', '', 'DE-SH', 'Kiel', 'Beispielküche GmbH, Kai 1, Kiel', $2, 'review')`, [ids[1], ids[3]]);
    await db.query(`insert into user_regions (user_id, country, region) values ($1, 'DE', 'DE-SH')`, [me[0].user_id]);
    await db.query(`insert into user_awards (user_id, award_id) values ($1, 'early-member'), ($1, 'nordlicht'), ($1, 'ideengeber'), ($1, 'danke') on conflict do nothing`, [me[0].user_id]);
    await db.query(`update profiles set level = 9, rank = 'insider', look = '{"frame":"horizont","tint":"see","sheet":"hafen","title":"nordlicht","badges":["ideengeber","danke"],"showLevel":true}' where user_id = $1`, [me[0].user_id]);
    await db.query(`update profiles set look = '{"frame":"gezeiten","tint":"moos","sheet":"polarlicht","badges":["danke"]}', level = 14 where user_id = $1`, [ids[0]]);
    await db.query(`insert into user_awards (user_id, award_id) values ($1, 'danke') on conflict do nothing`, [ids[0]]);
    await db.query(`insert into user_dashboards (user_id, layout) values ($1, '{"tiles":["global","progress","rooms","events","traffic","modbot","market","suggested"],"links":["/private","/termine","/verkehr","/rooms/r-stammtisch","/markt"]}')`, [me[0].user_id]);
  }
  if (promo) {
    await db.query(`delete from traffic_reports where source = 'official'`);
    await db.query(`delete from listings where kind = 'ad'`);
    const [a, b] = [ids[0]!, me[0].user_id as string].sort() as [string, string];
    await db.query('begin');
    const { rows: conv } = await db.query(`insert into conversations (channel_id, user_a, user_b, state, requested_by) values ('dm:' || gen_random_uuid(), $1, $2, 'accepted', $3) returning id`, [a, b, ids[0]]);
    await db.query(`update conversations set channel_id = 'dm:' || id where id = $1`, [conv[0].id]);
    await db.query(`insert into channels (id, kind) values ('dm:' || $1::text, 'direct')`, [conv[0].id]);
    await db.query('insert into conversation_members (conversation_id, user_id) values ($1, $2), ($1, $3)', [conv[0].id, a, b]);
    await db.query('commit');
    await say(`dm:${conv[0].id}`, [[0, 'Danke noch mal für den Tipp mit dem Café!'], [8, 'Gern! War es so ruhig, wie ich es in Erinnerung hatte?'], [0, 'Noch ruhiger. Ich habe den halben Nachmittag gelesen.'], [8, 'Klingt gut. Kommst du am Mittwoch zur Kniffelrunde?'], [0, 'Bin dabei. Ich bringe eine Freundin mit, wenn das passt.'], [8, 'Na klar, je mehr, desto besser.']]);
  }
  await db.end();
  return ids;
}

type View = [name: string, hash: string, act?: (p: Page) => Promise<unknown>];
const VIEWS: View[] = [
  ['global', '/global'],
  ['raeume', '/rooms'],
  ['raum', '/rooms/r-stammtisch'],
  ['privat', '/private'],
  ...(process.env.PROMO === 'yes' ? ([['gespraech', '/private', async (p) => p.locator('main').getByText('Mira').first().click()]] as View[]) : []),
  ['profil', '/profile'],
  ['aktionen', '/global', async (p) => (await p.locator('[data-id] [data-focus]').nth(2).press('Enter'), p.getByRole('dialog').waitFor())],
  ['profilkarte', '/global', async (p) => (await p.locator('[data-id] [data-focus]').nth(2).press('Enter'), p.getByRole('button', { name: 'Profil ansehen' }).click())],
  ['mitteilungen', '/notices'],
  ['hilfe', '/support'],
  ['wuensche', '/wishes'],
  ['council', '/council'],
  ['council-insights', '/council/insights'],
  ['council-ops', '/council/ops'],
];
const openBot = (tab?: string) => async (p: Page) => {
  await p.locator('.composer__bot').click();
  await p.getByRole('dialog', { name: 'ModBOT' }).waitFor();
  if (tab) await p.getByRole('tab', { name: tab }).click();
};
const LATER: View[] = [
  ['modbot', '/global', openBot()],
  ['modbot-schutz', '/global', openBot('Schutz')],
  ['modbot-befehle', '/global', async (p) => p.locator('.composer__input').fill('/')],
  ['modbot-melden', '/global', async (p) => (await p.locator('[data-id] [data-focus]').nth(2).press('Enter'), p.getByRole('button', { name: 'Melden' }).click())],
  ['mein', '/mein'],
  ['mein-anpassen', '/mein', async (p) => p.getByRole('button', { name: 'Mein ONYVIQ anpassen' }).click()],
  ['mein-unten', '/mein', async (p) => (await p.locator('.rubric').first().waitFor(), p.locator('.screen--page').evaluate((e) => e.scrollTo(0, 700)))],
  ['fortschritt', '/fortschritt'],
  ['auszeichnungen', '/fortschritt/auszeichnungen'],
  ['aussehen', '/fortschritt/aussehen', async (p) => p.locator('.swatch').first().waitFor()],
  ['verkehr', '/verkehr'],
  ['termine', '/termine'],
  ['markt', '/markt'],
  ['council-modbot', '/council/modbot'],
  ['council-modbot-raeume', '/council/modbot', async (p) => p.getByRole('tab', { name: 'Räume' }).click()],
  ['council-modbot-regeln', '/council/modbot', async (p) => p.getByRole('tab', { name: 'Regeln' }).click()],
  ['council-modbot-wissen', '/council/modbot', async (p) => p.getByRole('tab', { name: 'Wissen' }).click()],
  ['council-modbot-nutzung', '/council/modbot', async (p) => p.getByRole('tab', { name: 'Nutzung' }).click()],
  ['council-identity-neu', '/council/identity', async (p) => p.getByRole('button', { name: 'Neue Auszeichnung' }).click()],
  ['council-identity', '/council/identity'],
  ['council-events', '/council/events'],
  ['council-traffic', '/council/traffic'],
  ['council-market', '/council/market'],
  ['council-dashboard', '/council/dashboard'],
  ['council-accounts', '/council/accounts'],
  ['council-cases', '/council/cases'],
  ['council-rooms', '/council/rooms'],
  ['council-tickets', '/council/tickets'],
  ['council-wishes', '/council/wishes'],
  ['council-advice', '/council/advice'],
];

async function shoot(browser: Browser, state: Awaited<ReturnType<ReturnType<Page['context']>['storageState']>>, theme: string, size: 'phone' | 'desktop') {
  const phone = size === 'phone';
  const ctx = await browser.newContext({ storageState: state, viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'de-DE', deviceScaleFactor: promo ? 2 : 1 });
  const p = await ctx.newPage();
  await p.goto('./#/global');
  await p.locator('.composer__input').first().waitFor();
  await p.evaluate((t) => fetch('/api/prefs', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ theme: t }) }), theme);
  await p.reload();
  await p.locator(`html[data-theme=${theme}]`).waitFor({ state: 'attached' });
  const views = [...VIEWS, ...(later ? LATER : [])].filter(([n]) => !ONLY || ONLY.includes(n));
  for (const [name, hash, act] of views) {
    if (theme !== 'obsidian' && ['mitteilungen', 'hilfe', 'council-ops', 'council-insights', 'raum'].includes(name)) continue;
    await p.goto(`./#${hash}`);
    if (promo) await p.addStyleTag({ content: '.demobar { display: none }' });
    await p.waitForTimeout(500);
    try {
      if (act) await act(p);
      await p.waitForTimeout(350);
    } catch (e) {
      console.log(`${name}: ${(e as Error).message.split('\n')[0]}`);
    }
    await p.screenshot({ path: `${OUT}/${size}-${theme}-${name}.png` });
    await p.keyboard.press('Escape');
    await p.reload();
    await p.locator('main').waitFor();
  }
  await ctx.close();
}

test('pictures', async ({ browser }) => {
  mkdirSync(OUT, { recursive: true });
  const { page } = await team(browser, 'Leuchtturm', 'owner');
  await seed('Leuchtturm');
  const state = await page.context().storageState();
  await page.context().close();
  // Settings belong to the account, so one theme after the other; both sizes of one theme together.
  for (const theme of (process.env.THEMES ?? 'obsidian,saphir,platin').split(',')) await Promise.all([shoot(browser, state, theme, 'phone'), shoot(browser, state, theme, 'desktop')]);
});
