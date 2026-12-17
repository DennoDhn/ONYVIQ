import type { FeatureFlags } from '../domain/types';

/**
 * Feature flags. Modules that are not implemented to a usable level stay off and invisible.
 * In production these come from the server and are audited when changed.
 */
export const FLAGS: FeatureFlags = {
  rooms: true,
  private: true,
  privateImages: true,
  reputation: true,
  pulse: true,
  council: true,
  signal: false,
  places: false,
  demoStudio: true,
};

export const BUILD = {
  version: __APP_VERSION__,
  commit: __APP_COMMIT__,
  builtAt: __APP_BUILD_TIME__,
};
