import { createHash } from 'node:crypto';
import type { Ctx } from './ctx';

/**
 * Faults are counted, not collected: what broke, where and how often. No person, no address, no
 * message. Anything that could be personal is taken out before it is stored.
 */

const MAX_KINDS_PER_DAY = 300;

export function scrub(text: string, max = 200): string {
  return text
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<mail>')
    // Quoted parts often carry values.
    .replace(/(["'`„“])(?:(?!\1).){1,400}\1/g, '<text>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, '<id>')
    .replace(/[\w-]{24,}/g, '<key>')
    .replace(/\d{3,}/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Only the position inside our own files: `index-abc.js:1:2345`. */
export const place = (stack: string | undefined) => (/([\w.-]+\.m?js:\d+(?::\d+)?)/.exec(stack ?? '')?.[1] ?? '').slice(0, 120);

export async function recordFault(c: Pick<Ctx, 'db'>, source: 'app' | 'server', input: { message: string; place?: string; version?: string }) {
  const message = scrub(input.message) || 'Unbekannter Fehler';
  const where = (input.place ?? '').replace(/[^\w./: -]/g, '').slice(0, 120);
  const version = (input.version ?? '').replace(/[^\w.+-]/g, '').slice(0, 30);
  const fingerprint = createHash('sha256').update(`${message}|${where}|${version}`).digest('hex').slice(0, 16);
  await c.db.run(
    `insert into error_reports (source, fingerprint, message, place, version)
     select $1, $2, $3, $4, $5 where exists (select 1 from error_reports where day = current_date and source = $1 and fingerprint = $2) or (select count(*) from error_reports where day = current_date and source = $1) < $6
     on conflict (day, source, fingerprint) do update set count = error_reports.count + 1, last_at = now()`,
    [source, fingerprint, message, where, version, MAX_KINDS_PER_DAY],
  );
}

/** Warnings of this process for the export. Scrubbed before they are kept, gone after a restart. */
const kept: { at: string; level: 'warn' | 'error'; message: string; detail: string }[] = [];
export function remember(level: 'warn' | 'error', o: object, message = '') {
  const { err, code, route } = o as { err?: unknown; code?: unknown; route?: unknown };
  // Known fields only: whatever else a line carries stays in the journal of the server.
  kept.push({ at: new Date().toISOString().slice(0, 16) + 'Z', level, message: scrub(message), detail: scrub([route, code, typeof err === 'string' ? err : ''].filter(Boolean).join(' ')) });
  if (kept.length > 300) kept.shift();
}
export const recentLogs = () => [...kept];

export interface Sample {
  rssMb: number;
  heapMb: number;
  connections: number;
  loopP99Ms: number;
  messages: number;
  errors: number;
  dropped: number;
  dbMb: number;
}

export interface HostSample {
  cpuPct?: number;
  load1?: number;
  memTotalMb?: number;
  memFreeMb?: number;
  swapUsedMb?: number;
  diskTotalMb?: number;
  diskFreeMb?: number;
  p95: number;
  requests: number;
  dbConnections: number;
}
export const saveSample = (c: Ctx, s: Sample, h: HostSample) =>
  c.db.run(
    `insert into ops_samples (rss_mb, heap_mb, connections, loop_p99_ms, messages, errors, dropped, db_mb, cpu_pct, load1, mem_total_mb, mem_free_mb, swap_used_mb, disk_total_mb, disk_free_mb, p95_ms, requests, db_connections, queue)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, (select count(*) from mail_outbox where status in ('queued', 'sending'))) on conflict do nothing`,
    [s.rssMb, s.heapMb, s.connections, s.loopP99Ms, s.messages, s.errors, s.dropped, s.dbMb, h.cpuPct ?? null, h.load1 ?? null, h.memTotalMb ?? null, h.memFreeMb ?? null, h.swapUsedMb ?? null, h.diskTotalMb ?? null, h.diskFreeMb ?? null, h.p95, h.requests, h.dbConnections],
  );

/** The course of one day in half hours, and the faults of two weeks. */
export async function overview(c: Ctx) {
  const [course, faults] = await Promise.all([
    c.db.rows(
      `select to_timestamp(floor(extract(epoch from at) / 1800) * 1800) as at, max(rss_mb) as rss_mb, max(connections) as connections, max(loop_p99_ms) as loop_p99_ms, sum(messages)::int as messages, sum(errors)::int as errors
         from ops_samples where at > now() - interval '24 hours' group by 1 order by 1`,
    ),
    c.db.rows(
      `select source, fingerprint, min(message) as message, min(place) as place, max(version) as version, sum(count)::int as count, max(last_at) as last_at
         from error_reports where day > current_date - 14 group by source, fingerprint order by max(last_at) desc limit 50`,
    ),
  ]);
  return {
    course: course.map((r) => ({ at: r.at as number, rssMb: r.rss_mb as number, connections: r.connections as number, loopP99Ms: Math.round((r.loop_p99_ms as number) * 10) / 10, messages: r.messages as number, errors: r.errors as number })),
    faults: faults.map((r) => ({ source: r.source as 'app' | 'server', id: `${r.source}:${r.fingerprint}`, message: r.message as string, place: r.place as string, version: r.version as string, count: r.count as number, lastAt: r.last_at as number })),
  };
}
