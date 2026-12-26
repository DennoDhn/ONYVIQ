import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanJpeg } from '../src/media';
import { housekeeping } from '../src/housekeeping';
import { befriend, setup, type Client, type Harness } from './harness';

let t: Harness;
let mod: Client;
let senior: Client;
let owner: Client;
const why = 'Verstoß gegen die Regeln';
const pushed: { endpoint: string; payload: string }[] = [];
beforeAll(async () => {
  t = await setup({ FEATURE_PRIVATE_IMAGES: 'true', VAPID_PUBLIC_KEY: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', VAPID_PRIVATE_KEY: 'UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls', VAPID_SUBJECT: 'mailto:x@example.org' }, {
    push: async (s, payload) => {
      if (s.endpoint.endsWith('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
      pushed.push({ endpoint: s.endpoint, payload });
    },
  });
  [mod, senior, owner] = [await t.team('Moda', 'moderator'), await t.team('Sena', 'senior-moderator'), await t.team('Olga', 'owner')];
});
afterAll(() => t.stop());

async function reported(nick: string, category = 'harassment', channel = 'global') {
  const [subject, reporter] = [await t.member(nick), await t.member(`${nick}.Melder`)];
  if (channel !== 'global') await subject.put(`rooms/${channel}/member`, { on: true });
  const m = (await subject.say(channel, `Text von ${nick}`)).body;
  expect((await reporter.post('reports', { category, subjectId: subject.id, messageId: m.id, note: 'Bitte ansehen' })).status).toBe(200);
  const c = (await senior.get('council/cases')).body.cases.find((x: { subjectId: string }) => x.subjectId === subject.id);
  return { subject, reporter, m, c };
}
const take = async (who: Client, id: string) => expect((await who.post(`council/cases/${id}/transition`, { event: 'assign' })).status).toBe(200);
const resolve = (who: Client, id: string, action: string, o = {}) => who.post(`council/cases/${id}/resolve`, { action, reason: why, ...o });

describe('decisions take effect', () => {
  it('timeout: stops writing at once and ends by itself', async () => {
    const { subject, m, c } = await reported('Laut');
    const live = await subject.live('global');
    await take(mod, c.id);
    expect((await resolve(mod, c.id, 'timeout', { hours: 2, removeMessage: true })).status).toBe(200);
    await live.wait((e) => e.t === 'me');
    await live.until(() => live.messages().some((x) => x.id === m.id && x.deleted === 'moderation'));
    const r = await subject.say('global', 'trotzdem');
    expect([r.status, r.body.error]).toEqual([403, 'timeout']);
    expect((await subject.patch(`messages/${m.id}`, { text: 'neu' })).status).toBe(403);
    expect((await subject.get('bootstrap')).body.me.sanctions[0]).toMatchObject({ kind: 'timeout', reason: why });
    await t.sql("update sanctions set expires_at = now() - interval '1 second' where user_id = $1", [subject.id]);
    expect((await subject.say('global', 'wieder da')).status).toBe(200);
    live.close();
  });
  it('suspension: closes live sessions, locks everything except appeal, export and deletion', async () => {
    const { subject, c } = await reported('Uebel');
    const live = await subject.live('global');
    await take(mod, c.id);
    expect((await resolve(mod, c.id, 'suspend')).status).toBe(403);
    expect((await resolve(senior, c.id, 'suspend')).status).toBe(200);
    await live.until(() => live.closed === 4403);
    expect((await subject.say('global', 'x')).body.error).toBe('locked');
    expect((await subject.get('channels/global/messages')).status).toBe(403);
    await expect(subject.live()).rejects.toThrow();
    const boot = (await subject.get('bootstrap')).body;
    expect(boot).toMatchObject({ locked: true, me: { suspended: true } });
    expect(boot.rooms).toBeUndefined();
    expect((await subject.get('export')).status).toBe(200);
    const s = boot.me.sanctions[0];
    expect((await subject.post(`sanctions/${s.id}/appeal`, { text: 'Das war ein Missverständnis.' })).status).toBe(200);
    expect((await subject.post(`sanctions/${s.id}/appeal`, { text: 'Noch einmal, bitte.' })).status).toBe(409);
    const [a] = (await owner.get('council/appeals')).body.appeals;
    expect((await senior.post(`council/appeals/${a.id}`, { overturn: true, answer: 'Ich prüfe mich selbst' })).status).toBe(403);
    expect((await owner.post(`council/appeals/${a.id}`, { overturn: true, answer: 'Sperre war zu streng' })).status).toBe(200);
    expect((await subject.say('global', 'danke')).status).toBe(200);
  });
  it('room ban, restriction and warning', async () => {
    const a = await reported('Raumstoerer', 'spam', 'r-tech');
    const live = await a.subject.live('r-tech');
    await take(mod, a.c.id);
    await resolve(mod, a.c.id, 'room-ban');
    expect((await a.subject.say('r-tech', 'x')).body.error).toBe('room_ban');
    expect((await a.subject.get('channels/r-tech/messages')).status).toBe(403);
    expect((await a.subject.say('global', 'hier geht es')).status).toBe(200);
    const other = await t.member('Raumfreund');
    await other.put('rooms/r-tech/member', { on: true });
    await other.say('r-tech', 'unter uns');
    await new Promise((r) => setTimeout(r, 100));
    expect(live.messages().some((m) => m.text === 'unter uns')).toBe(false);
    live.close();
    const b = await reported('Pruefling', 'minor');
    expect(b.c).toMatchObject({ status: 'escalated', priority: 'critical' });
    expect((await mod.post(`council/cases/${b.c.id}/transition`, { event: 'assign' })).status).toBe(403);
    await resolve(senior, b.c.id, 'restrict');
    expect((await b.subject.say('global', 'x')).status).toBe(403);
    expect((await b.subject.get('channels/global/messages')).status).toBe(200);
    expect((await b.subject.post('reports', { category: 'other', subjectId: a.subject.id })).status).toBe(200);
    const w = await reported('Gewarnt', 'spam');
    await take(mod, w.c.id);
    await resolve(mod, w.c.id, 'warn');
    const s = (await w.subject.get('bootstrap')).body.me.sanctions[0];
    expect(s.kind).toBe('warn');
    await w.subject.post(`sanctions/${s.id}/seen`);
    expect((await w.subject.get('bootstrap')).body.me.sanctions).toHaveLength(0);
  });
});

describe('who may decide', () => {
  it('keeps members out of the Council', async () => {
    const m = await t.member('Neugierig');
    for (const p of ['cases', 'audit', 'accounts', 'invites', 'appeals', 'proposals', 'status']) expect((await m.get(`council/${p}`)).status).toBe(403);
    expect((await m.post('council/invites', {})).status).toBe(403);
    expect((await mod.get('council/audit')).status).toBe(403);
    expect((await senior.get('council/invites')).status).toBe(403);
  });
  it('rules out conflicts of interest and hides cases from the person concerned', async () => {
    const x = await t.member('Beobachter');
    await x.post('reports', { category: 'harassment', subjectId: mod.id, note: 'Teamkritik' });
    expect((await mod.get('council/cases')).body.cases.some((c: { subjectId: string }) => c.subjectId === mod.id)).toBe(false);
    const c = (await senior.get('council/cases')).body.cases.find((k: { subjectId: string }) => k.subjectId === mod.id);
    expect((await mod.post(`council/cases/${c.id}/transition`, { event: 'assign' })).status).toBe(404);
    const mod2 = await t.team('Kollegin', 'moderator');
    expect((await mod2.post(`council/cases/${c.id}/transition`, { event: 'assign' })).status).toBe(403);
    const y = await t.member('Privatstreit');
    await mod.post('reports', { category: 'spam', subjectId: y.id });
    const own = (await mod.get('council/cases')).body.cases.find((k: { subjectId: string }) => k.subjectId === y.id);
    expect(own.conflict).toBe(true);
    expect((await mod.post(`council/cases/${own.id}/transition`, { event: 'assign' })).status).toBe(403);
    expect((await mod.post(`council/accounts/${senior.id}/sanctions`, { action: 'timeout', reason: why })).status).toBe(403);
  });
  it('refuses a second decision on the same case', async () => {
    const { c } = await reported('Doppelt');
    await take(mod, c.id);
    const rs = await Promise.all([resolve(mod, c.id, 'warn'), resolve(senior, c.id, 'timeout')]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await t.sql('select 1 from sanctions where case_id = $1', [c.id])).toHaveLength(1);
  });
  it('shows a reported private message only to the Council and never the rest', async () => {
    const [a, b] = [await t.member('Tuschel'), await t.member('Leise')];
    const id = await befriend(a, b);
    await a.say(`dm:${id}`, 'harmloses davor');
    const m = (await a.say(`dm:${id}`, 'das hier melden')).body;
    const x = await t.member('Lauscher');
    expect((await x.post('reports', { category: 'spam', subjectId: a.id, messageId: m.id })).status).toBe(404);
    await b.post('reports', { category: 'harassment', subjectId: a.id, messageId: m.id });
    const text = JSON.stringify((await mod.get('council/cases')).body);
    expect(text).toContain('das hier melden');
    expect(text).not.toContain('harmloses davor');
    expect((await owner.get(`channels/dm:${id}/messages`)).status).toBe(404);
    expect((await owner.post(`messages/${m.id}/remove`, { reason: why })).status).toBe(404);
  });
});

describe('roles', () => {
  it('needs the separate check, never oneself and only downwards', async () => {
    const m = await t.member('Aufsteiger');
    const grant = (who: Client, id: string, role: string, o = {}) => who.post(`council/accounts/${id}/roles`, { role, reason: why, ...o });
    const adm = await t.team('Adele', 'administrator');
    expect((await grant(adm, m.id, 'moderator')).status).toBe(403);
    await adm.put(`council/accounts/${m.id}/role-check`, { on: true, reason: 'Gespräch geführt' });
    expect((await grant(adm, m.id, 'administrator')).status).toBe(403);
    expect((await grant(adm, adm.id, 'owner')).status).toBe(403);
    expect((await grant(m, m.id, 'moderator')).status).toBe(403);
    expect((await grant(adm, m.id, 'moderator')).status).toBe(200);
    await t.sql('update sessions set mfa = true where user_id = $1', [m.id]);
    expect((await m.get('council/cases')).status).toBe(200);
    const acc = (await owner.get('council/accounts?q=Aufst')).body.accounts[0];
    expect(JSON.stringify(acc)).not.toContain('@');
    const live = await m.live();
    expect((await owner.post(`council/roles/${acc.grants[0].id}/revoke`, { reason: 'Pause vom Team' })).status).toBe(200);
    await live.until(() => live.closed === 4000);
    expect((await m.get('council/cases')).status).toBe(403);
    const me = (await owner.get('council/accounts?q=Olga')).body.accounts[0];
    expect((await owner.post(`council/roles/${me.grants[0].id}/revoke`, { reason: 'ich gehe jetzt' })).status).toBe(409);
  });
  it('records decisions and refusals', async () => {
    const { items } = (await owner.get('council/audit')).body;
    expect(items.some((e: { action: string; outcome: string }) => e.action === 'role.grant' && e.outcome === 'denied')).toBe(true);
    expect(items.some((e: { action: string; outcome: string }) => e.action === 'role.grant' && e.outcome === 'success')).toBe(true);
  });
});

/** Smallest valid baseline structure with an Exif block carrying a location. */
function jpeg() {
  const seg = (m: number, d: Buffer) => Buffer.concat([Buffer.from([0xff, m, (d.length + 2) >> 8, (d.length + 2) & 255]), d]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    seg(0xe0, Buffer.from('JFIF\0')),
    seg(0xe1, Buffer.from('Exif\0\0GPS 53.1 8.6')),
    seg(0xfe, Buffer.from('comment')),
    seg(0xdb, Buffer.alloc(65)),
    seg(0xc0, Buffer.from([8, 0, 20, 0, 30, 1, 1, 0x11, 0])),
    seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd9]),
    Buffer.from('<script>trailing</script>'),
  ]);
}

