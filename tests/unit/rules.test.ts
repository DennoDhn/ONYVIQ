import { describe, expect, it } from 'vitest';
import { checkSend, DEFAULT_SEND_POLICY, recordSend } from '../../src/domain/rateLimit';
import { rankForScore } from '../../src/domain/reputation';
import { createRng, hashString } from '../../src/domain/random';
import { nextCase, nextDelivery, nextRequest } from '../../src/domain/stateMachines';

describe('rate limits', () => {
  it('enforces slow mode with remaining wait time', () => {
    const r = checkSend([1000], 4000, { ...DEFAULT_SEND_POLICY, slowModeSeconds: 10 });
    expect(r).toEqual({ ok: false, waitMs: 7000, reason: 'slow-mode' });
    expect(checkSend([1000], 11_000, { ...DEFAULT_SEND_POLICY, slowModeSeconds: 10 }).ok).toBe(true);
  });
  it('enforces the burst window', () => {
    let h: number[] = [];
    for (let i = 0; i < 5; i++) h = recordSend(h, 1000 + i * 100);
    const r = checkSend(h, 1600, DEFAULT_SEND_POLICY);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('burst');
    expect(checkSend(h, 11_001, DEFAULT_SEND_POLICY).ok).toBe(true);
  });
  it('exempt actors are not limited', () => {
    expect(checkSend([1000], 1001, { ...DEFAULT_SEND_POLICY, slowModeSeconds: 60 }, true).ok).toBe(true);
  });
});

describe('state machines', () => {
  it('delivery: pending → sent → delivered → read, failures can retry', () => {
    expect(nextDelivery('pending', 'ack')).toBe('sent');
    expect(nextDelivery('sent', 'deliver')).toBe('delivered');
    expect(nextDelivery('delivered', 'read')).toBe('read');
    expect(nextDelivery('pending', 'fail')).toBe('failed');
    expect(nextDelivery('failed', 'retry')).toBe('pending');
    expect(nextDelivery('read', 'fail')).toBeNull();
  });
  it('requests: only pending can be accepted; block is always possible', () => {
    expect(nextRequest('pending', 'accept')).toBe('accepted');
    expect(nextRequest('declined', 'accept')).toBeNull();
    expect(nextRequest('accepted', 'block')).toBe('blocked');
    expect(nextRequest('blocked', 'accept')).toBeNull();
  });
  it('cases: open cases must be assigned before resolution', () => {
    expect(nextCase('open', 'resolve')).toBeNull();
    expect(nextCase('open', 'assign')).toBe('assigned');
    expect(nextCase('assigned', 'resolve')).toBe('resolved');
    expect(nextCase('resolved', 'reopen')).toBe('review');
  });
});

describe('reputation', () => {
  it('maps scores to ranks; legacy is never reached by score', () => {
    expect(rankForScore(0)).toBe('member');
    expect(rankForScore(45)).toBe('regular');
    expect(rankForScore(130)).toBe('insider');
    expect(rankForScore(10_000_000)).toBe('elite');
  });
});

describe('deterministic demo randomness', () => {
  it('same seed gives the same sequence', () => {
    const a = createRng(hashString('onyviq'));
    const b = createRng(hashString('onyviq'));
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });
});
