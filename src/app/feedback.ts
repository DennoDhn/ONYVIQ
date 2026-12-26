import { quietNow } from '../domain/quiet';
import { toast, useApp } from '../state/core';
import { navigate } from './history';

/**
 * Optional, quiet feedback: a short original chime (synthesised, no asset) and haptics where
 * supported. Both default off. Every kind follows its own setting, and quiet hours silence all.
 */
let ctx: AudioContext | null = null;
function chime() {
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime;
    for (const [i, f] of [659.25, 987.77].entries()) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.09);
      g.gain.linearRampToValueAtTime(0.05, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 0.65);
    }
  } catch {
    /* audio unavailable */
  }
}

export const isQuiet = (d: Date) => d.getHours() >= 22 || d.getHours() < 7;

export type FeedbackKind = 'mention' | 'private' | 'request';
const PREF = { mention: 'notifyMentions', private: 'notifyPrivate', request: 'notifyRequests' } as const;
const NOTE = { mention: 'Jemand hat dich erwähnt', private: 'Neue private Nachricht', request: 'Neue Nachrichtenanfrage' };
const PATH = { mention: '/global', private: '/private', request: '/private' };

let last = 0;
export function feedback(kind: FeedbackKind, path = PATH[kind]) {
  const { prefs, me } = useApp.getState();
  if (!prefs[PREF[kind]] || quietNow(me?.quiet)?.pause || (prefs.quietHours && isQuiet(new Date()))) return;
  // A short note only where the person cannot see the message anyway.
  if (!document.hidden && !location.hash.startsWith(`#${path}`)) toast(NOTE[kind], 'neutral', { label: 'Ansehen', run: () => navigate(path) });
  if (Date.now() - last < 1500) return;
  last = Date.now();
  if (prefs.sound && !document.hidden) chime();
  if (prefs.haptics && 'vibrate' in navigator) navigator.vibrate?.(12);
}
