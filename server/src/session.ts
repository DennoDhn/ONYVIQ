import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Id, PermissionGrant, Sanction } from '../../src/domain/types';
import { decide, type Actor, type Permission, type Resource } from '../../src/domain/permissions';
import { view, type View } from './access';
import { secureCookies } from './config';
import { newToken, sha256 } from './crypto';
import type { Ctx } from './ctx';
import type { Q, Row } from './db';
import { forbidden } from './errors';

const SESSION_DAYS = 30;

export interface Me {
  id: Id;
  sessionId: Id;
  mfa: boolean;
  row: Row;
  actor: Actor;
  sanctions: Sanction[];
  /** End of an active writing pause. */
  timeoutUntil: number | null;
  bannedRooms: Set<Id>;
  /** What the current configuration accepts, see `access.ts`. */
  view: View;
}

export const cookieName = (c: Ctx) => (secureCookies(c.cfg) ? '__Host-onyviq' : 'onyviq');

export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export function setCookie(c: Ctx, reply: FastifyReply, token: string | null) {
  const attrs = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${token ? SESSION_DAYS * 86_400 : 0}`];
  if (secureCookies(c.cfg)) attrs.push('Secure');
  reply.header('set-cookie', `${cookieName(c)}=${token ?? ''}; ${attrs.join('; ')}`);
}

/** Coarse label only ("Safari · iPhone"); the full user agent is not stored. */
export function deviceLabel(ua = ''): string {
  const b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const o = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Gerät';
  return `${b} · ${o}`;
}

export async function createSession(q: Q, userId: Id, ua: string | undefined, mfa: boolean, passkeyId?: Id): Promise<string> {
  const token = newToken();
  await q.run(`insert into sessions (token_hash, user_id, mfa, device, passkey_id, expires_at) values ($1, $2, $3, $4, $5, now() + make_interval(days => $6))`, [sha256(token), userId, mfa, deviceLabel(ua), passkeyId ?? null, SESSION_DAYS]);
  return token;
}

const SANCTIONS = `select s.id, s.kind, s.room_id, s.reason, s.created_at, s.expires_at, s.revoked_at, s.seen_at,
    a.status as appeal_status, a.text as appeal_text, a.answer as appeal_answer
  from sanctions s left join appeals a on a.sanction_id = s.id`;

export const toSanction = (r: Row): Sanction => ({
  id: r.id,
  kind: r.kind,
  roomId: r.room_id ?? undefined,
  reason: r.reason,
  createdAt: r.created_at,
  expiresAt: r.expires_at ?? undefined,
  revokedAt: r.revoked_at ?? undefined,
  appeal: r.appeal_status ? { status: r.appeal_status, text: r.appeal_text, answer: r.appeal_answer ?? undefined } : undefined,
});

/** Active sanctions, plus warnings and removals the person has not confirmed yet. */
export const loadSanctions = async (q: Q, userId: Id) =>
  (
    await q.rows(
      `${SANCTIONS} where s.user_id = $1 and s.revoked_at is null
         and (s.expires_at is null or s.expires_at > now())
         and (s.kind not in ('warn', 'removal') or s.seen_at is null or a.status = 'open') order by s.created_at desc limit 50`,
      [userId],
    )
  ).map(toSanction);

export async function loadGrants(q: Q, userId: Id): Promise<PermissionGrant[]> {
  return (await q.rows('select * from role_grants where user_id = $1 and revoked_at is null order by granted_at', [userId])).map((g) => ({
    role: g.role,
    scope: { kind: g.scope_kind, id: g.scope_id ?? undefined },
    grantedBy: g.granted_by ?? 'system',
    grantedAt: new Date(g.granted_at).toISOString(),
    probation: g.probation || undefined,
  }));
}

/** Resolves a session token to the person with current rights. Nothing here is cached: suspensions act at once. */
export async function authenticate(c: Ctx, token: string | undefined): Promise<Me | null> {
  if (!token || token.length > 100) return null;
  const row = await c.db.one(
    `select s.id as session_id, s.mfa, s.seen_at, s.expires_at, u.*, p.nick, p.presence, p.interests, p.prefs, p.welcomed_at
       from sessions s join users u on u.id = s.user_id join profiles p on p.user_id = u.id
      where s.token_hash = $1 and s.expires_at > now() and u.status <> 'deleted'`,
    [sha256(token)],
  );
  if (!row) return null;
  const [grants, sanctions] = await Promise.all([loadGrants(c.db, row.id), loadSanctions(c.db, row.id)]);
  if (Date.now() - row.seen_at > 10 * 60_000) {
    await c.db.run(`update sessions set seen_at = now(), expires_at = now() + make_interval(days => $2) where id = $1`, [row.session_id, SESSION_DAYS]);
  }
  const has = (k: Sanction['kind']) => sanctions.some((s) => s.kind === k);
  return {
    id: row.id,
    sessionId: row.session_id,
    mfa: row.mfa,
    row,
    sanctions,
    view: view(c),
    timeoutUntil: Math.max(0, ...sanctions.filter((s) => s.kind === 'timeout').map((s) => s.expiresAt!)) || null,
    bannedRooms: new Set(sanctions.filter((s) => s.kind === 'room-ban').map((s) => s.roomId!)),
    actor: {
      id: row.id,
      grants,
      // Team rights need the separate role check and, where required, a session with a second factor.
      roleChecked: !!row.role_checked_at && (row.mfa || !c.cfg.REQUIRE_TEAM_MFA),
      suspended: has('suspend') || row.status === 'deletion_pending' || undefined,
      restricted: has('restrict') || undefined,
    },
  };
}

export const requestToken = (c: Ctx, req: Pick<FastifyRequest, 'headers'>) => readCookie(req.headers.cookie, cookieName(c));

/** The first day: fewer contact requests and no links in rooms. */
export const isNewcomerRow = (row: Row) => Date.now() - row.created_at < 86_400_000;

/** Pause text in the person's language, with the end time. */
export function assertMayWrite(me: Me) {
  const d = decide(me.actor, 'message.send');
  if (!d.allowed) throw forbidden(d.reason);
  if (me.timeoutUntil) throw forbidden(`Schreibpause bis ${new Date(me.timeoutUntil).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' })}.`, 'timeout');
}

export function may(me: Me, p: Permission, r: Resource = {}) {
  return decide(me.actor, p, r).allowed;
}

