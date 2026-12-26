import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { housekeeping } from '../src/housekeeping';
import { sendReminders } from '../src/events';
import { updateReputation } from '../src/reputation';
import { eraseUser } from '../src/privacy';
import { pause, setup, type Client, type Harness } from './harness';

/** Version 0.10 against a real PostgreSQL: ModBOT, identity, dashboard, traffic, events, market. */
let t: Harness;
let owner: Client;
let admin: Client;
let mod: Client;
beforeAll(async () => {
  t = await setup({ FEATURE_MODBOT: 'true', FEATURE_TRAFFIC: 'true', FEATURE_MARKET: 'true', FEATURE_ADS: 'true', INSIGHTS_MIN_GROUP: '5' });
  owner = await t.team('Boss', 'owner');
  admin = await t.team('Verwaltung', 'administrator');
  mod = await t.team('Aufsicht', 'moderator');
}, 60_000);
afterAll(() => t?.stop());

const say = (c: Client, text: string, ch = 'r-tech', over = {}) => c.say(ch, text, over);
const join = async (nick: string, room = 'r-tech') => {
  const m = await t.member(nick);
  await m.put(`rooms/${room}/member`, { on: true });
  return m;
};
const signals = (id: string) => t.sql('select rule, step, status, detail from mod_signals where user_id = $1 order by id', [id]);
const until = async (ok: () => Promise<boolean>, ms = 4000) => {
  const end = Date.now() + ms;
  while (!(await ok())) {
    if (Date.now() > end) throw new Error('nicht eingetreten');
    await pause(30);
  }
};

