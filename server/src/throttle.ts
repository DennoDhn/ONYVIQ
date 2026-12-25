import type { Q } from './db';
import { limited } from './errors';

/** Persistent counter with a fixed window. Throws once the limit is exceeded. */
export async function throttle(q: Q, key: string, limit: number, windowSeconds: number, message = 'Zu viele Versuche. Bitte warte etwas.') {
  const r = await q.one(
    `insert into throttle (key, hits, window_ends) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       hits = case when throttle.window_ends < now() then 1 else throttle.hits + 1 end,
       window_ends = case when throttle.window_ends < now() then now() + make_interval(secs => $2) else throttle.window_ends end
     returning hits, window_ends`,
    [key, windowSeconds],
  );
  if (r!.hits > limit) throw limited(message, Math.max(1000, r!.window_ends - Date.now()));
}

export const clearThrottle = (q: Q, key: string) => q.run('delete from throttle where key = $1', [key]);

/** In-memory token bucket for request floods. Bounded: idle entries are dropped. */
export class Buckets {
  private map = new Map<string, { tokens: number; at: number }>();
  constructor(
    private rate: number,
    private burst: number,
    private maxKeys = 10_000,
  ) {}
  take(key: string, now = Date.now()): boolean {
    const b = this.map.get(key) ?? { tokens: this.burst, at: now };
    b.tokens = Math.min(this.burst, b.tokens + ((now - b.at) / 1000) * this.rate);
    b.at = now;
    const ok = b.tokens >= 1;
    if (ok) b.tokens--;
    this.map.delete(key);
    this.map.set(key, b);
    if (this.map.size > this.maxKeys) this.map.delete(this.map.keys().next().value!);
    return ok;
  }
}
