import { create } from 'zustand';
import type { Id } from '../domain/types';

/**
 * Rooms visited last. Stays on this device and is never sent; signing out removes it.
 * Rooms of protected areas are left out, see `RoomView`.
 */
const KEY = 'onyviq.recent';
const MAX = 6;
const read = (): Id[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is Id => typeof x === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
};
export const useRecent = create<{ ids: Id[] }>(() => ({ ids: read() }));

export function visited(id: Id) {
  const ids = [id, ...useRecent.getState().ids.filter((x) => x !== id)].slice(0, MAX);
  useRecent.setState({ ids });
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* private window */
  }
}
window.addEventListener('onyviq:forget', () => {
  useRecent.setState({ ids: [] });
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
});
