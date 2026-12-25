import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { housekeeping } from '../src/housekeeping';
import { setup, type Client, type Harness } from './harness';

let t: Harness;
beforeAll(async () => void (t = await setup({ FEATURE_SIGNAL: 'true', FEATURE_GAMES: 'true' })));
afterAll(() => t.stop());

describe('switched off by default', () => {
  it('has no routes, and the core works without them', async () => {
    const off = await setup();
    try {
      const m = await off.member('Aus');
      for (const p of ['signal', 'signal/desk']) expect((await m.get(p)).status).toBe(404);
      expect((await m.get('bootstrap')).body.features).toMatchObject({ signal: false, games: false });
      expect((await m.say('global', 'Der Kern läuft')).status).toBe(200);
    } finally {
      await off.stop();
    }
  });
});

describe('signal', () => {
  const news = { kind: 'traffic', title: 'Brücke gesperrt', body: 'Die Brücke bleibt bis zum Abend gesperrt.', sources: [{ name: 'Stadt Beispielhausen', url: 'https://stadt.example/verkehr' }] };
  let writer: Client;
  let editor: Client;
  let reader: Client;
  beforeAll(async () => {
    writer = await t.team('SchreibR', 'reporter');
    editor = await t.team('RedakE', 'editor');
    reader = await t.member('LeserL');
  });
  const draft = async (c: Client, over = {}) => (await c.post('signal/items', { ...news, expiresAt: Date.now() + 5 * 3600_000, ...over })).body.id as string;
  const go = (c: Client, id: string, step: string, more = {}) => c.post(`signal/items/${id}/step`, { step, ...more });
  const feed = async (q = '') => (await reader.get(`signal${q}`)).body.items as { id: string; status: string; body: string }[];

  it('two people: written, checked, published, corrected, withdrawn', async () => {
    expect((await reader.post('signal/items', news)).status).toBe(403);
    expect((await reader.get('signal/desk')).status).toBe(403);
    const id = await draft(writer);
    expect((await go(writer, id, 'submit')).status).toBe(200);
    expect(await feed()).toEqual([]);
    expect((await go(writer, id, 'publish')).status).toBe(403);
    const live = await reader.live();
    expect((await go(editor, id, 'publish')).status).toBe(200);
    await live.until(() => live.events.some((e) => e.t === 'signal'));
    const [i] = await feed();
    expect(i).toMatchObject({ id, status: 'published', title: 'Brücke gesperrt' });
    expect(i).not.toHaveProperty('authorId');
    expect((await writer.call('PUT', `signal/items/${id}`, { ...news, body: 'Heimlich geändert, ohne Prüfung.' })).status).toBe(409);
    expect((await go(editor, id, 'correct', { reason: 'Neue Uhrzeit der Stadt', body: 'Die Brücke bleibt bis morgen früh gesperrt.' })).status).toBe(200);
    expect((await feed())[0]).toMatchObject({ status: 'corrected', correction: 'Neue Uhrzeit der Stadt' });
    await go(editor, id, 'retract', { reason: 'Meldung war falsch' });
    expect((await feed())[0]).toMatchObject({ status: 'retracted', body: '' });
    expect((await t.sql(`select action from audit_events where object_id = $1 and outcome = 'success' order by id`, [id])).map((r) => r.action)).toEqual(['signal.submit', 'signal.publish', 'signal.correct', 'signal.retract']);
  });
  it('an editor cannot publish the own item either; the database refuses it as well', async () => {
    const id = await draft(editor);
    await go(editor, id, 'submit');
    expect((await go(editor, id, 'publish')).status).toBe(403);
    await expect(t.sql(`update signal_items set status = 'published', reviewer_id = author_id, published_at = now() where id = $1`, [id])).rejects.toThrow(/check/);
  });
  it('needs source and end before the check', async () => {
    expect((await go(writer, await draft(writer, { sources: [] }), 'submit')).body.message).toMatch(/Quelle/);
    expect((await go(writer, await draft(writer, { expiresAt: undefined }), 'submit')).body.message).toMatch(/bis wann/);
    expect((await writer.post('signal/items', { ...news, sources: [{ name: 'x', url: 'javascript:alert(1)' }] })).status).toBe(400);
  });
  it('returned drafts explain why, others cannot touch them, expired items vanish', async () => {
    const id = await draft(writer, { title: 'Umleitung am Markt' });
    await go(writer, id, 'submit');
    expect((await go(editor, id, 'return')).status).toBe(400);
    await go(editor, id, 'return', { reason: 'Bitte Zeitraum ergänzen' });
    expect((await writer.get('signal/desk')).body.items.find((x: { id: string }) => x.id === id)).toMatchObject({ status: 'draft', reviewNote: 'Bitte Zeitraum ergänzen' });
    expect((await editor.call('PUT', `signal/items/${id}`, news)).status).toBe(409);
    expect((await go(editor, id, 'discard')).status).toBe(404);
    await go(writer, id, 'submit');
    await go(editor, id, 'publish');
    expect((await feed()).some((x) => x.id === id)).toBe(true);
    await t.sql(`update signal_items set expires_at = now() - interval '1 minute' where id = $1`, [id]);
    expect((await feed()).some((x) => x.id === id)).toBe(false);
  });
  it('regions filter; items without region concern everybody', async () => {
    expect((await writer.put('signal/regions', { regions: [] })).status).toBe(403);
    expect((await editor.put('signal/regions', { regions: [{ id: 'nord', name: 'Nord' }, { id: 'sued', name: 'Süd' }] })).status).toBe(200);
    const [a, b] = [await draft(writer, { title: 'Nur im Norden', region: 'nord' }), await draft(writer, { title: 'Für alle gültig' })];
    for (const id of [a, b]) {
      await go(writer, id, 'submit');
      await go(editor, id, 'publish');
    }
    const south = (await feed('?region=sued')).map((x) => x.id);
    expect(south).toContain(b);
    expect(south).not.toContain(a);
    expect((await editor.put('signal/regions', { regions: [{ id: 'sued', name: 'Süd' }] })).status).toBe(409);
    expect((await writer.post('signal/items', { ...news, region: 'mars' })).status).toBe(400);
  });
});

