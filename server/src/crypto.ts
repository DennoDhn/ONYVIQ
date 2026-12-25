import { argon2, createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { AppError } from './errors';

export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest();
export const newToken = () => randomBytes(32).toString('base64url');

/* ------------------------------------------------------------- passwords */

/** OWASP baseline for Argon2id: 19 MiB, 2 passes. Two at a time keeps memory bounded on 1 GB. */
const PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };
const MAX_PARALLEL = 2;
const MAX_WAITING = 40;
let active = 0;
const waiting: (() => void)[] = [];

async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) {
    if (waiting.length >= MAX_WAITING) throw new AppError(503, 'busy', 'Gerade melden sich sehr viele an. Bitte versuche es gleich noch einmal.');
    await new Promise<void>((r) => waiting.push(r));
  } else active++;
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

const derive = (password: string, nonce: Buffer, p: typeof PARAMS) =>
  slot(() => new Promise<Buffer>((res, rej) => argon2('argon2id', { message: password.normalize('NFKC'), nonce, ...p }, (e, out) => (e ? rej(e) : res(Buffer.from(out))))));

export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const tag = await derive(password, nonce, PARAMS);
  return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${nonce.toString('base64url')}$${tag.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w-]+)\$([\w-]+)$/.exec(stored);
  if (!m) return false;
  const want = Buffer.from(m[5]!, 'base64url');
  const got = await derive(password, Buffer.from(m[4]!, 'base64url'), { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]), tagLength: want.length });
  return timingSafeEqual(want, got);
}

let dummy: Promise<string> | undefined;
/** Same work as a real check, so response times do not reveal whether an address has an account. */
export async function burnPassword(password: string) {
  dummy ??= hashPassword(newToken());
  await verifyPassword(password, await dummy);
}

/* ----------------------------------------------------- keys from APP_SECRET */

export class Keys {
  private box: Buffer;
  private mac: Buffer;
  constructor(secret: string) {
    this.box = Buffer.from(hkdfSync('sha256', secret, '', 'onyviq/totp', 32));
    this.mac = Buffer.from(hkdfSync('sha256', secret, '', 'onyviq/pseudonym', 32));
  }
  /** Keyed hash for values that must be comparable but not readable (addresses, mail). */
  pseudonym(kind: string, value: string): Buffer {
    return createHmac('sha256', this.mac).update(`${kind}:${value}`).digest();
  }
  seal(plain: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.box, iv);
    const out = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), out]).toString('base64url');
  }
  open(sealed: string): string {
    const b = Buffer.from(sealed, 'base64url');
    const d = createDecipheriv('aes-256-gcm', this.box, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  }
}

/* ------------------------------------------------------------ one-time codes */

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return bits ? out + B32[(value << (5 - bits)) & 31] : out;
}
export function unbase32(s: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238, SHA-1, 6 digits, 30 s. */
export function totp(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', unbase32(secret)).update(msg).digest();
  const o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Returns the matching time step (to prevent reuse) or null. */
export function matchTotp(secret: string, code: string, lastStep: number, now = Date.now()): number | null {
  const cur = Math.floor(now / 30_000);
  for (const s of [cur, cur - 1, cur + 1]) {
    if (s > lastStep && timingSafeEqual(Buffer.from(totp(secret, s)), Buffer.from(code.padEnd(6).slice(0, 6)))) return s;
  }
  return null;
}

/** Readable code without look-alike characters. */
export function readableCode(groups = 3, size = 4): string {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: groups }, () => Array.from({ length: size }, () => abc[randomInt(abc.length)]).join('')).join('-');
}
export const codeHash = (code: string) => sha256(code.toUpperCase().replace(/[^A-Z0-9]/g, ''));
