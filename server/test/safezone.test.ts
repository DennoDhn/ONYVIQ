import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { Proofs } from '../src/proofs';
import { setup, type Client, type Harness } from './harness';

/** The protected area: closed until everything is in place, and discreet once it is open. */
let t: Harness;
let owner: Client;
let admin: Client;
let mod: Client;
let trust: Client;
let guardA: Client;
let guardB: Client;
let room: string;
const why = 'Begründung für den Test';
beforeAll(async () => {
  t = await setup({ FEATURE_SAFE_ZONE: 'true' });
  owner = await t.team('Olga', 'owner');
  admin = await t.team('Adam', 'administrator');
  mod = await t.team('Moda', 'moderator');
});
afterAll(() => t.stop());
const status = async (p: Promise<{ status: number }>) => (await p).status;
const ids = async (c: Client) => (await c.get('bootstrap')).body.rooms.map((r: { id: string }) => r.id);

async function admitted(nick: string, alias?: string) {
  const c = await t.member(nick);
  const id = (await c.post('areas/safe-zone/apply', { note: 'Ich möchte dazugehören.' })).status;
  expect(id).toBe(200);
  const r = (await trust.get('council/access')).body.requests.find((x: { userId: string }) => x.userId === c.id);
  expect(await status(trust.post(`council/access/requests/${r.id}`, { approve: true, reason: why }))).toBe(200);
  expect(await status(c.patch('areas/safe-zone', alias ? { alias, useAlias: true, confirm: true } : { useAlias: false, confirm: true }))).toBe(200);
  return c;
}

describe('closed by default', () => {
  it('real operation refuses simulated proofs and an unapproved area', () => {
    const base = { APP_ENV: 'alpha', APP_ORIGIN: 'https://example.org', DATABASE_URL: 'postgres://x', APP_SECRET: 'x'.repeat(48) };
    const problem = (env: object) => {
      try {
        loadConfig({ ...base, ...env } as Record<string, string>);
        return '';
      } catch (e) {
        return (e as Error).message;
      }
    };
    expect(problem({ FEATURE_SAFE_ZONE: 'true' })).toContain('PROTECTED_AREAS_APPROVED');
    expect(problem({ FEATURE_TRUST: 'true' })).toContain('PROTECTED_AREAS_APPROVED');
    expect(problem({ PROOF_PROVIDER: 'test' })).toContain('PROOF_PROVIDER=test');
    // Even if such a configuration came through, the provider would not exist.
    for (const APP_ENV of ['alpha', 'production'] as const) expect(new Proofs({ APP_ENV, PROOF_PROVIDER: 'test' }).accepted()).toEqual([]);
    expect(new Proofs({ APP_ENV: 'test', PROOF_PROVIDER: 'test' }).accepted()).toEqual(['test']);
  });

  it('nobody sees anything of it, and it only opens when all conditions are met', async () => {
    const m = await t.member('Neugierig');
    const boot = (await m.get('bootstrap')).body;
    expect(boot.areas).toEqual([]);
    expect(boot.features.safeZone).toBe(false);
    expect(await status(m.post('areas/safe-zone/apply', {}))).toBe(404);
    expect(await status(m.get('council/areas'))).toBe(403);
    expect(await status(mod.get('council/areas'))).toBe(403);
    const refused = await owner.post('council/areas/safe-zone/open', { open: true, reason: why });
    expect(refused.status).toBe(409);
    expect(refused.body.message).toContain('Aufnahmeverfahren beschrieben');
    expect(refused.body.message).toContain('Freigabe vermerkt');
    // One person alone cannot decide and also judge the complaints about it.
    await t.sql('update users set role_checked_at = null where id = $1', [admin.id]);
    expect((await owner.post('council/areas/safe-zone/open', { open: true, reason: why })).body.message).toContain('eine andere über Beschwerden');
    await t.sql('update users set role_checked_at = now() where id = $1', [admin.id]);

    [guardA, guardB] = [await t.areaTeam('Gesa', 'senior-moderator'), await t.areaTeam('Britta', 'moderator')];
    trust = await t.areaTeam('Vera', 'trustreviewer');
    await admin.patch('council/areas/safe-zone', { admission: 'Schreib uns kurz, warum du dazugehören möchtest. Zwei Personen lesen deinen Antrag. Du bekommst innerhalb einer Woche Antwort.', releaseNote: 'Testfreigabe, nur für diese Umgebung', memberDays: 180, reason: why });
    expect((await admin.get('council/areas')).body.areas[0].checks.filter((c: { ok: boolean }) => !c.ok)).toEqual([]);
    expect(await status(admin.post('council/areas/safe-zone/open', { open: true, reason: why }))).toBe(200);
    expect((await m.get('bootstrap')).body.areas[0]).toMatchObject({ id: 'safe-zone', state: 'none' });
    room = (await admin.post('rooms', { name: 'Ankommen', description: 'Hier fangen wir gemeinsam an.', topicId: 't-sz-austausch' })).body.id;
    expect(room).toBe('r-ankommen');
  });
});