describe('games', () => {
  async function pair(x: string, y: string) {
    const [a, b] = [await t.member(x), await t.member(y)];
    const conv = (await a.post('conversations', { peerId: b.id })).body.id as string;
    return { a, b, conv };
  }
  it('only inside an accepted conversation, by turns, decided by the server', async () => {
    const { a, b, conv } = await pair('SpielA', 'SpielB');
    const c = await t.member('SpielC');
    expect((await a.post(`conversations/${conv}/game`, { game: 'three' })).status).toBe(403);
    await b.post(`conversations/${conv}/respond`, { accept: true });
    expect((await c.post(`conversations/${conv}/game`, { game: 'three' })).status).toBe(404);
    const live = await b.live();
    const { id } = (await a.post(`conversations/${conv}/game`, { game: 'three' })).body;
    await live.until(() => live.events.some((e) => e.t === 'game' && e.match.status === 'invited'));
    expect((await b.post(`conversations/${conv}/game`, { game: 'four' })).status).toBe(409);
    expect((await a.post(`games/${id}/respond`, { accept: true })).status).toBe(403);
    expect((await a.post(`games/${id}/move`, { at: 0, count: 0 })).status).toBe(409);
    await b.post(`games/${id}/respond`, { accept: true });
    expect((await b.post(`games/${id}/move`, { at: 0, count: 0 })).status).toBe(409);
    const play = async (who: Client, at: number, count: number) => (await who.post(`games/${id}/move`, { at, count })).status;
    expect(await play(a, 0, 0)).toBe(200);
    expect(await play(a, 1, 1)).toBe(409);
    expect(await play(b, 0, 1)).toBe(400);
    expect((await Promise.all([play(b, 3, 1), play(b, 4, 1)])).sort()).toEqual([200, 409]);
    const cur = (await a.get(`conversations/${conv}/game`)).body.match.moves as number[];
    expect(cur).toHaveLength(2);
    const free = [3, 4].find((x) => !cur.includes(x))!;
    expect(await play(a, 1, 2)).toBe(200);
    expect(await play(b, free, 3)).toBe(200);
    expect(await play(a, 2, 4)).toBe(200);
    expect((await b.get(`conversations/${conv}/game`)).body.match).toMatchObject({ status: 'finished', winnerId: a.id });
    expect(await play(b, 8, 5)).toBe(409);
    expect((await c.post(`games/${id}/leave`)).status).toBe(404);
  });
  it('a block ends playing, leaving is always possible, forgotten games end by themselves', async () => {
    const { a, b, conv } = await pair('SpielD', 'SpielE');
    await b.post(`conversations/${conv}/respond`, { accept: true });
    const { id } = (await a.post(`conversations/${conv}/game`, { game: 'four' })).body;
    await b.post(`games/${id}/respond`, { accept: true });
    await b.put(`people/${a.id}/block`, { on: true });
    expect((await a.post(`games/${id}/move`, { at: 0, count: 0 })).status).toBe(403);
    expect((await a.post(`games/${id}/leave`)).status).toBe(200);
    expect((await t.sql('select status from game_matches where id = $1', [id]))[0]!.status).toBe('cancelled');
    await t.sql(`update game_matches set updated_at = now() - interval '8 days' where id = $1`, [id]);
    await housekeeping(t.app.ctx);
    expect((await t.sql('select status from game_matches where id = $1', [id])).length).toBe(0);
  });
  it('survives a restart in the middle of a game', async () => {
    const { a, b, conv } = await pair('SpielF', 'SpielG');
    await b.post(`conversations/${conv}/respond`, { accept: true });
    const { id } = (await a.post(`conversations/${conv}/game`, { game: 'four' })).body;
    await b.post(`games/${id}/respond`, { accept: true });
    await a.post(`games/${id}/move`, { at: 3, count: 0 });
    await t.restart();
    expect((await b.post(`games/${id}/move`, { at: 3, count: 1 })).body.moves).toEqual([3, 3]);
  });
});