describe('private images (prepared module)', () => {
  it('strips metadata and trailing data', () => {
    const r = cleanJpeg(jpeg());
    expect([r.width, r.height]).toEqual([30, 20]);
    expect(r.data.toString('latin1')).not.toMatch(/Exif|GPS|comment|script/);
    expect(() => cleanJpeg(Buffer.from('<svg/>'))).toThrow();
    expect(() => cleanJpeg(jpeg().subarray(0, 60))).toThrow();
  });
  it('needs consent, stays between both and disappears with the message', async () => {
    const [a, b, x] = [await t.member('Knipst'), await t.member('Empfaengt'), await t.member('Dritter')];
    const id = await befriend(a, b);
    const up = () => a.call('POST', `conversations/${id}/media`, jpeg(), { 'content-type': 'image/jpeg' });
    expect((await up()).body.error).toBe('no_consent');
    await a.patch(`conversations/${id}`, { askImages: true });
    await b.patch('prefs', { receiveImages: true });
    expect((await b.get('bootstrap')).body.conversations[0].imageOffer).toBe(true);
    await b.patch(`conversations/${id}`, { imagesAllowed: true });
    const { id: mediaId } = (await up()).body;
    expect((await b.get(`media/${mediaId}`)).status).toBe(404);
    const m = (await a.say(`dm:${id}`, '', { mediaId })).body;
    expect(m.image).toMatchObject({ src: `api/media/${mediaId}`, width: 30 });
    expect((await b.get(`media/${mediaId}`)).status).toBe(200);
    expect((await x.get(`media/${mediaId}`)).status).toBe(404);
    expect((await a.say('global', 'öffentlich', { mediaId })).status).toBe(400);
    await a.del(`messages/${m.id}`);
    expect((await b.get(`media/${mediaId}`)).status).toBe(404);
    expect(readdirSync(t.cfg.MEDIA_DIR)).toContain(mediaId);
    await housekeeping(t.app.ctx);
    expect(readdirSync(t.cfg.MEDIA_DIR)).not.toContain(mediaId);
  });
  it('is off without the flag', async () => {
    const s = await setup({ MEDIA_DIR: mkdtempSync(join(tmpdir(), 'm-')) });
    const [a, b] = [await s.member('Aus1a'), await s.member('Aus2b')];
    const id = await befriend(a, b);
    expect((await a.call('POST', `conversations/${id}/media`, jpeg(), { 'content-type': 'image/jpeg' })).body.error).toBe('feature_off');
    expect((await b.patch(`conversations/${id}`, { imagesAllowed: true })).body.error).toBe('feature_off');
    await s.stop();
  });
});

