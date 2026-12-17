import type { Millis } from './types';

/**
 * Client-side mirror of the send policy. In production the server is authoritative;
 * this exists so the UI can explain limits before a request is rejected.
 */
export interface SendPolicy {
  slowModeSeconds: number;
  /** Sliding window burst limit. */
  burst: number;
  windowMs: number;
}

export const DEFAULT_SEND_POLICY: SendPolicy = { slowModeSeconds: 0, burst: 5, windowMs: 10_000 };

export interface SendCheck {
  ok: boolean;
  /** Milliseconds until sending is possible again. */
  waitMs: number;
  reason?: 'slow-mode' | 'burst';
}

export function checkSend(history: Millis[], now: Millis, policy: SendPolicy, exempt = false): SendCheck {
  if (exempt) return { ok: true, waitMs: 0 };
  const last = history.length ? history[history.length - 1]! : -Infinity;
  if (policy.slowModeSeconds > 0) {
    const next = last + policy.slowModeSeconds * 1000;
    if (now < next) return { ok: false, waitMs: next - now, reason: 'slow-mode' };
  }
  const inWindow = history.filter((t) => now - t < policy.windowMs);
  if (inWindow.length >= policy.burst) {
    const oldest = inWindow[0]!;
    return { ok: false, waitMs: oldest + policy.windowMs - now, reason: 'burst' };
  }
  return { ok: true, waitMs: 0 };
}

export function recordSend(history: Millis[], now: Millis, keepMs = 60_000): Millis[] {
  return [...history.filter((t) => now - t < keepMs), now];
}
