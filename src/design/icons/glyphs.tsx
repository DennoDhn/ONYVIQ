import type { ReactElement } from 'react';
import { circle, gem, ring } from './make';

/**
 * Marks of theme worlds and rooms on their stone. The database keeps one character per world, chosen in the
 * Council; here it becomes a drawing of the same family. A character nobody has drawn yet stays a letter.
 */
const MARKS: Record<string, [name: string, line: string, fill?: string]> = {
  '◇': ['Treffpunkt', 'M12 4.4 19.6 12 12 19.6 4.4 12Z', gem(12, 12, 2.4)],
  '§': ['Gesellschaft', 'M12 4v15.6M8 19.8h8M4.4 7.4 12 5.8l7.6 1.6M2.8 13.4 5 7.6l2.2 5.8ZM16.8 13.4 19 7.6l2.2 5.8Z'],
  '€': ['Wirtschaft', 'M4 19.6h16M5.6 16.4v-4M10 16.4V9.6M14.4 16.4v-5.2M18.8 16.4V6.4', gem(18.8, 3.8, 1.5)],
  '✎': ['Beruf', 'M3.4 8.4 12 4.4l8.6 4L12 12.4ZM7 10.4v5.2l5 2.6 5-2.6v-5.2M20.4 8.8v6'],
  '⌂': ['Zuhause', 'M4 11.4 12 4.6l8 6.8v8.2H4ZM9.8 19.4v-5h4.4v5'],
  '✚': ['Gesundheit', 'M12 20.2 4 12V7.8l3-3h2.6L12 7.2l2.4-2.4H17l3 3V12ZM7.6 11.6h2.6l1.8-2.8 1.8 4.4 1-1.6h1.8'],
  '⌘': ['Technik', 'M7 7h10v10H7ZM10 3.8V7M14 3.8V7M10 17v3.2M14 17v3.2M3.8 10H7M3.8 14H7M17 10h3.2M17 14h3.2', gem(12, 12, 2)],
  '⛭': ['Mobilität', `${ring(12, 12, 8.2)}${circle(12, 12, 2.6)}M12 14.8v5M9.6 11 4.6 9.4M14.4 11l5-1.6`],
  '♪': ['Musik und Freizeit', 'M9.4 17.4V5.6l9.4-1.8v11.6M9.4 9.4l9.4-1.8', gem(7, 17.4, 2.8) + gem(16.4, 15.4, 2.8)],
  '⚑': ['Region', 'M3.2 19.2 9 8.4l3.6 6 2.6-3.6 5.6 8.4Z', gem(16.6, 6, 2)],
  '?': ['Erfahrung', 'M3.4 13.6l4.2-4.2h3.6l1.4 1.6 1.8-1.6h2.4l3.8 4.2M6 14.8l4 4h3.6l4.8-4.6', gem(12, 5, 1.8)],
  '❖': ['Schutz', 'M12 3.4 19 6.4v5.8l-2.8 4.8-4.2 3.6-4.2-3.6L5 12.2V6.4Z', gem(12, 11, 2.4)],
  '☾': ['Nacht', 'M13.6 4.4a7.8 7.8 0 1 0 6.2 10.4 6.8 6.8 0 0 1-6.2-10.4Z', gem(17.8, 7, 1.7)],
  '⌁': ['Energie', 'M13.4 3.8 6.2 13h5l-.8 7.2L17.8 11h-5Z'],
  '✦': ['Funke', 'M12 3.6l2.4 6 6 2.4-6 2.4-2.4 6-2.4-6-6-2.4 6-2.4Z'],
  '▤': ['Nachrichten', 'M4.4 5h15.2v14.4H4.4ZM8 9h8M8 12.4h8M8 15.8h4.6'],
  '❄': ['Norden', 'M12 3.6v16.8M4.8 7.8l14.4 8.4M19.2 7.8 4.8 16.2M9.8 5.4 12 7.4l2.2-2M9.8 18.6l2.2-2 2.2 2'],
  '◎': ['Global', `${ring(12, 12, 8)}M4.4 14l4.4-2.6h6.4L19.6 14`, gem(18, 6, 1.7)],
};

export const GLYPHS = Object.entries(MARKS).map(([char, [name]]) => ({ char, name }));

export function Glyph({ char, size }: { char: string; size: number }): ReactElement {
  const m = MARKS[char];
  if (!m) return <>{char}</>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d={m[1]} stroke="currentColor" strokeWidth={size < 20 ? 1.9 : 1.6} strokeLinecap="square" strokeLinejoin="bevel" />
      {m[2] && <path d={m[2]} fill="currentColor" />}
    </svg>
  );
}