describe('admission', () => {
  it('own procedure, own decision, no way around it', async () => {
    const m = await t.member('Wartend');
    for (const c of [m, owner, admin, mod, trust]) {
      expect(await ids(c)).not.toContain(room);
      expect(await status(c.get(`channels/${room}/messages`))).toBe(404);
      expect(JSON.stringify((await c.get('communities')).body)).not.toContain('Gewalterfahrungen');
    }
    // A clearance for a single room does not replace belonging to the area.
    await t.sql(`insert into room_access (room_id, user_id, via) values ($1, $2, 'assignment')`, [room, m.id]);
    expect(await status(m.get(`channels/${room}/messages`))).toBe(404);
    await m.post('areas/safe-zone/apply', { note: 'Bitte aufnehmen' });
    expect((await m.get('bootstrap')).body.areas[0].state).toBe('pending');
    const id = (await trust.get('council/access')).body.requests.find((x: { userId: string }) => x.userId === m.id).id;
    for (const c of [admin, mod, guardA]) expect(await status(c.post(`council/access/requests/${id}`, { approve: true, reason: why }))).toBe(403);
    await trust.post(`council/access/requests/${id}`, { approve: false, reason: 'Der Antrag blieb unklar' });
    expect((await m.get('bootstrap')).body.areas[0].state).toBe('rejected');
    expect(await status(m.post('areas/safe-zone/apply', {}))).toBe(403);
  });

  it('settings come first: no writing before the person has decided how to appear', async () => {
    const m = await t.member('Langsam');
    await m.post('areas/safe-zone/apply', {});
    const id = (await trust.get('council/access')).body.requests.find((x: { userId: string }) => x.userId === m.id).id;
    await trust.post(`council/access/requests/${id}`, { approve: true, reason: why });
    expect((await m.get('bootstrap')).body.areas[0]).toMatchObject({ state: 'member', settings: { useAlias: true, noRequests: true, confirmed: false } });
    expect(await status(m.put(`rooms/${room}/member`, { on: true, accept: true }))).toBe(200);
    expect((await m.say(room, 'zu früh')).body.error).toBe('not_settled');
    expect(await status(m.patch('areas/safe-zone', { confirm: true }))).toBe(400);
    expect(await status(m.patch('areas/safe-zone', { alias: 'Langsam', confirm: true }))).toBe(409);
    expect(await status(m.patch('areas/safe-zone', { alias: 'Regenlicht', confirm: true }))).toBe(200);
    expect(await status(m.say(room, 'jetzt'))).toBe(200);
    expect(await status(m.patch('areas/safe-zone', { alias: 'Sonnenlicht' }))).toBe(403);
  });
});

