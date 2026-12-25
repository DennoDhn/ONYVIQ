import { createHash, createSign, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, setup, type Client, type Harness } from './harness';

let t: Harness;
beforeAll(async () => void (t = await setup({ REQUIRE_TEAM_MFA: 'true' })));
afterAll(() => t.stop());

/** A small authenticator: what a phone does, with every value open to manipulation. */
class Device {
  id = randomBytes(32);
  key: { publicKey: KeyObject; privateKey: KeyObject } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  count = 0;
  constructor(private o: { origin?: string; rp?: string; flags?: number } = {}) {}
  private client(type: string, challenge: string) {
    return Buffer.from(JSON.stringify({ type, challenge, origin: this.o.origin ?? 'http://localhost', crossOrigin: false }));
  }
  private auth(flags: number, tail = Buffer.alloc(0)) {
    const n = Buffer.alloc(5);
    n[0] = this.o.flags ?? flags;
    n.writeUInt32BE(this.count, 1);
    return Buffer.concat([createHash('sha256').update(this.o.rp ?? 'localhost').digest(), n, tail]);
  }
  create(challenge: string) {
    const len = Buffer.alloc(2);
    len.writeUInt16BE(this.id.length);
    return {
      id: this.id.toString('base64url'),
      clientDataJSON: this.client('webauthn.create', challenge).toString('base64url'),
      authenticatorData: this.auth(0x45, Buffer.concat([Buffer.alloc(16), len, this.id])).toString('base64url'),
      publicKey: this.key.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'),
      algorithm: -7,
      label: 'Testgerät',
    };
  }
  get(challenge: string) {
    const clientData = this.client('webauthn.get', challenge);
    const authData = this.auth(0x05);
    const signature = createSign('sha256').update(Buffer.concat([authData, createHash('sha256').update(clientData).digest()])).sign(this.key.privateKey);
    return { id: this.id.toString('base64url'), clientDataJSON: clientData.toString('base64url'), authenticatorData: authData.toString('base64url'), signature: signature.toString('base64url') };
  }
}

const challenge = async (c: Client) => (await c.post('passkeys/login/start')).body.challenge as string;
async function enrol(c: Client, d = new Device()) {
  const s = await c.post('passkeys/start', { password: PASSWORD });
  expect(s.status).toBe(200);
  return { d, a: await c.post('passkeys', d.create(s.body.challenge)) };
}

