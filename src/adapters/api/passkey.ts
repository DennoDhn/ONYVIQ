import { api } from './client';

/** Passkeys: the device keeps the key and checks the person (fingerprint, face, PIN). Nothing of that reaches the server. */

export const passkeysSupported = () => typeof PublicKeyCredential === 'function' && window.isSecureContext;

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function ask<T>(fn: () => Promise<T | null>): Promise<T> {
  let r: T | null;
  try {
    r = await fn();
  } catch (e) {
    const name = (e as Error).name;
    throw new Error(name === 'InvalidStateError' ? 'Auf diesem Gerät ist schon ein Passkey für dein Konto eingerichtet.' : name === 'NotAllowedError' ? 'Abgebrochen oder abgelaufen. Du kannst es noch einmal versuchen.' : 'Dieses Gerät kann hier keinen Passkey verwenden.', { cause: e });
  }
  if (!r) throw new Error('Es wurde kein Passkey ausgewählt.');
  return r;
}

export async function addPasskey(password: string, label: string): Promise<void> {
  const o = await api<{ challenge: string; rpId: string; userId: string; nick: string; algorithms: number[]; exclude: string[] }>('POST', '/passkeys/start', { password });
  const c = (await ask(() =>
    navigator.credentials.create({
      publicKey: {
        challenge: bytes(o.challenge),
        rp: { id: o.rpId, name: 'ONYVIQ' },
        user: { id: bytes(o.userId), name: o.nick, displayName: o.nick },
        pubKeyCredParams: o.algorithms.map((alg) => ({ type: 'public-key', alg })),
        excludeCredentials: o.exclude.map((id) => ({ type: 'public-key', id: bytes(id) })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        attestation: 'none',
        timeout: 120_000,
      },
    }),
  )) as PublicKeyCredential;
  const r = c.response as AuthenticatorAttestationResponse;
  const key = r.getPublicKey?.();
  if (!key) throw new Error('Dieser Browser ist dafür zu alt. Bitte aktualisiere ihn.');
  await api('POST', '/passkeys', { id: text(c.rawId), clientDataJSON: text(r.clientDataJSON), authenticatorData: text(r.getAuthenticatorData()), publicKey: text(key), algorithm: r.getPublicKeyAlgorithm(), label });
}

export async function signInWithPasskey(): Promise<void> {
  const o = await api<{ challenge: string; rpId: string }>('POST', '/passkeys/login/start');
  const c = (await ask(() => navigator.credentials.get({ publicKey: { challenge: bytes(o.challenge), rpId: o.rpId, userVerification: 'required', timeout: 120_000 } }))) as PublicKeyCredential;
  const r = c.response as AuthenticatorAssertionResponse;
  await api('POST', '/passkeys/login', { id: text(c.rawId), clientDataJSON: text(r.clientDataJSON), authenticatorData: text(r.authenticatorData), signature: text(r.signature) });
}
