import { createPublicKey, randomBytes, verify as verifySignature, type KeyObject } from 'node:crypto';
import type { Id } from '../../src/domain/types';
import { confirmPassword, securityMail } from './account';
import { sha256 } from './crypto';
import type { Ctx } from './ctx';
import { isUniqueViolation } from './db';
import { AppError, conflict, notFound } from './errors';
import { note, ring } from './notices';
import { createSession, type Me } from './session';
import { throttle } from './throttle';

/**
 * Passkeys (WebAuthn, level 3) without attestation: ONYVIQ trusts the key, not the brand of device.
 *
 * A passkey signs in on its own. The device checks the person (fingerprint, face or PIN), so such a
 * session counts as two factors. The password stays valid as the way back when a device is lost.
 */

const ALGORITHMS: Record<number, { type: string; hash: string | null }> = {
  [-7]: { type: 'ec', hash: 'sha256' },
  [-8]: { type: 'ed25519', hash: null },
  [-257]: { type: 'rsa', hash: 'sha256' },
};
const MAX_PASSKEYS = 10;
const TTL = 5 * 60_000;

/**
 * Open questions to a device. In memory on purpose: they live five minutes, work once, and after a
 * restart the person simply tries again.
 */
export type Challenges = Map<string, { purpose: 'create' | 'get'; userId?: Id; until: number }>;

function ask(pending: Challenges, purpose: 'create' | 'get', userId?: Id): string {
  const now = Date.now();
  for (const [k, v] of pending) {
    if (v.until > now && pending.size < 5000) break;
    pending.delete(k);
  }
  const challenge = randomBytes(32).toString('base64url');
  pending.set(challenge, { purpose, userId, until: now + TTL });
  return challenge;
}

const rpId = (c: Ctx) => new URL(c.cfg.APP_ORIGIN).hostname;
const bytes = (s: string) => Buffer.from(s, 'base64url');
const refused = () => new AppError(401, 'passkey_failed', 'Dieser Passkey konnte nicht geprüft werden. Bitte versuche es noch einmal oder melde dich mit deinem Passwort an.');

interface Checked {
  userId?: Id;
  authData: Buffer;
  clientData: Buffer;
  count: number;
  synced: boolean;
}

/** Checks everything both ceremonies have in common. Each challenge works exactly once. */
function check(c: Ctx, purpose: 'create' | 'get', clientDataJSON: string, authenticatorData: string): Checked {
  const clientData = bytes(clientDataJSON);
  const authData = bytes(authenticatorData);
  let d: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  try {
    d = JSON.parse(clientData.toString('utf8')) as typeof d;
  } catch {
    throw refused();
  }
  const pending = c.challenges;
  const asked = typeof d.challenge === 'string' ? pending.get(d.challenge) : undefined;
  if (asked) pending.delete(d.challenge as string);
  if (!asked || asked.purpose !== purpose || asked.until < Date.now()) throw new AppError(400, 'passkey_expired', 'Diese Anfrage ist abgelaufen. Bitte versuche es noch einmal.');
  if (d.type !== `webauthn.${purpose}` || d.origin !== c.cfg.APP_ORIGIN || d.crossOrigin === true) throw refused();
  if (authData.length < 37 || !authData.subarray(0, 32).equals(sha256(rpId(c)))) throw refused();
  const flags = authData[32]!;
  // Present (bit 0) and checked by the device (bit 2). Without the second it would be one factor only.
  if (!(flags & 1) || !(flags & 4)) throw refused();
  return { userId: asked.userId, authData, clientData, count: authData.readUInt32BE(33), synced: !!(flags & 16) };
}

function readKey(spki: Buffer, algorithm: number): KeyObject {
  const want = ALGORITHMS[algorithm];
  let key: KeyObject;
  try {
    key = createPublicKey({ key: spki, format: 'der', type: 'spki' });
  } catch {
    throw refused();
  }
  const { namedCurve, modulusLength } = key.asymmetricKeyDetails ?? {};
  if (!want || key.asymmetricKeyType !== want.type) throw refused();
  if ((want.type === 'ec' && namedCurve !== 'prime256v1') || (want.type === 'rsa' && (modulusLength ?? 0) < 2048)) throw refused();
  return key;
}

/* ----------------------------------------------------------- registration */

export async function startCreate(c: Ctx, me: Me, password: string) {
  await confirmPassword(c, me, password);
  const have = await c.db.rows('select credential_id from passkeys where user_id = $1', [me.id]);
  if (have.length >= MAX_PASSKEYS) throw conflict('Mehr als zehn Passkeys sind nicht möglich. Entferne zuerst einen alten.');
  return {
    challenge: ask(c.challenges, 'create', me.id),
    rpId: rpId(c),
    userId: Buffer.from(me.id.replace(/-/g, ''), 'hex').toString('base64url'),
    nick: me.row.nick as string,
    algorithms: Object.keys(ALGORITHMS).map(Number).sort((a, b) => b - a),
    exclude: have.map((r) => (r.credential_id as Buffer).toString('base64url')),
  };
}

export interface NewPasskey {
  id: string;
  clientDataJSON: string;
  authenticatorData: string;
  publicKey: string;
  algorithm: number;
  label: string;
}

