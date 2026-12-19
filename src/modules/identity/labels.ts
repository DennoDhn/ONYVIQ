import type { Interest, ThemeId } from '../../domain/types';

export const INTEREST_LABEL: Record<Interest, string> = {
  talk: 'Unterhaltung',
  friends: 'Freundschaften',
  meet: 'Kennenlernen',
  flirt: 'Flirt',
  photos: 'Fotos teilen',
};

export const THEMES: { id: ThemeId; name: string; note: string; swatch: [string, string, string] }[] = [
  { id: 'obsidian', name: 'Obsidian', note: 'Titan, Champagner', swatch: ['#08090b', '#16181c', '#d9bf8c'] },
  { id: 'saphir', name: 'Saphir', note: 'Saphirglas, Platin', swatch: ['#060912', '#121a2a', '#c4d0e2'] },
  { id: 'platin', name: 'Platin', note: 'Aluminium, Tageslicht', swatch: ['#eceae6', '#fbfaf8', '#5b6470'] },
];

export const FX_LEVELS: { id: 'calm' | 'vivid'; name: string; note: string }[] = [
  { id: 'calm', name: 'Ruhig', note: 'Volle Materialtiefe, Licht steht still' },
  { id: 'vivid', name: 'Lebendig', note: 'Mikroanimationen, Lichtbewegung, Reaktionen' },
];
