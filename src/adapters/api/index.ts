import type { Id } from '../../domain/types';
import { sanitizePrefs } from '../../domain/prefs';
import { deviceFx, isDirect, useApp } from '../../state/core';
import { watchCounts } from './count';
import { watchFaults } from './faults';
import { boot, loadDevicePrefs, sendTypingState, watchDevice } from './live';

/** Live adapter: talks to the ONYVIQ server. Same names as `adapters/demo`. */
export * from './actions';
export { loadOlder, openChannel } from './live';

export function init() {
  useApp.setState((s) => ({ prefs: sanitizePrefs(loadDevicePrefs(), { ...s.prefs, fx: deviceFx() }) }));
  watchFaults();
  watchCounts();
  watchDevice();
  void boot();
}

export const reportRendered = (_n: number) => {};
export function sendTyping(channelId: Id, on: boolean) {
  const s = useApp.getState();
  if (isDirect(channelId) || s.rooms.find((r) => r.id === channelId)?.joined) sendTypingState(channelId, on);
}
