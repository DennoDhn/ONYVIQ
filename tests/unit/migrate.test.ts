import { describe, expect, it } from 'vitest';
import { migratePersisted } from '../../src/adapters/demo/migrate';

type Data = {
  personaId: string | null;
  custom: { nick: string; interests: string[]; adultConfirmedAt: number } | null;
  prefs: { theme: string; fx: string; receiveImages: boolean };
  blocked: string[];
  muted: string[];
  convFlags: Record<string, { imagesAllowed: boolean; favorite: boolean }>;
  favoritesRooms: string[];
  rejectImages?: boolean;
};

describe('storage migration v2 → v3', () => {
  it('drops the youth identity and youth data', () => {
    const d = migratePersisted<Data>(
      { personaId: 'p-custom', custom: { nick: 'Jung', band: 'youth', interests: [] }, prefs: {}, blocked: ['b-youth-3', 'b-adult-4'], muted: [], convFlags: { 'b-youth-1': { favorite: true } }, favoritesRooms: ['y-lounge', 'r-midnight'] },
      2,
    )!;
    expect(d.custom).toBeNull();
    expect(d.personaId).toBeNull();
    expect(d.blocked).toEqual(['b-4']);
    expect(d.convFlags).toEqual({});
    expect(d.favoritesRooms).toEqual(['r-midnight']);
  });

  it('keeps an adult identity but stores only nick, interests and the confirmation time', () => {
    const d = migratePersisted<Data>({ personaId: 'p-custom', custom: { nick: 'Kai', band: 'adult', interests: ['music'], birthYear: 1990 }, prefs: {} }, 2)!;
    expect(d.personaId).toBe('p-custom');
    expect(Object.keys(d.custom!).sort()).toEqual(['adultConfirmedAt', 'interests', 'nick']);
  });

  it('maps themes and effect levels', () => {
    const t = (theme: string, fx: string) => migratePersisted<Data>({ prefs: { theme, fx } }, 2)!.prefs;
    expect(t('obsidian-gold', 'ultra')).toMatchObject({ theme: 'obsidian', fx: 'vivid' });
    expect(t('midnight-sapphire', 'signature')).toMatchObject({ theme: 'saphir', fx: 'calm' });
    expect(t('arctic-platinum', 'eco')).toMatchObject({ theme: 'platin', fx: 'calm' });
    expect(t('rose-quartz', 'whatever')).toMatchObject({ theme: 'obsidian', fx: 'vivid' });
  });

  it('turns rejectImages into receiveImages and never pre-allows images', () => {
    const d = migratePersisted<Data>({ rejectImages: true, convFlags: { 'b-adult-7': { favorite: true } } }, 2)!;
    expect(d.prefs.receiveImages).toBe(false);
    expect(d.rejectImages).toBeUndefined();
    expect(d.convFlags['b-7']).toMatchObject({ favorite: true, imagesAllowed: false });
  });

  it('refuses unknown versions and broken data', () => {
    expect(migratePersisted({}, 1)).toBeNull();
    expect(migratePersisted('kaputt', 2)).toBeNull();
  });
});
