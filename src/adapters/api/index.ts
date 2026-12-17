/**
 * Production API adapter — NOT AVAILABLE.
 *
 * ONYVIQ currently runs exclusively as a local demo on GitHub Pages. There is no server,
 * no real account system and no real messaging. This adapter is a fail-closed stub so that
 * accidental use can never mix demo and real data. See docs/live-gates.md before enabling.
 */
export const API_AVAILABLE = false as const;

export function createApiAdapter(): never {
  throw new Error('ONYVIQ API adapter is not available in this build (demo only, fail-closed).');
}
