import { circle, gem, ring } from './make';

/** Drawings of titles and badges: the same hand as the icons, on a cut stone. */
const MARKS: Record<string, [name: string, line: string, light?: string]> = {
  dawn: ['Morgen', 'M3.6 16.8h16.8M6.8 16.6a5.2 5.2 0 0 1 10.4 0M12 7.6v2M5.6 10.2l1.5 1.3M18.4 10.2l-1.5 1.3', gem(12, 4.6, 1.5)],
  anchor: ['Anker', `${circle(12, 6, 2.2)}M12 8.4v11.4M7.6 11.4h8.8M4.6 14.2c.6 3.4 3.6 5.4 7.4 5.8 3.8-.4 6.8-2.4 7.4-5.8`],
  compass: ['Kompass', `${circle(12, 12, 8)}M15.6 8.4l-2.2 5-5 2.2 2.2-5Z`, gem(12, 12, 1.2)],
  rings: ['Jahresringe', `${circle(12, 12, 8)}${circle(11.4, 12.4, 5)}`, gem(11, 12.8, 1.9)],
  hand: ['Helfende Hand', 'M4 14.4l3.4-3h4l2.8 1.8h-3.4M4 19.4h9.8l6.2-5.6-1.6-1.4-4 2.6', gem(13.6, 6.2, 2.2)],
  star: ['Stern', 'M12 3.4l2.4 6.2 6.2 2.4-6.2 2.4L12 20.6l-2.4-6.2L3.4 12l6.2-2.4Z', gem(12, 12, 1.6)],
  arch: ['Tor', 'M5 20V9.4L9 4.6h6l4 4.8V20M9.2 20v-7l1.6-2h2.4l1.6 2v7M3.4 20h17.2', gem(12, 7.6, 1.2)],
  moon: ['Mond', 'M13.4 4.2a8 8 0 1 0 6.4 10.6 7 7 0 0 1-6.4-10.6Z', gem(18, 6.6, 1.7)],
  gem: ['Stein', 'M7.6 4.6h8.8l4 5.2L12 20 3.6 9.8ZM3.8 9.8h16.4M7.8 4.8 12 9.8l4.2-5M12 9.8V20'],
  aurora: ['Polarlicht', 'M4 15.6V8.4l2.6-3v10M9 17.4V6.6L11.6 4v13.2M14 16.4V8l2.6-2.6v10.8M3.6 20.2h16.8', gem(19.6, 5, 1.4)],
  founding: ['Gründung', 'M12 3.2l7.4 4.3v8.9L12 20.8l-7.4-4.4V7.5ZM7.2 14.6h9.6M8.6 14.4a3.4 3.4 0 0 1 6.8 0', gem(12, 7.8, 1.5)],
  idea: ['Idee', 'M9.2 16.8v-2.2l-2.8-3.4V8l3-3.6h5.2l3 3.6v3.2l-2.8 3.4v2.2ZM10 20h4', gem(12, 9.6, 1.7)],
  bug: ['Fundstück', 'M8 9.4h8v6.8l-4 3.8-4-3.8ZM9.4 9.2V7.4L12 5l2.6 2.4v1.8M8 12H4.4M8 15.2 5 17.6M16 12h3.6M16 15.2l3 2.4', gem(12, 13.8, 1.3)],
  flag: ['Fahne', 'M6 20.6V4.2h12l-3 4 3 4H6.2', gem(6, 3, 1)],
  door: ['Offene Tür', 'M5.4 20V5.2l8-1.8V20M13.6 5.4h4.6V20M3.4 20h17.2', gem(10.6, 12, 1.3)],
  pin: ['Ort', 'M12 20.8l-6.4-8.2V8l4-4h4.8l4 4v4.6Z', gem(12, 9.8, 2)],
};
export const AWARD_MARK = Object.fromEntries(Object.entries(MARKS).map(([k, [name]]) => [k, name]));

export function AwardGlyph({ glyph, size = 24, off }: { glyph: string; size?: number; off?: boolean }) {
  const m = MARKS[glyph] ?? ['', ring(12, 12, 7), gem(12, 12, 2)];
  return (
    <svg className={`award-glyph ${off ? 'is-off' : ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d={m[1]} stroke="currentColor" strokeWidth={size < 20 ? 1.9 : 1.6} strokeLinecap="square" strokeLinejoin="bevel" />
      {m[2] && <path d={m[2]} className="oi__light" />}
    </svg>
  );
}