describe('passkeys', () => {
  it('signs in without a password and counts as second factor for team rights', async () => {
    const m = await t.team('PassWach', 'moderator');
    await t.sql('update sessions set mfa = false where user_id = $1', [m.id]);
    expect((await m.get('council/cases')).status).toBe(403);
    const { d, a } = await enrol(m);
    expect(a.status).toBe(200);
    expect((await m.get('council/cases')).status).toBe(200);

    const phone = t.client();
    expect((await phone.post('passkeys/login', d.get(await challenge(phone)))).status).toBe(200);
    expect((await phone.get('bootstrap')).body.me).toMatchObject({ id: m.id, roleChecked: true });
    expect((await phone.get('council/cases')).status).toBe(200);
    // The password alone still signs in, without team rights.
    const laptop = t.client();
    expect((await laptop.post('login', { email: 'passwach@example.org', password: PASSWORD })).status).toBe(200);
    expect((await laptop.get('council/cases')).status).toBe(403);
    expect((await m.get('notices')).body.items[0]).toMatchObject({ kind: 'security', text: expect.stringContaining('Testgerät') });
  });

  it('needs the password to add and refuses a second use of the same key', async () => {
    const m = await t.member('PassAdd');
    expect((await m.post('passkeys/start', { password: 'falsch-falsch' })).status).toBe(403);
    const { d } = await enrol(m);
    expect((await enrol(m, d)).a.status).toBe(409);
    const other = await t.member('PassOther');
    const s = await other.post('passkeys/start', { password: PASSWORD });
    // A challenge belongs to the person who asked for it.
    expect((await m.post('passkeys', new Device().create(s.body.challenge))).status).toBe(401);
  });

  it('refuses replays, foreign sites, foreign keys, missing checks and copied devices', async () => {
    const m = await t.member('PassBad');
    const { d } = await enrol(m);
    const c = t.client();
    const ok = d.get(await challenge(c));
    expect((await c.post('passkeys/login', ok)).status).toBe(200);
    expect((await c.post('passkeys/login', ok)).body.error).toBe('passkey_expired');
    expect((await c.post('passkeys/login', d.get(randomBytes(32).toString('base64url')))).body.error).toBe('passkey_expired');
    const evil = (o: ConstructorParameters<typeof Device>[0]) => Object.assign(new Device(o), { id: d.id, key: d.key });
    for (const x of [evil({ origin: 'https://evil.example' }), evil({ rp: 'evil.example' }), evil({ flags: 0x01 }), Object.assign(new Device(), { id: d.id })]) {
      expect((await c.post('passkeys/login', x.get(await challenge(c)))).body.error).toBe('passkey_failed');
    }
    expect((await c.post('passkeys/login', new Device().get(await challenge(c)))).body.error).toBe('passkey_unknown');
    // A registration question is not a sign-in question.
    const s = await m.post('passkeys/start', { password: PASSWORD });
    expect((await c.post('passkeys/login', d.get(s.body.challenge))).body.error).toBe('passkey_expired');
    // Counter: forward works, standing still or going back does not.
    d.count = 5;
    expect((await c.post('passkeys/login', d.get(await challenge(c)))).status).toBe(200);
    expect((await c.post('passkeys/login', d.get(await challenge(c)))).status).toBe(401);
    d.count = 3;
    expect((await c.post('passkeys/login', d.get(await challenge(c)))).status).toBe(401);
  });

  it('only signs with allowed key types', async () => {
    const m = await t.member('PassKeys');
    for (const [key, algorithm] of [[generateKeyPairSync('ec', { namedCurve: 'secp256k1' }), -7], [generateKeyPairSync('rsa', { modulusLength: 1024 }), -257], [generateKeyPairSync('ed25519'), -7], [generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), 5]] as const) {
      const d = new Device();
      const s = await m.post('passkeys/start', { password: PASSWORD });
      const a = await m.post('passkeys', { ...d.create(s.body.challenge), publicKey: key.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'), algorithm });
      expect(a.status, String(algorithm)).toBe(401);
    }
    expect((await m.get('passkeys')).body).toEqual([]);
  });

  it('lost device: removing the passkey ends its sessions, the password remains the way back', async () => {
    const m = await t.team('PassLost', 'moderator');
    const { d } = await enrol(m);
    const thief = t.client();
    await thief.post('passkeys/login', d.get(await challenge(thief)));
    const live = await thief.live();
    const [k] = (await m.get('passkeys')).body;
    expect((await m.post(`passkeys/${k.id}/remove`, { password: 'falsch-falsch' })).status).toBe(403);
    expect((await m.post(`passkeys/${k.id}/remove`, { password: PASSWORD })).status).toBe(200);
    await live.until(() => live.closed === 4401);
    expect((await thief.get('bootstrap')).status).toBe(401);
    expect((await thief.post('passkeys/login', d.get(await challenge(thief)))).body.error).toBe('passkey_unknown');
    // Without any second factor left, team rights rest until a new one is set up.
    expect((await m.get('bootstrap')).status).toBe(200);
    expect((await m.get('council/cases')).status).toBe(403);
    const { a } = await enrol(m);
    expect(a.status).toBe(200);
    expect((await m.get('council/cases')).status).toBe(200);
  });

  it('nobody removes the passkey of somebody else; deleted accounts keep none', async () => {
    const a = await t.member('PassA');
    const b = await t.member('PassB');
    const { d } = await enrol(a);
    const [k] = (await a.get('passkeys')).body;
    expect((await b.post(`passkeys/${k.id}/remove`, { password: PASSWORD })).status).toBe(404);
    expect((await b.patch(`passkeys/${k.id}`, { label: 'meins' })).status).toBe(404);
    expect((await a.patch(`passkeys/${k.id}`, { label: 'Handy' })).status).toBe(200);
    const { eraseUser } = await import('../src/privacy');
    await eraseUser(t.app.ctx, a.id);
    expect(await t.sql('select 1 from passkeys where user_id = $1', [a.id])).toEqual([]);
    expect((await b.post('passkeys/login', d.get(await challenge(b)))).body.error).toBe('passkey_unknown');
  });

  it('an open question does not survive a restart, trying again works', async () => {
    const m = await t.member('PassRestart');
    const { d } = await enrol(m);
    const c = t.client();
    const q = await challenge(c);
    await t.restart();
    expect((await c.post('passkeys/login', d.get(q))).body.error).toBe('passkey_expired');
    expect((await c.post('passkeys/login', d.get(await challenge(c)))).status).toBe(200);
  });
});
