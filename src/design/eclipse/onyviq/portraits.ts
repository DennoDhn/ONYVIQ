import type { PortraitId } from '../../../domain/types';

/**
 * Synthetic portraits of fictional adults (AI-generated, see assets/LICENSES.md).
 * Used only for labelled fictional demo personas. Three sizes per portrait:
 *   96  for avatars of 32–48 CSS px (covers 2× screens)
 *   192 for medallions up to ~96 CSS px
 *   300 for the profile view
 * `no-inline` keeps every portrait a separate, cacheable file (nothing ends up in the JS bundle).
 */
const files = import.meta.glob<string>('./portraits/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });

export type PortraitSize = 96 | 192 | 300;

export function portraitUrl(id: PortraitId, size: PortraitSize): string | undefined {
  return files[`./portraits/${id}-${size}.webp`];
}

/** Picks the smallest file that stays sharp at the given CSS size on a 2×–3× screen. */
export function portraitFor(id: PortraitId, cssSize: number): { src: string; srcSet: string } | undefined {
  const s96 = portraitUrl(id, 96);
  const s192 = portraitUrl(id, 192);
  const s300 = portraitUrl(id, 300);
  if (!s96 || !s192 || !s300) return undefined;
  if (cssSize <= 48) return { src: s96, srcSet: `${s96} 96w, ${s192} 192w` };
  if (cssSize <= 96) return { src: s192, srcSet: `${s192} 192w, ${s300} 300w` };
  return { src: s300, srcSet: `${s192} 192w, ${s300} 300w` };
}