describe('pseudonyms', () => {
  it('the account behind one appears nowhere: messages, answers, reactions, live, search, notices, people', async () => {
    const [anna, bea] = [await admitted('AnnaKonto', 'Mondblume'), await admitted('BeaKonto')];
    for (const c of [anna, bea]) await c.put(`rooms/${room}/member`, { on: true, accept: true });
    const live = await bea.live(room);
    const beas = (await bea.say(room, 'Hallo zusammen')).body;
    const sent = (await anna.say(room, 'Ich erzähle etwas', { replyToId: beas.id })).body;
    await anna.put(`messages/${beas.id}/reactions`, { kind: 'respect', on: true });
    expect(sent.authorId).toMatch(/^a:/);
    await live.waitText('Ich erzähle etwas');
    await live.until(() => live.messages().some((m) => m.id === beas.id && Object.keys(m.reactions).length));
    await bea.put(`messages/${sent.id}/saved`, { on: true });
    const everything = [
      JSON.stringify(live.events),
      JSON.stringify((await bea.get(`channels/${room}/messages`)).body),
      JSON.stringify((await bea.get(`channels/${room}/changes?since=0`)).body),
      JSON.stringify((await bea.get(`channels/${room}/search?q=erz%C3%A4hle`)).body),
      JSON.stringify((await bea.get('notices')).body),
      JSON.stringify((await bea.get('bootstrap')).body),
      JSON.stringify((await bea.get('export')).body),
      JSON.stringify((await guardA.get(`rooms/${room}/members`)).body),
    ].join('\n');
    expect(everything).toContain('Mondblume');
    expect(everything).not.toContain(anna.id);
    expect(everything).not.toContain('AnnaKonto');
    // The reply arrived, without a name.
    const n = (await bea.get('notices')).body.items[0];
    expect(n).toMatchObject({ kind: 'reply' });
    expect(n.actorId).toBeUndefined();
    // Anna recognises her own words.
    expect((await anna.get('bootstrap')).body.rooms.find((r: { id: string }) => r.id === room).self).toEqual({ id: sent.authorId, nick: 'Mondblume', on: true });
    expect(await status(anna.patch(`messages/${sent.id}`, { text: 'Ich erzähle mehr' }))).toBe(200);
    // A message written under one setting is refused after a change, instead of appearing under the other name.
    expect((await anna.post('messages', { channelId: room, clientId: crypto.randomUUID(), text: 'liegen geblieben', alias: false })).body.error).toBe('alias_changed');
    // Nobody can write to a pseudonym or look it up.
    expect(await status(bea.post('conversations', { peerId: sent.authorId }))).toBe(400);
    expect(await status(bea.get(`people/${sent.authorId}`))).toBe(404);
    // Who is typing is not told here.
    anna.live(room).then((l) => l.send({ t: 'typing', c: room, on: true }));
    await new Promise((r) => setTimeout(r, 1300));
    expect(live.events.some((e) => e.t === 'typing')).toBe(false);
    live.close();
  });

  it('a report reaches the moderators of the area, who can act', async () => {
    const [c1, c2] = [await admitted('Unruhig', 'Sturmwind'), await admitted('Aufmerksam', 'Leuchtturm')];
    for (const c of [c1, c2]) await c.put(`rooms/${room}/member`, { on: true, accept: true });
    const m = (await c1.say(room, 'verletzender Satz')).body;
    const other = (await c2.say(room, 'eigene Worte')).body;
    expect(await status(c2.post('reports', { category: 'harassment', subjectId: m.authorId }))).toBe(400);
    // Guessing the account behind it is answered like any wrong pairing.
    expect(await status(c2.post('reports', { category: 'harassment', subjectId: c1.id, messageId: m.id }))).toBe(404);
    expect(await status(c2.post('reports', { category: 'harassment', subjectId: other.authorId, messageId: other.id }))).toBe(400);
    expect(await status(c2.post('reports', { category: 'harassment', subjectId: m.authorId, messageId: m.id }))).toBe(200);
    for (const c of [mod, admin, owner]) expect(JSON.stringify((await c.get('council/cases')).body)).not.toContain('verletzender');
    const k = (await guardB.get('council/cases')).body.cases.find((x: { messageId: string }) => x.messageId === m.id);
    expect(k.sealed).toBe(true);
    await guardB.post(`council/cases/${k.id}/transition`, { event: 'assign' });
    expect(await status(guardB.post(`council/cases/${k.id}/resolve`, { action: 'warn', reason: why, removeMessage: true }))).toBe(200);
    // Exclusion: at once, for good, with a way to object.
    const live = await c1.live(room);
    expect(await status(guardB.post('council/access/revoke', { kind: 'area', userId: c1.id, target: 'safe-zone', reason: 'Wiederholte Verletzung', exclude: true }))).toBe(200);
    await live.wait((e) => e.t === 'closed');
    live.close();
    expect(await status(c1.get(`channels/${room}/messages`))).toBe(404);
    expect((await c1.get('bootstrap')).body.areas[0].state).toBe('excluded');
    expect((await c1.post('areas/safe-zone/apply', {})).body.error).toBe('excluded');
    const d = (await c1.get('trust')).body.decisions[0];
    expect(d).toMatchObject({ outcome: 'excluded', reason: 'Wiederholte Verletzung' });
    expect(await status(c1.post(`trust/decisions/${d.id}/complaint`, { text: 'Bitte prüft das noch einmal.' }))).toBe(200);
    expect(await status(admin.post(`council/access/complaints/${d.id}`, { overturn: true, answer: why }))).toBe(200);
    expect(await status(c1.get(`channels/${room}/messages`))).toBe(200);
  });
});

