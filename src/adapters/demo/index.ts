import type { Id } from '../../domain/types';
import { GLOBAL_ROOM_ID, isDirect } from '../../state/core';
import { engine } from './engine';

/** Demo adapter: fictional world, simulated in this browser tab. Same names as `adapters/api`. */
export * from './actions';

export const init = () => engine.init();

/** Opens a stream while it is on screen. Returns the function that leaves it again. */
export function openChannel(id: Id): () => void {
  if (isDirect(id) || id === GLOBAL_ROOM_ID) {
    engine.focusRoom(null);
    engine.ensureChannel(id);
    return () => {};
  }
  engine.focusRoom(id);
  return () => engine.focusRoom(null);
}
export const loadOlder = (id: Id) => engine.loadOlder(id);
export const reportRendered = (n: number) => engine.reportRendered(n);
/** Typing is only simulated for others. */
export function sendTyping(_channelId: Id, _on: boolean) {}
