import { describe, expect, it } from 'vitest';
import { migratePersisted, toV3 } from '../../src/adapters/demo/migrate';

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

const migrate = (old: Record<string, unknown>) => toV3(old) as unknown as Data;

describe('storage migration v2 → v3', () => {
  it('drops the youth identity and youth data', () => {
    const d = migrate(
      { personaId: 'p-custom', custom: { nick: 'Jung', band: 'youth', interests: [] }, prefs: {}, blocked: ['b-youth-3', 'b-adult-4'], muted: [], convFlags: { 'b-youth-1': { favorite: true } }, favoritesRooms: ['y-lounge', 'r-midnight'] },
    );
    expect(d.custom).toBeNull();
    expect(d.personaId).toBeNull();
    expect(d.blocked).toEqual(['b-4']);
    expect(d.convFlags).toEqual({});
    expect(d.favoritesRooms).toEqual(['r-midnight']);
  });

  it('keeps an adult identity but stores only nick, interests and the confirmation time', () => {
    const d = migrate({ personaId: 'p-custom', custom: { nick: 'Kai', band: 'adult', interests: ['music'], birthYear: 1990 }, prefs: {} });
    expect(d.personaId).toBe('p-custom');
    expect(Object.keys(d.custom!).sort()).toEqual(['adultConfirmedAt', 'interests', 'nick']);
  });

  it('maps themes and effect levels', () => {
    const t = (theme: string, fx: string) => migrate({ prefs: { theme, fx } }).prefs;
    expect(t('obsidian-gold', 'ultra')).toMatchObject({ theme: 'obsidian', fx: 'vivid' });
    expect(t('midnight-sapphire', 'signature')).toMatchObject({ theme: 'saphir', fx: 'calm' });
    expect(t('arctic-platinum', 'eco')).toMatchObject({ theme: 'platin', fx: 'calm' });
    expect(t('rose-quartz', 'whatever')).toMatchObject({ theme: 'obsidian', fx: 'vivid' });
  });

  it('turns rejectImages into receiveImages and never pre-allows images', () => {
    const d = migrate({ rejectImages: true, convFlags: { 'b-adult-7': { favorite: true } } });
    expect(d.prefs.receiveImages).toBe(false);
    expect(d.rejectImages).toBeUndefined();
    expect(d.convFlags['b-7']).toMatchObject({ favorite: true, imagesAllowed: false });
  });

  it('refuses unknown versions and broken data', () => {
    expect(migratePersisted({}, 1)).toBeNull();
    expect(migratePersisted('kaputt', 2)).toBeNull();
  });
});

describe('storage migration v3 → v4', () => {
  it('gives the lists to the person they belonged to', () => {
    const d = migratePersisted({ personaId: 'p-mila', blocked: ['b-4'], prefs: {} }, 3) as { own: Record<string, { blocked: string[] }> };
    expect(Object.keys(d.own)).toEqual(['p-mila']);
    expect(d.own['p-mila']!.blocked).toEqual(['b-4']);
  });
});