describe('protection of members', () => {
  it('no new contact requests by default, without telling why', async () => {
    const [m, stranger] = [await admitted('Geschuetzt', 'Abendrot'), await t.member('Anklopfer')];
    const r = await stranger.post('conversations', { peerId: m.id });
    expect([r.status, r.body.message]).toEqual([403, 'Geschuetzt nimmt zurzeit keine Anfrage von dir an.']);
    await m.patch('areas/safe-zone', { noRequests: false });
    expect(await status(stranger.post('conversations', { peerId: m.id }))).toBe(200);
  });

  it('leaving works at once; closing the area ends everything for everybody', async () => {
    const [a, b, a2] = [await admitted('Geht', 'Weitblick'), await admitted('Bleibt', 'Standhaft'), await admitted('Woanders', 'Ausblick')];
    expect(await status(a.post('areas/safe-zone/leave'))).toBe(200);
    expect(await status(a.get(`channels/${room}/messages`))).toBe(404);
    const live = await b.live(room);
    const elsewhere = await a2.live('global');
    await admin.post('council/areas/safe-zone/open', { open: false, reason: why });
    await live.wait((e) => e.t === 'closed');
    await elsewhere.wait((e) => e.t === 'me');
    live.close();
    elsewhere.close();
    expect(await ids(b)).not.toContain(room);
    expect((await b.get('bootstrap')).body.areas).toEqual([]);
    expect(await status(guardA.get(`channels/${room}/messages`))).toBe(404);
    await admin.post('council/areas/safe-zone/open', { open: true, reason: why });
    expect(await ids(b)).toContain(room);
  });

  it('erasing an account leaves an empty shell behind the pseudonym', async () => {
    const m = await admitted('Verschwindet', 'Nebelkind');
    await m.put(`rooms/${room}/member`, { on: true, accept: true });
    const id = (await m.say(room, 'bald weg')).body.id;
    const { eraseUser } = await import('../src/privacy');
    await eraseUser(t.app.ctx, m.id);
    const page = (await guardA.get(`channels/${room}/messages`)).body;
    const msg = page.items.find((x: { id: string }) => x.id === id);
    expect(msg).toMatchObject({ text: '', deleted: 'author' });
    expect(msg.authorId).toMatch(/^a:/);
    expect(JSON.stringify(page)).not.toContain('Nebelkind');
    expect(JSON.stringify(page)).not.toContain(m.id);
    expect(await t.sql('select 1 from area_aliases where user_id = $1', [m.id])).toEqual([]);
  });
});