describe('push notifications', () => {
  it('follow the settings and never carry names or texts', async () => {
    const [a, b] = [await t.member('Absender'), await t.member('Handy')];
    const sub = (n: string) => b.post('push', { endpoint: `https://fcm.googleapis.com/${n}`, keys: { p256dh: 'x', auth: 'y' } });
    expect((await b.post('push', { endpoint: 'https://127.0.0.1/x', keys: { p256dh: 'x', auth: 'y' } })).status).toBe(400);
    await sub('ok');
    await sub('gone');
    pushed.length = 0;
    const mention = async (text: string) => (await a.say('global', text), await new Promise((r) => setTimeout(r, 120)));
    await mention('Hey @Handy, geheimer Text');
    await vi.waitFor(() => expect(pushed).toHaveLength(1), { timeout: 5000 });
    expect(pushed[0]!.payload).not.toMatch(/geheim|Absender/);
    // The endpoint that is gone is forgotten in the background.
    await vi.waitFor(async () => expect(await t.sql('select 1 from push_subscriptions where user_id = $1', [b.id])).toHaveLength(1), { timeout: 5000 });
    await b.patch('prefs', { notifyMentions: false });
    await mention('noch einmal @Handy');
    await b.patch('prefs', { notifyMentions: true });
    await b.put(`people/${a.id}/mute`, { on: true });
    await mention('und stumm @Handy');
    expect(pushed).toHaveLength(1);
    await b.put(`people/${a.id}/mute`, { on: false });
    const live = await b.live();
    await mention('gerade offen @Handy');
    expect(pushed).toHaveLength(1);
    live.close();
  });
});
