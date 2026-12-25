import { describe, expect, it } from 'vitest';
import { signalLabel, signalProblem, type SignalInput } from '../../src/domain/signal';

const base: SignalInput = { kind: 'report', title: 'Fähre fährt nach Winterfahrplan', body: 'Beispieltext mit ausreichender Länge.', sources: [{ name: 'Beispielquelle' }] };
const now = 1_000_000_000_000;
const h = 3_600_000;

describe('Signal rules', () => {
  it('news, notices and traffic need a named source', () => {
    expect(signalProblem(base, now)).toBeUndefined();
    for (const kind of ['report', 'notice', 'traffic'] as const) expect(signalProblem({ ...base, kind, sources: [], expiresAt: now + h }, now)).toMatch(/Quelle/);
    expect(signalProblem({ ...base, kind: 'community', sources: [] }, now)).toBeUndefined();
  });
  it('traffic and dates need an end; traffic is checked again after three days', () => {
    expect(signalProblem({ ...base, kind: 'traffic' }, now)).toMatch(/bis wann/);
    expect(signalProblem({ ...base, kind: 'event' }, now)).toMatch(/bis wann/);
    expect(signalProblem({ ...base, kind: 'traffic', expiresAt: now + 73 * h }, now)).toMatch(/höchstens/);
    expect(signalProblem({ ...base, kind: 'traffic', expiresAt: now + 5 * h }, now)).toBeUndefined();
    expect(signalProblem({ ...base, expiresAt: now - 1 }, now)).toMatch(/Vergangenheit/);
    expect(signalProblem({ ...base, kind: 'event', startsAt: now + 2 * h, expiresAt: now + h }, now)).toMatch(/vor dem Beginn/);
  });
  it('source addresses are complete https links', () => {
    for (const url of ['http://a.example', 'javascript:alert(1)', 'https://x']) expect(signalProblem({ ...base, sources: [{ name: 'a', url }] }, now)).toMatch(/https/);
  });
  it('corrections and withdrawals are named', () => {
    expect(signalLabel({ kind: 'traffic', status: 'corrected' })).toBe('Verkehr · korrigiert');
    expect(signalLabel({ kind: 'report', status: 'retracted' })).toBe('Zurückgezogen');
  });
});