describe('ModBOT stays private', () => {
  it('a command never becomes a message, neither sent nor by editing', async () => {
    const [a, b] = [await join('CmdA'), await join('CmdB')];
    const watch = await b.live('r-tech');
    const no = await say(a, '/melden CmdB');
    expect(no.status).toBe(400);
    expect(no.body.error).toBe('command');
    expect((await say(a, '  /ruhe')).status).toBe(400);
    const ok = await say(a, 'Ein normaler Satz mit /melden mittendrin');
    expect(ok.status).toBe(200);
    expect((await say(a, '/unbekannt bleibt Text')).status).toBe(200);
    const id = (await t.sql(`select id from messages where author_id = $1 order by seq limit 1`, [a.id]))[0]!.id;
    expect((await a.patch(`messages/${id}`, { text: '/blockieren CmdB' })).status).toBe(400);
    await watch.wait((e) => e.t === 'msgs' && JSON.stringify(e).includes('mittendrin'));
    expect(JSON.stringify(watch.events)).not.toMatch(/ruhe|"\/melden/);
    watch.close();
  });

  it('hints reach only the author, rise step by step, and end with people', async () => {
    const [a, b] = [await join('StepA'), await join('StepB')];
    const [la, lb] = [await a.live('r-tech'), await b.live('r-tech')];
    for (let i = 0; i < 4; i++) {
      await say(a, `Du bist ein Idiot, Nummer ${i}`);
      await until(async () => (await signals(a.id)).length === i + 1);
      // The next one counts only after half a minute.
      (t.app.ctx.modbot as unknown as { people: Map<string, { told: number }> }).people.get(a.id)!.told = 0;
    }
    const hints = la.events.filter((e) => e.t === 'modbot');
    expect(hints.map((h) => h.step)).toEqual([1, 2, 3, 4]);
    expect(lb.events.some((e) => e.t === 'modbot')).toBe(false);
    expect((await signals(a.id)).map((s) => s.status)).toEqual(['told', 'told', 'told', 'open']);
    // Nothing happened to the account: no measure, no message gone.
    expect(await t.sql('select 1 from sanctions where user_id = $1', [a.id])).toHaveLength(0);
    expect(await t.sql('select 1 from messages where author_id = $1 and deleted is not null', [a.id])).toHaveLength(0);
    // The table keeps numbers, not what was written.
    expect(JSON.stringify(await t.sql('select * from mod_signals'))).not.toMatch(/Idiot/);
    la.close();
    lb.close();
  });

  it('swearing without a target and ordinary talk lead to nothing', async () => {
    const a = await join('Calm');
    for (const s of ['So ein Idiot von Wetterfrosch im Radio', 'Moin zusammen', 'Schaut mal: https://www.example.org/seite']) await say(a, s);
    await pause(200);
    expect(await signals(a.id)).toEqual([]);
  });

  it('never looks at private conversations', async () => {
    const [a, b] = [await t.member('PrivA'), await t.member('PrivB')];
    const { befriend } = await import('./harness');
    const dm = `dm:${await befriend(a, b)}`;
    const seen = await say(a, 'Du Idiot, ich bring dich um', dm);
    expect(seen.status).toBe(200);
    await pause(200);
    expect(await signals(a.id)).toEqual([]);
  });

  it('a possible threat goes to people at once; one of them opens a normal case', async () => {
    const a = await join('Threat');
    expect(await say(a, 'Ich weiß, wo du wohnst!')).toMatchObject({ status: 200 });
    await until(async () => (await signals(a.id)).length >= 1);
    expect((await signals(a.id))[0]).toMatchObject({ rule: 'threat', step: 4, status: 'open' });
    expect((await a.get('council/modbot')).status).toBe(403);
    const q = (await mod.get('council/modbot')).body;
    const s = q.queue.find((x: { userId: string; rule: string }) => x.userId === a.id && x.rule === 'threat');
    expect(s).toMatchObject({ rule: 'threat', text: 'Ich weiß, wo du wohnst!' });
    expect(q.manage).toBe(false);
    expect((await mod.post(`council/modbot/signals/${s.id}`, { action: 'case', reason: 'kurz' })).status).toBe(400);
    const done = await mod.post(`council/modbot/signals/${s.id}`, { action: 'case', reason: 'Klingt ernst gemeint' });
    expect(done.status).toBe(200);
    expect((await mod.post(`council/modbot/signals/${s.id}`, { action: 'dismiss', reason: 'Noch einmal versucht' })).status).toBe(404);
    const c = (await t.sql('select status, priority, reporter_id, note from cases where number = $1', [done.body.number]))[0]!;
    expect(c).toMatchObject({ status: 'open', priority: 'high', reporter_id: mod.id });
    // The person who brought it in does not decide about it.
    const cid = (await t.sql('select id from cases where number = $1', [done.body.number]))[0]!.id;
    await mod.post(`council/cases/${cid}/transition`, { event: 'assign' });
    expect((await mod.post(`council/cases/${cid}/resolve`, { action: 'warn', reason: 'Selbst entschieden' })).status).toBeGreaterThanOrEqual(400);
  });

  it('several heated messages of different people call somebody to the room', async () => {
    const [a, b] = [await join('HeatA', 'r-kaffee').catch(() => join('HeatA2')), await join('HeatB')];
    const fresh = () => t.app.ctx.modbot as unknown as { people: Map<string, { told: number }> };
    for (const [who, text] of [[a, 'Du Idiot'], [b, 'Du bist selbst ein Idiot'], [a, 'Halt dein Maul du']] as [Client, string][]) {
      if (fresh().people.get(who.id)) fresh().people.get(who.id)!.told = 0;
      await who.put('rooms/r-tech/member', { on: true });
      await say(who, text);
      await pause(120);
    }
    expect((await t.sql(`select count(*)::int as n from mod_signals where rule = 'heated' and status = 'open' and user_id = any($1)`, [[a.id, b.id]]))[0]!.n).toBeGreaterThanOrEqual(1);
  });

  it('rules, rooms and commands are set by the team, checked and logged; help cannot be taken away', async () => {
    const s = (await admin.get('council/modbot')).body.settings;
    const put = (x: object, c = admin) => c.put('council/modbot', { settings: { ...s, ...x }, reason: 'Nach Rücksprache im Team' });
    expect((await put({}, mod)).status).toBe(403);
    expect((await put({ pauseAt: 9, handoverAt: 5 })).status).toBe(409);
    expect((await put({ commandsOff: ['hilfe', 'markt'] })).status).toBe(200);
    expect((await admin.get('modbot')).body.off).toEqual(['markt']);
    expect((await admin.put('council/modbot/rooms/r-tech', { active: true, hints: false, off: ['idee'] })).status).toBe(200);
    const a = await join('Silent');
    await say(a, 'Du bist ein Idiot');
    await pause(150);
    expect(await signals(a.id)).toEqual([]);
    await admin.put('council/modbot/rooms/r-tech', { active: true, hints: true, off: [] });
    await put({ commandsOff: [] });
    expect((await t.sql(`select count(*)::int as n from audit_events where action in ('modbot.settings', 'modbot.room')`))[0]!.n).toBeGreaterThanOrEqual(4);
  });

  it('articles have versions and can go back to the built-in text', async () => {
    const put = (body: string) => admin.put('council/knowledge/melden', { area: 'protection', title: 'So meldest du', body, words: '', route: '', hidden: false });
    expect((await put('Neuer Text der Hilfe, Fassung eins.')).status).toBe(200);
    await put('Neuer Text der Hilfe, Fassung zwei.');
    expect((await admin.get('modbot')).body.articles[0]).toMatchObject({ id: 'melden', body: 'Neuer Text der Hilfe, Fassung zwei.' });
    expect((await admin.get('council/knowledge/melden')).body.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect((await admin.del('council/knowledge/melden')).status).toBe(200);
    expect((await admin.get('modbot')).body.articles).toEqual([]);
  });

  it('counts only names from fixed lists, and nothing for people who object', async () => {
    const a = await t.member('CountA');
    await a.post('modbot/count', { kind: 'command', key: 'melden' });
    await a.post('modbot/count', { kind: 'help', key: 'geheime Frage an den Bot' });
    await a.post('modbot/count', { kind: 'missed', key: 'mein Name ist Hase' });
    await a.patch('prefs', { statistics: false });
    await a.post('modbot/count', { kind: 'command', key: 'app' });
    await t.app.ctx.stats.flush(t.app.ctx);
    const rows = await t.sql(`select metric, dim from metrics_daily where metric in ('modbot.command', 'modbot.help', 'modbot.missed')`);
    expect(rows).toEqual([{ metric: 'modbot.command', dim: 'melden' }]);
  });

  it('switched off, it neither answers nor watches', async () => {
    await owner.put('council/modules/modbot', { on: false, reason: 'Kurze Unterbrechung' });
    const a = await join('OffA');
    expect((await a.get('modbot')).status).toBe(503);
    await say(a, 'Ich weiß wo du wohnst');
    await pause(150);
    expect(await signals(a.id)).toEqual([]);
    expect((await a.get('reports/mine')).status).toBe(200);
    await owner.put('council/modules/modbot', { on: true, reason: 'Unterbrechung beendet' });
  });
});

describe('identity', () => {
  it('writing a lot is worth as much as writing once a day', async () => {
    const [much, little] = [await join('LevelMuch'), await join('LevelLittle')];
    await t.sql(`insert into messages (channel_id, seq, rev, author_id, text) select 'r-tech', 500000 + g, 500000 + g, $1, 'x' || g from generate_series(1, 2000) g`, [much.id]);
    await t.sql(`insert into messages (channel_id, seq, rev, author_id, text) values ('r-tech', 600000, 600000, $1, 'Moin')`, [little.id]);
    await updateReputation(t.app.ctx);
    await updateReputation(t.app.ctx);
    const [m, l] = [(await much.get('recognition')).body, (await little.get('recognition')).body];
    expect(m.progress.days).toBe(1);
    expect(m.points).toBe(l.points);
    expect(m.level).toBe(l.level);
  });

  it('two accounts that thank each other every day do not climb', async () => {
    const [a, b] = [await t.member('PairA'), await t.member('PairB')];
    await t.sql(`insert into reputation_events (user_id, kind, source, day) select $1::uuid, 'helpful-thanks', $2::uuid::text, current_date - g from generate_series(0, 200) g union all select $2::uuid, 'helpful-thanks', $1::uuid::text, current_date - g from generate_series(0, 200) g`, [a.id, b.id]);
    await updateReputation(t.app.ctx);
    const r = (await a.get('recognition')).body;
    expect(r.score).toBeLessThanOrEqual(3);
    expect(r.rank).toBe('member');
  });

  it('few friends with many points do not make a rank, enough people do; level and rank open no door', async () => {
    const a = await t.member('RankFew');
    await t.sql(`insert into reputation_events (user_id, kind, source, day) select $1, 'helpful-thanks', p::text, current_date - d from (values (gen_random_uuid()), (gen_random_uuid())) x (p), generate_series(0, 30) d`, [a.id]);
    await t.sql(`insert into reputation_events (user_id, kind, source, day) select $1, 'reviewed-contribution', 'q' || g, current_date from generate_series(1, 5) g`, [a.id]);
    await updateReputation(t.app.ctx);
    expect((await a.get('recognition')).body).toMatchObject({ rank: 'member', people: 2 });
    await t.sql(`insert into reputation_events (user_id, kind, source, day) select $1, 'helpful-thanks', gen_random_uuid()::text, current_date from generate_series(1, 100)`, [a.id]);
    await updateReputation(t.app.ctx);
    expect((await a.get('recognition')).body.rank).toBe('ambassador');
    expect((await a.get('council/cases')).status).toBe(403);
    expect((await a.get('bootstrap')).body).toMatchObject({ council: false, me: { grants: [] } });
  });

  it('shows what was chosen and unlocked, nothing else; the team badge always stays', async () => {
    const a = await t.member('LookA');
    const viewer = await t.member('LookViewer');
    const seen = async (id = a.id) => (await viewer.get(`people/${id}`)).body;
    let r = (await a.put('look', { frame: 'polar', tint: 'sand', badges: ['bugfinder'], title: 'founder', showLevel: true, rank: 'legacy' })).body.look;
    expect(r).toEqual({ tint: 'sand', showLevel: true });
    expect(await seen()).toMatchObject({ level: 1, look: { tint: 'sand' }, rank: 'member' });
    await admin.post(`council/accounts/${a.id}/recognition`, { title: 'bugfinder', reason: 'Hat einen Fehler gefunden' });
    await admin.post(`council/accounts/${a.id}/recognition`, { title: 'nordlicht', reason: 'Stammtisch in Kiel gegründet' });
    expect((await admin.post(`council/accounts/${a.id}/recognition`, { title: 'nordlicht', reason: 'Stammtisch in Kiel gegründet' })).status).toBe(400);
    r = (await a.put('look', { badges: ['bugfinder'], title: 'nordlicht', hideRank: true })).body.look;
    expect(r).toEqual({ badges: ['bugfinder'], title: 'nordlicht', hideRank: true });
    const p = await seen();
    expect(p).toMatchObject({ line: 'Nordlicht', badges: [{ id: 'bugfinder', name: 'Bugfinder' }] });
    expect(p.rank).toBeUndefined();
    // 0.9.0 does not know this title: the old column stays empty instead of breaking its profile page.
    expect((await t.sql('select title, titles from profiles where user_id = $1', [a.id]))[0]).toEqual({ title: null, titles: ['early-member'] });
    await admin.put('look', { tint: 'sand' });
    const team = await seen(admin.id);
    expect(team.look).toBeUndefined();
    expect(team.teamBadge).toBeTruthy();
    // Taken back by mistake or not: it disappears from the profile as well.
    expect((await admin.post(`council/accounts/${a.id}/recognition/correct`, { award: 'nordlicht', reason: 'Versehentlich vergeben' })).status).toBe(200);
    expect((await a.get('recognition')).body.awards.some((x: { id: string; at?: number }) => x.id === 'nordlicht' && x.at)).toBe(false);
    await a.put('look', {});
    expect((await seen()).line).toBeUndefined();
  });

  it('the team manages awards and cosmetics with a reason', async () => {
    const award = { kind: 'badge', name: 'Küstenkenner', description: '', criteria: 'Vergibt das Team', glyph: 'anchor', rule: null, threshold: null, active: true, reason: 'Für den Stammtisch' };
    expect((await mod.post('council/awards', award)).status).toBe(403);
    const { id } = (await admin.post('council/awards', award)).body;
    expect(id).toBe('kuestenkenner');
    expect((await admin.post('council/awards', award)).status).toBe(400);
    expect((await admin.put(`council/awards/${id}`, { ...award, rule: 'hosted' })).status).toBe(400);
    expect((await admin.put('council/cosmetics', { off: ['sand'], reason: 'Zu blass auf Platin' })).status).toBe(200);
    const a = await t.member('OffTint');
    expect((await a.put('look', { tint: 'sand' })).body.look).toEqual({});
    await admin.put('council/cosmetics', { off: [], reason: 'Wieder freigegeben' });
    const list = (await admin.get('council/identity')).body;
    expect(list.awards.find((x: { id: string }) => x.id === id)).toMatchObject({ holders: 0, active: true });
    expect(list.ranks.find((x: { rank: string }) => x.rank === 'legacy')?.n ?? 0).toBe(0);
  });
});

describe('dashboard and quiet time', () => {
  it('keeps the own arrangement on every device, ignores what does not exist, and resets', async () => {
    const a = await t.member('DashA');
    const live = await a.live();
    expect((await a.get('dashboard')).body).toMatchObject({ custom: false, layout: { tiles: ['global', 'rooms', 'private', 'events', 'suggested', 'traffic'] } });
    await a.put('dashboard', { tiles: ['progress', 'ads', 'market', 'unbekannt', 'progress'], links: ['/termine', 'https://boese.example', '/council'] });
    await live.wait((e) => e.t === 'dash');
    const d = (await a.get('dashboard')).body;
    expect(d.layout).toEqual({ tiles: ['progress', 'ads', 'market'], links: ['/termine'] });
    expect(d.progress).toMatchObject({ level: 1, rank: 'member' });
    // Parts that are not shown are not even asked for.
    expect(d.traffic ?? null).toBeNull();
    await a.del('dashboard');
    expect((await a.get('dashboard')).body.custom).toBe(false);
    live.close();
  });
  it('a new default reaches everybody without an own arrangement', async () => {
    expect((await admin.put('council/dashboard', { layout: { tiles: ['modbot', 'global'], links: [] }, reason: 'Einstieg vereinfachen' })).status).toBe(403);
    expect((await owner.put('council/dashboard', { layout: { tiles: ['modbot', 'global'], links: [] }, reason: 'Einstieg vereinfachen' })).status).toBe(200);
    expect((await (await t.member('DashB')).get('dashboard')).body.layout.tiles).toEqual(['modbot', 'global']);
    await t.sql(`delete from settings where key = 'dashboard'`);
  });
  it('quiet time touches only the own view and ends by itself', async () => {
    const [a, b] = [await join('QuietA'), await join('QuietB')];
    await a.put('quiet', { hours: 1, pause: true, noReactions: true, people: [b.id, a.id] });
    expect((await a.get('bootstrap')).body.profile.quiet).toMatchObject({ pause: true, noReactions: true, people: [b.id] });
    // The lasting lists stay as they were.
    expect((await a.get('bootstrap')).body.muted).toEqual([]);
    expect(JSON.stringify((await b.get(`people/${a.id}`)).body)).not.toContain('quiet');
    await say(b, 'Moin @QuietA');
    await pause(200);
    expect(await t.sql(`select 1 from notices where user_id = $1 and kind = 'mention'`, [a.id])).toHaveLength(0);
    await t.sql(`update profiles set quiet = jsonb_set(quiet, '{until}', '1000') where user_id = $1`, [a.id]);
    await housekeeping(t.app.ctx);
    expect((await t.sql('select quiet from profiles where user_id = $1', [a.id]))[0]!.quiet).toBeNull();
  });
});

describe('traffic', () => {
  const report = { kind: 'jam', region: 'DE-SH', place: 'A7 Rendsburg Richtung Norden', details: '' };
  it('ends by itself, joins the same report, and two people end it', async () => {
    const [a, b, c, d] = [await t.member('RoadA'), await t.member('RoadB'), await t.member('RoadC'), await t.member('RoadD')];
    const first = await a.post('traffic', report);
    expect(first.status).toBe(200);
    expect((await b.post('traffic', { ...report, place: 'A7 Rendsburg, Richtung Norden' })).body).toEqual({ id: first.body.id, joined: true });
    expect((await a.put(`traffic/${first.body.id}/vote`, { still: true })).status).toBe(409);
    let list = (await c.get('traffic?region=DE-SH')).body.reports;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ source: 'member', still: 1, over: 0, own: false });
    expect(JSON.stringify(list)).not.toContain(a.id);
    expect(list[0].expiresAt - Date.now()).toBeLessThanOrEqual(3_600_000);
    await pause(20);
    await c.put(`traffic/${first.body.id}/vote`, { still: false });
    expect((await c.get('traffic')).body.reports).toHaveLength(1);
    await d.put(`traffic/${first.body.id}/vote`, { still: false });
    expect((await c.get('traffic')).body.reports).toHaveLength(0);
    const second = (await a.post('traffic', report)).body.id;
    await t.sql(`update traffic_reports set expires_at = now() - interval '1 second' where id = $1`, [second]);
    list = (await c.get('traffic')).body.reports;
    expect(list).toHaveLength(0);
  });
  it('official entries need a right and a source; the region is told once, only if wanted', async () => {
    const [yes, no] = [await t.member('TellYes'), await t.member('TellNo')];
    for (const m of [yes, no]) await m.put('region', { country: 'DE', region: 'DE-HH' });
    await yes.patch('prefs', { notifyTraffic: true });
    const official = { name: 'Autobahn GmbH', url: 'https://www.autobahn.de/', hours: 5 };
    expect((await yes.post('traffic', { ...report, region: 'DE-HH', official })).status).toBe(403);
    expect((await mod.post('traffic', { ...report, region: 'DE-HH', official: { ...official, url: 'http://x' } })).status).toBe(400);
    const { id } = (await mod.post('traffic', { ...report, region: 'DE-HH', official })).body;
    expect((await yes.get('traffic?region=DE-HH')).body.reports[0]).toMatchObject({ source: 'official', sourceName: 'Autobahn GmbH' });
    const got = (u: Client) => t.sql(`select 1 from notices where user_id = $1 and kind = 'traffic'`, [u.id]);
    expect(await got(yes)).toHaveLength(1);
    expect(await got(no)).toHaveLength(0);
    expect((await yes.put(`traffic/${id}/vote`, { still: false })).status).toBe(409);
    expect((await mod.post(`council/traffic/${id}`, { status: 'removed', reason: 'Meldung aufgehoben' })).status).toBe(200);
  });
  it('a report about it ends in the same cases, and removing works there', async () => {
    const [a, b] = [await t.member('RoadLiar'), await t.member('RoadWitness')];
    const { id } = (await a.post('traffic', { ...report, region: 'DE-NI', details: 'Alles frei erfunden' })).body;
    expect((await b.post('reports', { category: 'misinformation', object: { type: 'traffic', id } })).status).toBeLessThan(500);
    const cat = (await t.sql(`select category from cases where object_id = $1`, [id]))[0];
    const number = cat ? undefined : (await b.post('reports', { category: 'spam', object: { type: 'traffic', id } })).body.number;
    if (!cat) expect(number).toBeGreaterThan(0);
    expect((await b.get('reports/mine')).body[0]).toMatchObject({ what: 'traffic', state: 'received' });
    const c = (await t.sql('select id from cases where object_id = $1', [id]))[0]!.id;
    await mod.post(`council/cases/${c}/transition`, { event: 'assign' });
    await mod.post(`council/cases/${c}/transition`, { event: 'start-review' });
    const r = await mod.post(`council/cases/${c}/resolve`, { action: 'remove-message', reason: 'Frei erfundene Meldung' });
    expect(r.status).toBe(200);
    expect((await b.get('traffic?region=DE-NI')).body.reports).toEqual([]);
    expect((await b.get('reports/mine')).body[0]).toMatchObject({ state: 'done' });
  });
});

