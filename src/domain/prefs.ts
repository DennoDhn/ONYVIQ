import type { UserPreferences } from './types';

export const DEFAULT_PREFS: UserPreferences = {
  theme: 'obsidian',
  density: 'classic',
  fontScale: 1,
  motion: 'system',
  fx: 'vivid',
  sound: false,
  haptics: false,
  enter: 'auto',
  reduceOthersCosmetics: false,
  readReceipts: true,
  showPresence: true,
  allowRequests: 'everyone',
  receiveImages: false,
  notifyMentions: true,
  notifyPrivate: true,
  notifyRequests: true,
  quietHours: false,
  notifyEvents: true,
  notifyTraffic: false,
  notifyProgress: true,
  startAtMine: false,
  mailTickets: false,
  mailDigest: false,
  statistics: true,
};

const CHOICES: Partial<Record<keyof UserPreferences, readonly string[]>> = {
  theme: ['obsidian', 'saphir', 'platin'],
  density: ['classic', 'compact', 'comfort'],
  motion: ['system', 'reduced', 'full'],
  fx: ['calm', 'vivid'],
  enter: ['auto', 'send', 'newline'],
  allowRequests: ['everyone', 'shared-interest', 'nobody'],
};

/** Accepts anything (storage, network) and returns valid preferences. Unknown or broken values fall back. */
export function sanitizePrefs(raw: unknown, base: UserPreferences = DEFAULT_PREFS): UserPreferences {
  const out: Record<string, unknown> = { ...base };
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const key = k as keyof UserPreferences;
      if (!Object.hasOwn(base, key)) continue;
      const choices = CHOICES[key];
      if (choices ? choices.includes(v as string) : key === 'fontScale' ? typeof v === 'number' && v >= 0.9 && v <= 1.3 : typeof v === 'boolean') out[key] = v;
    }
  }
  return out as unknown as UserPreferences;
}
