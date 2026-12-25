import { GAMES, GAME_IDS, replay, type GameId } from '../../src/domain/games';
import type { GameMatch, Id } from '../../src/domain/types';
import type { Ctx } from './ctx';
import { isUniqueViolation, type Q, type Row } from './db';
import { conflict, forbidden, invalid, notFound } from './errors';
import { tell } from './notices';
import { assertMayWrite, type Me } from './session';
import { throttle } from './throttle';

/**
 * Games module (feature flag `games`, off by default). It has its own table and its own routes and
 * is only reachable from an accepted private conversation. Removing it would touch nothing else.
 */

const view = (r: Row): GameMatch => ({ id: r.id, conversationId: r.conversation_id, game: r.game, playerA: r.player_a, playerB: r.player_b, status: r.status, moves: r.moves, winnerId: r.winner_id ?? undefined, updatedAt: r.updated_at });

/** Both accepted, nobody blocked: the same condition as for writing. */
async function openConversation(q: Q, me: Me, id: Id): Promise<Id> {
  const v = await q.one('select * from conversations where id = $1 and $2 in (user_a, user_b)', [id, me.id]);
  if (!v) throw notFound('Dieses Gespräch gibt es nicht.');
  const peer = (v.user_a === me.id ? v.user_b : v.user_a) as Id;
  if (v.state !== 'accepted' || (await q.one('select 1 from blocks where (user_id = $1 and target_id = $2) or (user_id = $2 and target_id = $1)', [me.id, peer]))) throw forbidden('In diesem Gespräch kann gerade nicht gespielt werden.', 'closed');
  return peer;
}

const publish = (c: Ctx, m: GameMatch) => [m.playerA, m.playerB].forEach((u) => c.hub.toUser(u, { t: 'game', match: m }));

export async function current(c: Ctx, me: Me, conversationId: Id): Promise<{ match: GameMatch | null }> {
  await openConversation(c.db, me, conversationId);
  const r = await c.db.one('select * from game_matches where conversation_id = $1 order by created_at desc limit 1', [conversationId]);
  return { match: r ? view(r) : null };
}

export async function invite(c: Ctx, me: Me, conversationId: Id, game: GameId): Promise<GameMatch> {
  assertMayWrite(me);
  if (!GAME_IDS.includes(game)) throw invalid('Dieses Spiel gibt es nicht.');
  const peer = await openConversation(c.db, me, conversationId);
  await throttle(c.db, `game:${me.id}`, 30, 86_400, 'Für heute hast du genug Spiele begonnen.');
  try {
    const r = await c.db.one('insert into game_matches (conversation_id, game, player_a, player_b) values ($1, $2, $3, $4) returning *', [conversationId, game, me.id, peer]);
    const m = view(r!);
    publish(c, m);
    await tell(c, peer, { kind: 'game', actorId: me.id, text: `Einladung: ${GAMES[game].name}`, url: `/private/${conversationId}` });
    return m;
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('In diesem Gespräch läuft schon ein Spiel.');
    throw e;
  }
}

async function change(c: Ctx, me: Me, id: Id, fn: (q: Q, r: Row) => Promise<Row | undefined>, always = false): Promise<GameMatch> {
  const m = await c.db.tx(async (q) => {
    const r = await q.one('select * from game_matches where id = $1 and $2 in (player_a, player_b) for update', [id, me.id]);
    if (!r) throw notFound('Dieses Spiel gibt es nicht.');
    if (!always) await openConversation(q, me, r.conversation_id);
    return view((await fn(q, r)) ?? r);
  });
  publish(c, m);
  return m;
}

export const respond = (c: Ctx, me: Me, id: Id, accept: boolean) =>
  change(c, me, id, async (q, r) => {
    if (r.status !== 'invited') throw conflict('Diese Einladung gilt nicht mehr.');
    if (r.player_b !== me.id) throw forbidden('Über die Einladung entscheidet die andere Person.');
    return q.one('update game_matches set status = $2, updated_at = now() where id = $1 returning *', [id, accept ? 'active' : 'declined']);
  });

/** The server replays all moves: a client can neither move twice nor claim a win. */
export const move = (c: Ctx, me: Me, id: Id, at: number, count: number) =>
  change(c, me, id, async (q, r) => {
    if (r.status !== 'active') throw conflict('Dieses Spiel ist beendet.');
    const before = replay(r.game as GameId, r.moves as number[])!;
    if ((before.turn === 1 ? r.player_a : r.player_b) !== me.id) throw conflict('Die andere Person ist am Zug.');
    if (r.moves.length !== count) throw conflict('Der Spielstand hat sich geändert.');
    const moves = [...(r.moves as number[]), at];
    const b = replay(r.game as GameId, moves);
    if (!b) throw invalid('Dieser Zug ist nicht möglich.');
    return q.one('update game_matches set moves = $2, status = $3, winner_id = $4, updated_at = now() where id = $1 returning *', [id, moves, b.winner || b.full ? 'finished' : 'active', b.winner ? me.id : null]);
  });

/** Leaving is always possible and has no consequence. */
export const leave = (c: Ctx, me: Me, id: Id) =>
  change(c, me, id, async (q, r) => {
    if (r.status !== 'invited' && r.status !== 'active') return undefined;
    return q.one(`update game_matches set status = 'cancelled', updated_at = now() where id = $1 returning *`, [id]);
  }, true);

export async function tidyGames(c: Ctx): Promise<number> {
  await c.db.run(`update game_matches set status = 'cancelled' where status in ('invited', 'active') and updated_at < now() - interval '7 days'`);
  return c.db.run(`delete from game_matches where status not in ('invited', 'active') and updated_at < now() - interval '7 days'`);
}
