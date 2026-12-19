/*
 * ECLIPSE Signature FX – shared, one-shot effects with adjustable intensity.
 *
 *   sweep    Champagne Sweep: a short metallic shimmer across an activated control
 *   pulse    Signature Pulse: a brief, controlled light response (special interactions)
 *   confirm  Precision Feedback: a crisp light ring for confirmed actions
 *
 * Effects are CSS animations on a class that is added and removed again; nothing loops.
 * Intensity follows the effect level (data-fx on <html>): eco plays none of them, signature
 * plays them softly, ultra fully. Reduced motion turns them into instant state changes.
 */
export type FxKind = 'sweep' | 'pulse' | 'confirm';

function level(): 'eco' | 'signature' | 'ultra' {
  const v = document.documentElement.dataset.fx;
  return v === 'eco' || v === 'ultra' ? v : 'signature';
}

function calm(): boolean {
  const m = document.documentElement.dataset.motion;
  if (m === 'reduced') return true;
  if (m === 'full') return false;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Plays a one-shot effect on an element. Safe to call repeatedly; restarts the effect. */
export function playFx(el: Element | null | undefined, kind: FxKind) {
  if (!el || level() === 'eco' || calm()) return;
  const cls = `fx-${kind}`;
  el.classList.remove(cls);
  // restart the animation on the next frame
  requestAnimationFrame(() => {
    el.classList.add(cls);
    window.setTimeout(() => el.classList.remove(cls), 900);
  });
}

/** Controls that answer activation with a Champagne Sweep. */
const SWEEP_TARGETS = '.btn--primary, .ec-seg__item, .tabbar__item, .rail__item, [data-fx-sweep]';

/** Installs the delegated activation listener once (idempotent). Returns an uninstall function. */
export function installFx(): () => void {
  const onDown = (e: PointerEvent) => {
    const t = (e.target as Element | null)?.closest?.(SWEEP_TARGETS);
    if (t && !(t as HTMLButtonElement).disabled) playFx(t, 'sweep');
  };
  document.addEventListener('pointerdown', onDown, { passive: true });
  return () => document.removeEventListener('pointerdown', onDown);
}
