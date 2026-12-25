import type { Id } from '../../src/domain/types';
import type { Config } from './config';

/**
 * Interface to services that check age or identity. ONYVIQ stores the result only: kind, provider,
 * opaque receipt and end of validity. Documents, pictures, names and dates of birth stay with the
 * provider and must never be returned here.
 */
export type ProofKind = 'adult' | 'identity';

export interface ProofResult {
  passed: boolean;
  /** Receipt number at the provider, without personal data. */
  reference: string;
  validDays: number;
}

export interface ProofProvider {
  id: string;
  label: string;
  kinds: ProofKind[];
  /** Invented results. Only ever accepted in development and in tests. */
  simulated: boolean;
  /** Begins a check. The person goes to `redirect` and comes back with a one-time token. */
  start(o: { requestId: Id; kind: ProofKind; returnTo: string }): Promise<{ redirect: string | null }>;
  /** Exchanges the token for the result, server to server. Throws when it is not genuine. */
  finish(o: { requestId: Id; kind: ProofKind; token: string }): Promise<ProofResult>;
}

/** Stands in for a real service, so that every step around it can be tested. Proves nothing. */
export const testProvider: ProofProvider = {
  id: 'test',
  label: 'Testverfahren ohne Beweiskraft',
  kinds: ['adult', 'identity'],
  simulated: true,
  start: async () => ({ redirect: null }),
  finish: async ({ requestId, token }) => ({ passed: token === 'pass', reference: `test-${requestId.slice(0, 8)}`, validDays: 365 }),
};

export class Proofs {
  private list: ProofProvider[];
  constructor(cfg: Pick<Config, 'APP_ENV' | 'PROOF_PROVIDER'>, extra: ProofProvider[] = []) {
    const live = cfg.APP_ENV === 'alpha' || cfg.APP_ENV === 'production';
    // The environment decides, not a setting: a simulated result can never count in real operation.
    this.list = [...extra, testProvider].filter((p) => p.id === cfg.PROOF_PROVIDER && !(live && p.simulated));
  }
  accepted = () => this.list.map((p) => p.id);
  for = (kind: ProofKind) => this.list.find((p) => p.kinds.includes(kind));
  byId = (id: string) => this.list.find((p) => p.id === id);
}
