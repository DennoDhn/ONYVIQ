/**
 * Versioned, size-limited local persistence for harmless demo state only
 * (preferences, favourites, demo profile choices). Never real personal data.
 * Robust against disabled or full storage: the app keeps working in memory.
 */
const KEY = 'onyviq.demo';
export const STORAGE_VERSION = 4;
const MAX_BYTES = 200_000;

export interface Envelope<T> {
  v: number;
  savedAt: string;
  data: T;
}

export type StorageStatus = 'ok' | 'unavailable' | 'full';
let status: StorageStatus = 'ok';
export const storageStatus = () => status;

function store(): Storage | null {
  try {
    const s = globalThis.localStorage;
    const probe = '__onyviq_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    status = 'unavailable';
    return null;
  }
}

export function loadState(migrate?: (old: unknown, version: number) => unknown): unknown {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(KEY);
    if (!raw) return null;
    const env = JSON.parse(raw) as Partial<Envelope<unknown>>;
    if (env.v === STORAGE_VERSION) return env.data;
    const migrated = migrate?.(env.data, Number(env.v)) ?? null;
    if (!migrated) s.removeItem(KEY);
    return migrated;
  } catch {
    s.removeItem(KEY);
    return null;
  }
}

export function saveState<T>(data: T): StorageStatus {
  const s = store();
  if (!s) return status;
  const env: Envelope<T> = { v: STORAGE_VERSION, savedAt: new Date().toISOString(), data };
  const raw = JSON.stringify(env);
  if (raw.length > MAX_BYTES) {
    status = 'full';
    return status;
  }
  try {
    s.setItem(KEY, raw);
    status = 'ok';
  } catch {
    status = 'full';
  }
  return status;
}

export function clearState() {
  try {
    globalThis.localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}