describe('events', () => {
  const plan = (over = {}) => ({ title: 'Stammtisch Kiel', description: 'Erstes Treffen', audience: 'community', category: 'treffen', region: 'DE-SH', place: 'Kiel, Hafen', startsAt: Date.now() + 86_400_000, hours: 2, ...over });
  it('suggested, approved, answered, moved and called off', async () => {
    const [a, b] = [await t.member('HostA'), await t.member('GuestB')];
    expect((await a.post('events', plan({ place: '' }))).status).toBe(400);
    const { id, status } = (await a.post('events', plan())).body;
    expect(status).toBe('submitted');
    expect((await b.get('events/all')).body.events).toEqual([]);
    expect((await b.put(`events/${id}/answer`, { state: 'going' })).status).toBe(404);
    expect((await admin.post(`council/events/${id}`, { approve: true, reason: 'Passt gut zur Region' })).status).toBe(200);
    expect((await b.put(`events/${id}/answer`, { state: 'going' })).status).toBe(200);
    const seen = (await a.get('events/all?region=DE-SH&q=stamm')).body.events[0];
    expect(seen).toMatchObject({ going: 1, audience: 'community', own: true });
    // How many, never who.
    expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${b.id}|GuestB`));
    expect((await b.get('events/all?show=mine')).body.events[0]).toMatchObject({ mine: 'going', reminder: true });
    expect((await b.patch(`events/${id}`, { place: 'Woanders', note: 'Gehört mir nicht' })).status).toBe(404);
    expect((await a.patch(`events/${id}`, { place: 'Kiel, Schilksee', note: 'Neuer Ort: Schilksee' })).status).toBe(200);
    const texts = async () => (await b.get('notices')).body.items.filter((n: { kind: string }) => n.kind === 'event').map((n: { text: string }) => n.text).join();
    expect(await texts()).toContain('Neuer Ort');
    await b.patch('prefs', { notifyEvents: false });
    expect((await a.post(`events/${id}/cancel`, { reason: 'Leider krank geworden' })).status).toBe(200);
    expect(await texts()).toContain('abgesagt');
    expect((await b.get('events/all')).body.events).toEqual([]);
  });
  it('commercial events name their provider and wait for another person', async () => {
    expect((await admin.post('council/events', plan({ audience: 'commercial' }))).status).toBe(400);
    const r = (await admin.post('council/events', plan({ audience: 'commercial', provider: 'Musterhalle GmbH, Kiel', title: 'Messe' }))).body;
    expect(r.status).toBe('submitted');
    expect((await admin.post(`council/events/${r.id}`, { approve: true, reason: 'Selbst freigegeben' })).status).toBe(403);
    expect((await owner.post(`council/events/${r.id}`, { approve: true, reason: 'Anbieter geprüft' })).status).toBe(200);
  });
  it('reminds once, also without a room', async () => {
    const a = await t.member('RemindA');
    const { id } = (await admin.post('council/events', plan({ title: 'Gleich gehts los' }))).body;
    await a.put(`events/${id}/answer`, { state: 'going' });
    await t.sql(`update community_events set starts_at = now() + interval '5 minutes', ends_at = now() + interval '1 hour' where id = $1`, [id]);
    expect(await sendReminders(t.app.ctx)).toBe(1);
    expect(await sendReminders(t.app.ctx)).toBe(0);
  });
});

describe('market', () => {
  const item = (over = {}) => ({ kind: 'offer', category: 'haushalt', title: 'Bücherregal aus Kiefer', body: 'Gut erhalten, selbst abholen.', price: '20 Euro', region: 'DE-SH', city: 'Kiel', provider: '', link: '', days: 14, ...over });
  it('first entry waits for the team, later ones appear at once unless something needs a look', async () => {
    const [a, b] = [await t.member('SellA'), await t.member('BuyB')];
    const one = (await a.post('market', item())).body;
    expect(one).toMatchObject({ status: 'review' });
    expect((await b.get('market')).body.items).toEqual([]);
    expect((await a.get('market?show=own')).body.items[0]).toMatchObject({ status: 'review', own: true });
    expect((await mod.post(`council/market/${one.id}`, { approve: true })).status).toBe(200);
    expect((await b.get('market?region=DE-SH&q=regal')).body.items[0]).toMatchObject({ title: 'Bücherregal aus Kiefer', authorId: a.id });
    expect((await a.post('market', item())).status).toBe(409);
    expect((await a.post('market', item({ title: 'Zwei Fahrräder für Kinder', category: 'fahrzeuge' }))).body.status).toBe('active');
    expect((await a.post('market', item({ title: 'Altes Telefon, siehe Text', body: 'Schreib mir auf WhatsApp 0171 2345678', category: 'technik' }))).body.status).toBe('review');
    expect((await a.post('market', item({ title: 'Mit einem Link dabei', link: 'https://shop.example' }))).status).toBe(400);
    // Whoever is blocked sees nothing of the other side.
    await a.put(`people/${b.id}/block`, { on: true });
    expect((await b.get('market')).body.items).toEqual([]);
  });
  it('advertising is separate, names its provider and is released by somebody else', async () => {
    const shop = await t.member('ShopA');
    const ad = item({ kind: 'ad', category: 'gastronomie', title: 'Mittagstisch am Hafen', provider: '', link: 'https://example.org/' });
    expect((await shop.post('market', ad)).status).toBe(400);
    const { id } = (await shop.post('market', { ...ad, provider: 'Hafenküche, Kai 1, 24103 Kiel' })).body;
    expect((await mod.post(`council/market/${id}`, { approve: true })).status).toBe(403);
    expect((await admin.post(`council/market/${id}`, { approve: true })).status).toBe(200);
    expect((await mod.get('market')).body.items.some((x: { id: string }) => x.id === id)).toBe(false);
    expect((await mod.get('market?show=ads')).body.items.map((x: { id: string }) => x.id)).toEqual([id]);
    const own = (await admin.post('market', { ...ad, title: 'Eigene Anzeige der Leitung', provider: 'Leitung, Musterweg 1, Kiel' })).body.id;
    expect((await admin.post(`council/market/${own}`, { approve: true })).status).toBe(403);
    await owner.put('council/modules/ads', { on: false, reason: 'Anzeigen pausieren' });
    expect((await mod.get('market?show=ads')).body.items).toEqual([]);
    expect((await shop.post('market', { ...ad, title: 'Noch eine Anzeige', provider: 'Hafenküche, Kai 1, 24103 Kiel' })).status).toBe(503);
    await owner.put('council/modules/ads', { on: true, reason: 'Anzeigen wieder an' });
  });
  it('expires, tells the author, and can be extended', async () => {
    const a = await t.member('SellExp');
    const { id } = (await a.post('market', item({ title: 'Gartenstühle abzugeben' }))).body;
    await mod.post(`council/market/${id}`, { approve: true });
    await t.sql(`update listings set expires_at = now() - interval '1 minute' where id = $1`, [id]);
    expect((await mod.get('market')).body.items.some((x: { id: string }) => x.id === id)).toBe(false);
    await housekeeping(t.app.ctx);
    expect((await t.sql(`select 1 from notices where user_id = $1 and kind = 'market' and text like '%abgelaufen%'`, [a.id]))).toHaveLength(1);
    expect((await a.post(`market/${id}`, { action: 'extend' })).status).toBe(200);
    expect((await mod.get('market')).body.items.some((x: { id: string }) => x.id === id)).toBe(true);
  });
});

describe('modules, figures and privacy', () => {
  it('a module that is off answers nothing and disappears from the dashboard', async () => {
    const a = await t.member('ZeroOne');
    await a.put('dashboard', { tiles: ['traffic', 'market', 'global'], links: [] });
    for (const m of ['traffic', 'market']) await owner.put(`council/modules/${m}`, { on: false, reason: 'Nicht mehr freigegeben' });
    expect((await a.get('traffic')).status).toBe(503);
    expect((await a.get('market')).status).toBe(503);
    expect((await a.get('config')).body).toMatchObject({ traffic: false, market: false, ads: false });
    expect((await a.get('dashboard')).body.layout.tiles).toEqual(['global']);
    for (const m of ['traffic', 'market']) await owner.put(`council/modules/${m}`, { on: true, reason: 'Wieder freigegeben' });
  });
  it('figures are sums, small groups stay hidden, no text of a member is in them', async () => {
    const f = (await owner.get('council/insights?days=7')).body;
    expect(f.modbot.commands.length).toBeGreaterThan(0);
    expect(f.identity.levels.every((l: { n: number | null }) => l.n === null || l.n === 0 || l.n >= 5)).toBe(true);
    const text = JSON.stringify([f.modbot, f.identity, f.dashboard, f.traffic, f.events, f.market]);
    expect(text).not.toMatch(/Bücherregal|Stammtisch|Rendsburg|Hafenküche|Idiot/);
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });
  it('the own export contains everything, and deleting the account removes it', async () => {
    const a = await join('EraseMe');
    await a.put('dashboard', { tiles: ['global'], links: [] });
    await a.put('look', { tint: 'sand' });
    await a.put('quiet', { hours: 1 });
    await a.post('traffic', { kind: 'hazard', region: 'DE-BY', place: 'Eis auf der B2', details: '' });
    await a.post('market', { kind: 'request', category: 'technik', title: 'Suche alten Plattenspieler', body: 'Gern auch defekt, hole ab.', price: '', city: '', provider: '', link: '', days: 7 });
    await t.sql(`insert into user_progress (user_id, days) values ($1, 3) on conflict do nothing`, [a.id]);
    await t.sql(`insert into mod_signals (room_id, rule, user_id, step, detail) values ('r-tech', 'flood', $1, 1, '9 Nachrichten')`, [a.id]);
    await t.sql(`insert into user_awards (user_id, award_id) values ($1, 'danke') on conflict do nothing`, [a.id]);
    const e = (await a.get('export')).body;
    expect({ ...e, nachrichten: [] }).toMatchObject({ profil: { darstellung: { tint: 'sand' } }, meinOnyviq: { layout: { tiles: ['global'] } }, verkehr: { meldungen: [{ place: 'Eis auf der B2' }] }, markt: [{ title: 'Suche alten Plattenspieler' }], fortschritt: { beteiligung: { tage: 3 } } });
    expect(e.hinweiseVonModbot[0]).toMatchObject({ regel: 'flood', detail: '9 Nachrichten' });
    await eraseUser(t.app.ctx, a.id);
    // Every column of every table that points to an account: only the shell and the record of the team remain.
    const cols = await t.sql(`select c.conrelid::regclass::text as tab, a.attname as col from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] where c.contype = 'f' and c.confrelid = 'users'::regclass`);
    const left: string[] = [];
    for (const { tab, col } of cols) if ((await t.sql(`select 1 from ${tab} where ${col} = $1 limit 1`, [a.id])).length) left.push(`${tab}.${col}`);
    expect(left.sort()).toEqual(['messages.author_id', 'profiles.user_id'].filter((x) => left.includes(x)));
    expect((await t.sql('select look, level, quiet from profiles where user_id = $1', [a.id]))[0]).toEqual({ look: {}, level: 1, quiet: null });
  });
});
