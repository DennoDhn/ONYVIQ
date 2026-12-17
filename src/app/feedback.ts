import { bandOf, useApp } from '../state/store';
import { globalRoomId } from '../adapters/demo/seed';

/**
 * Optional, quiet feedback for mentions: a short original chime (synthesised, no asset)
 * and haptics where supported. Both default off and respect quiet hours.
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

function quietNow() {
  const h = new Date().getHours();
  return h >= 22 || h < 7;
}

export function initFeedback() {
  let lastLen = 0;
  let lastChannel = '';
  useApp.subscribe((s) => {
    if (!s.personaId) return;
    const gid = globalRoomId(bandOf(s));
    const ch = s.channels[gid];
    if (!ch) return;
    if (gid !== lastChannel) {
      lastChannel = gid;
      lastLen = ch.ids.length;
      return;
    }
    if (ch.ids.length <= lastLen) {
      lastLen = ch.ids.length;
      return;
    }
    const fresh = ch.ids.slice(lastLen);
    lastLen = ch.ids.length;
    const mentioned = fresh.some((id) => ch.byId[id]?.mentions.includes(s.personaId!));
    if (!mentioned || !s.prefs.notifyMentions || (s.prefs.quietHours && quietNow())) return;
    if (s.prefs.sound && !document.hidden) chime();
    if (s.prefs.haptics && 'vibrate' in navigator) navigator.vibrate?.(12);
  });
}
