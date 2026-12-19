import type { Interest, ThemeId } from '../../domain/types';

export const INTEREST_LABEL: Record<Interest, string> = {
  talk: 'Unterhaltung',
  friends: 'Freundschaften',
  meet: 'Kennenlernen',
  flirt: 'Flirt',
  photos: 'Fotos teilen',
};

export const THEMES: { id: ThemeId; name: string; note: string; swatch: [string, string, string] }[] = [
  { id: 'obsidian-gold', name: 'Obsidian Gold', note: 'Signature', swatch: ['#090b0e', '#171a20', '#d6bc8b'] },
  { id: 'midnight-sapphire', name: 'Midnight Sapphire', note: 'Mondlicht, Saphir', swatch: ['#070a12', '#141b28', '#b8c7dc'] },
  { id: 'royal-emerald', name: 'Royal Emerald', note: 'Tiefgrün, Messing', swatch: ['#060b09', '#131d18', '#48b08d'] },
  { id: 'crimson-noir', name: 'Crimson Noir', note: 'Ochsenblut, Roségold', swatch: ['#0b0809', '#1c1517', '#d9a6ad'] },
  { id: 'arctic-platinum', name: 'Arctic Platinum', note: 'Tageslicht, Stahl', swatch: ['#f4f3f0', '#ffffff', '#8a6d3b'] },
  { id: 'amethyst', name: 'Amethyst', note: 'Graphit, Lavendel', swatch: ['#09080c', '#19161f', '#c7b3e6'] },
];
