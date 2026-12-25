import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from './harness';
import { setup } from './harness';

/** Many people at once, with everything that happens in a real room, over several restarts. */
let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => void (t = await setup({ FEATURE_GAMES: 'true' })));
afterAll(() => t.stop());

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;

describe('stability', () => {
  it('twenty people, mixed actions, three restarts: nothing lost, nothing twice, everybody sees the same', { timeout: 60_000 }, async () => {
    const people = await Promise.all(['Amsel', 'Birke', 'Dachs', 'Eule', 'Falke', 'Ginster', 'Hase', 'Igel', 'Kiefer', 'Luchs', 'Marder', 'Nelke', 'Otter', 'Pirol', 'Quelle', 'Rabe', 'Salbei', 'Tanne', 'Ulme', 'Wolke'].map((x) => t.member(x)));
    const accepted = new Map<string, string>();
    const own = new Map<Client, string[]>(people.map((p) => [p, []]));
    const unexpected: string[] = [];
    let n = 0;
    const act = async (p: Client) => {
      const id = `s-${randomUUID()}`;
      n++;
      const r = Math.random();
      const mine = own.get(p)!;
      try {
        if (r < 0.55 || !accepted.size) {
          const text = `Beitrag ${id} von ${p.id.slice(0, 6)}`;
          // As the app does after a lost answer: the same message once more.
          let res = await p.post('messages', { channelId: 'global', clientId: id, text });
          if (Math.random() < 0.3) res = await p.post('messages', { channelId: 'global', clientId: id, text });
          if (res.status === 200) {
            accepted.set(res.body.id, text);
            mine.push(res.body.id);
          } else if (![429, 503].includes(res.status)) unexpected.push(`send ${res.status}`);
        } else if (r < 0.75) {
          const res = await p.put(`messages/${pick([...accepted.keys()])}/reactions`, { kind: pick(['like', 'helpful', 'respect']), on: Math.random() < 0.7 });
          if (![200, 404, 429, 503].includes(res.status)) unexpected.push(`react ${res.status}`);
        } else if (r < 0.85 && mine.length) {
          const id = pick(mine);
          const text = `Geändert ${n}`;
          const res = await p.patch(`messages/${id}`, { text });
          if (res.status === 200) accepted.set(id, text);
          else if (![429, 503].includes(res.status)) unexpected.push(`edit ${res.status}`);
        } else {
          const res = await pick([() => p.get('bootstrap'), () => p.get('channels/global/messages'), () => p.get('notices'), () => p.get('channels/global/search?q=Beitrag')])();
          if (![200, 429, 503].includes(res.status)) unexpected.push(`read ${res.status}`);
        }
      } catch {
        /* the server is restarting: the app would try again */
      }
    };
    for (let round = 0; round < 4; round++) {
      // The first three rounds are cut by a restart in the middle.
      await Promise.all([...people.map(async (p) => { for (let i = 0; i < 25; i++) await act(p); }), round < 3 ? new Promise((r) => setTimeout(r, 150)).then(() => t.restart()) : undefined]);
    }
    expect([...new Set(unexpected)]).toEqual([]);
    // Everybody may send five in ten seconds.
    expect(accepted.size).toBeGreaterThan(70);
    const rows = await t.sql(`select id, text, seq, rev, client_id, author_id from messages where channel_id = 'global' and kind = 'user' order by seq`);
    const byId = new Map(rows.map((r) => [r.id as string, r.text as string]));
    for (const [id, text] of accepted) expect(byId.get(id)).toBe(text);
    // One row for each message, numbers without a gap.
    expect(new Set(rows.map((r) => `${r.author_id} ${r.client_id}`)).size).toBe(rows.length);
    const [{ last_seq }] = (await t.sql(`select last_seq from channels where id = 'global'`)) as [{ last_seq: number }];
    const seqs = (await t.sql(`select seq from messages where channel_id = 'global' order by seq`)).map((r) => r.seq as number);
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => last_seq - seqs.length + 1 + i));
    const views = await Promise.all(people.map(async (p) => JSON.stringify((await p.get('channels/global/messages')).body.items.map((m: { id: string; text: string }) => [m.id, m.text]))));
    expect(new Set(views).size).toBe(1);
  });
});