export async function finishCreate(c: Ctx, me: Me, input: NewPasskey) {
  const v = check(c, 'create', input.clientDataJSON, input.authenticatorData);
  if (v.userId !== me.id) throw refused();
  const id = bytes(input.id);
  // The credential id is part of the signed device data and must be the one named in the request.
  if (!(v.authData[32]! & 64) || v.authData.length < 55 + id.length || v.authData.readUInt16BE(53) !== id.length || !v.authData.subarray(55, 55 + id.length).equals(id)) throw refused();
  const key = bytes(input.publicKey);
  readKey(key, input.algorithm);
  try {
    await c.db.tx(async (q) => {
      await q.run('insert into passkeys (user_id, credential_id, public_key, algorithm, sign_count, synced, label) values ($1, $2, $3, $4, $5, $6, $7)', [me.id, id, key, input.algorithm, v.count, v.synced, input.label]);
      await q.run('update sessions set mfa = true where id = $1', [me.sessionId]);
      await note(q, me.id, { kind: 'security', text: `Neuer Passkey „${input.label}“ hinzugefügt. Das warst nicht du? Entferne ihn und ändere dein Passwort.`, url: '/profile' });
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw conflict('Dieser Passkey ist schon eingerichtet.');
    throw e;
  }
  ring(c, me.id);
  c.hub.closeWhere((x) => x.sessionId === me.sessionId, 4000, 'rights changed');
  await securityMail(c, me.id, 'Ein neuer Passkey wurde hinzugefügt.');
}

/* ---------------------------------------------------------------- sign-in */

export async function startLogin(c: Ctx) {
  return { challenge: ask(c.challenges, 'get'), rpId: rpId(c) };
}

export interface PasskeyAnswer {
  id: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}

export async function login(c: Ctx, input: PasskeyAnswer, ip: string, ua?: string): Promise<string> {
  await throttle(c.db, `login-ip:${c.keys.pseudonym('ip', ip).toString('base64url')}`, 60, 900);
  const v = check(c, 'get', input.clientDataJSON, input.authenticatorData);
  const k = await c.db.one(`select k.*, u.status from passkeys k join users u on u.id = k.user_id where k.credential_id = $1 and u.status <> 'deleted'`, [bytes(input.id)]);
  if (!k) throw new AppError(401, 'passkey_unknown', 'Dieser Passkey gehört zu keinem Konto. Vielleicht wurde er entfernt. Melde dich mit deinem Passwort an.');
  const { hash } = ALGORITHMS[k.algorithm as number]!;
  const signed = Buffer.concat([v.authData, sha256(v.clientData)]);
  if (!verifySignature(hash, signed, readKey(k.public_key as Buffer, k.algorithm as number), bytes(input.signature))) throw refused();
  // A counter that does not move forward means a copied key. Synced passkeys always report zero.
  const n = await c.db.run('update passkeys set sign_count = $2, synced = $3, used_at = now() where id = $1 and (($2 = 0 and sign_count = 0) or $2 > sign_count)', [k.id, v.count, v.synced]);
  if (!n) {
    c.log.warn({ passkey: k.id }, 'passkey counter went backwards');
    throw refused();
  }
  return createSession(c.db, k.user_id, ua, true, k.id);
}

/* ------------------------------------------------------------- management */

export const list = async (c: Ctx, me: Me) =>
  (await c.db.rows('select id, label, synced, created_at, used_at from passkeys where user_id = $1 order by created_at', [me.id])).map((r) => ({ id: r.id as Id, label: r.label as string, synced: r.synced as boolean, createdAt: r.created_at as number, usedAt: (r.used_at ?? undefined) as number | undefined }));

export async function rename(c: Ctx, me: Me, id: Id, label: string) {
  if (!(await c.db.run('update passkeys set label = $3 where id = $1 and user_id = $2', [id, me.id, label]))) throw notFound('Diesen Passkey gibt es nicht mehr.');
}

/** Also signs out every device that used it: the usual reason is a lost phone. */
export async function remove(c: Ctx, me: Me, id: Id, password: string) {
  await confirmPassword(c, me, password);
  const ended = await c.db.tx(async (q) => {
    const k = await q.one('select label from passkeys where id = $1 and user_id = $2 for update', [id, me.id]);
    if (!k) throw notFound('Diesen Passkey gibt es nicht mehr.');
    // This session stays, but loses the second factor unless another one is left.
    const other = me.row.totp_enabled_at || (await q.one('select 1 from passkeys where user_id = $1 and id <> $2', [me.id, id]));
    await q.run('update sessions set passkey_id = null, mfa = mfa and $2 where id = $1', [me.sessionId, !!other]);
    const rows = await q.rows('select id from sessions where passkey_id = $1', [id]);
    await q.run('delete from passkeys where id = $1', [id]);
    await note(q, me.id, { kind: 'security', text: `Passkey „${k.label}“ entfernt.`, url: '/profile' });
    return new Set(rows.map((r) => r.id as Id));
  });
  ring(c, me.id);
  c.hub.closeWhere((x) => ended.has(x.sessionId));
  c.hub.closeWhere((x) => x.sessionId === me.sessionId, 4000, 'rights changed');
  await securityMail(c, me.id, 'Ein Passkey wurde entfernt.');
}
