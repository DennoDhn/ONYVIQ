import { readFile, stat, statfs } from 'node:fs/promises';
import { cpus } from 'node:os';
import { z } from 'zod';
import type { Ctx } from './ctx';
import { templates } from './mailTemplates';
import { throttle } from './throttle';

/**
 * State of the machine as far as an ordinary service may see it: /proc and the free space. What needs
 * root (failed services, backup, certificate) is written to a small file by the health check of the
 * server; this service only reads it. There is no way to start anything from here.
 */
export interface HostNow {
  cpuPct?: number;
  load1?: number;
  cores: number;
  memTotalMb?: number;
  memFreeMb?: number;
  swapUsedMb?: number;
  swapTotalMb?: number;
  diskTotalMb?: number;
  diskFreeMb?: number;
}

let before: { idle: number; all: number } | undefined;
const mb = (kb: number | undefined) => (kb === undefined ? undefined : Math.round(kb / 1024));

export function parseCpu(text: string) {
  const v = (/^cpu\s+(.+)$/m.exec(text)?.[1] ?? '').split(/\s+/).map(Number);
  return v.length < 5 || v.some(Number.isNaN) ? undefined : { idle: v[3]! + v[4]!, all: v.slice(0, 8).reduce((a, b) => a + b, 0) };
}

/** CPU is the average since the call before. */
export async function readHost(dir = '/'): Promise<HostNow> {
  const read = (p: string) => readFile(p, 'utf8').catch(() => '');
  const [cpuText, mem, load, disk] = await Promise.all([read('/proc/stat'), read('/proc/meminfo'), read('/proc/loadavg'), statfs(dir).catch(() => undefined)]);
  const kb = (name: string) => {
    const m = new RegExp(`^${name}:\\s+(\\d+)`, 'm').exec(mem);
    return m ? Number(m[1]) : undefined;
  };
  const cpu = parseCpu(cpuText);
  const all = cpu && before ? cpu.all - before.all : 0;
  const cpuPct = all > 0 ? Math.round((1 - (cpu!.idle - before!.idle) / all) * 1000) / 10 : undefined;
  if (cpu) before = cpu;
  const [swapTotal, swapFree] = [kb('SwapTotal'), kb('SwapFree')];
  return {
    cpuPct,
    load1: load ? Number(load.split(' ')[0]) : undefined,
    cores: cpus().length || 1,
    memTotalMb: mb(kb('MemTotal')),
    memFreeMb: mb(kb('MemAvailable')),
    swapTotalMb: mb(swapTotal),
    swapUsedMb: swapTotal === undefined || swapFree === undefined ? undefined : mb(swapTotal - swapFree),
    diskTotalMb: disk ? Math.round((disk.blocks * disk.bsize) / 1048576) : undefined,
    diskFreeMb: disk ? Math.round((disk.bavail * disk.bsize) / 1048576) : undefined,
  };
}

const file = z.object({
  at: z.number(),
  failedUnits: z.array(z.string().regex(/^[\w@.:-]{1,80}$/)).max(20),
  lastBackup: z.number().nullable(),
  restarts: z.number().int().min(0),
  certDays: z.number().int().nullable(),
  problems: z.array(z.string().max(120)).max(20),
});
export type HostReport = z.output<typeof file>;
/** Times are seconds, as the shell writes them. */
export async function readReport(c: Pick<Ctx, 'cfg'>): Promise<(HostReport & { fresh: boolean }) | null> {
  if (!c.cfg.HOST_STATUS_FILE) return null;
  try {
    if ((await stat(c.cfg.HOST_STATUS_FILE)).size > 10_000) return null;
    const r = file.parse(JSON.parse(await readFile(c.cfg.HOST_STATUS_FILE, 'utf8')));
    return { ...r, at: r.at * 1000, lastBackup: r.lastBackup === null ? null : r.lastBackup * 1000, fresh: Date.now() - r.at * 1000 < 15 * 60_000 };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------- thresholds */

export const DEFAULT_LIMITS = { cpuPct: 85, memFreeMb: 80, swapUsedMb: 1024, diskPct: 85, p95Ms: 1000, loopMs: 200, queue: 100, dbPct: 80, backupHours: 36 };
export type Limits = typeof DEFAULT_LIMITS;
export const limitsShape = z.object({
  cpuPct: z.number().int().min(20).max(100),
  memFreeMb: z.number().int().min(20).max(4096),
  swapUsedMb: z.number().int().min(50).max(16384),
  diskPct: z.number().int().min(30).max(98),
  p95Ms: z.number().int().min(100).max(10_000),
  loopMs: z.number().int().min(20).max(5000),
  queue: z.number().int().min(5).max(100_000),
  dbPct: z.number().int().min(20).max(100),
  backupHours: z.number().int().min(6).max(336),
});
export async function limits(c: Pick<Ctx, 'db'>): Promise<Limits> {
  const r = limitsShape.partial().safeParse((await c.db.one(`select value from settings where key = 'limits'`))?.value ?? {});
  return { ...DEFAULT_LIMITS, ...(r.success ? r.data : {}) };
}

export interface OpsRow {
  cpu_pct: number | null;
  mem_free_mb: number | null;
  swap_used_mb: number | null;
  disk_total_mb: number | null;
  disk_free_mb: number | null;
  p95_ms: number | null;
  loop_p99_ms: number;
  queue: number | null;
  db_connections: number | null;
}
/** Values over the limit for at least five of the last six samples, half an hour. A short peak is no problem. */
export function lasting(rows: OpsRow[], l: Limits, pool: number): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  if (rows.length < 6) return out;
  const last = rows.slice(-6);
  const check = (id: string, over: (r: OpsRow) => boolean, text: string) => last.filter(over).length >= 5 && out.push({ id, text });
  check('cpu', (r) => (r.cpu_pct ?? 0) >= l.cpuPct, `CPU seit 30 Minuten über ${l.cpuPct} %`);
  check('memory', (r) => (r.mem_free_mb ?? Infinity) <= l.memFreeMb, `Seit 30 Minuten weniger als ${l.memFreeMb} MB Arbeitsspeicher verfügbar`);
  check('swap', (r) => (r.swap_used_mb ?? 0) >= l.swapUsedMb, `Seit 30 Minuten mehr als ${l.swapUsedMb} MB Swap belegt`);
  check('disk', (r) => !!r.disk_total_mb && 100 - (100 * r.disk_free_mb!) / r.disk_total_mb >= l.diskPct, `Datenträger zu mehr als ${l.diskPct} % belegt`);
  check('response', (r) => (r.p95_ms ?? 0) >= l.p95Ms, `Antwortzeit (95 %) seit 30 Minuten bei ${l.p95Ms} ms oder darüber`);
  check('loop', (r) => r.loop_p99_ms >= l.loopMs, `Server seit 30 Minuten stark ausgelastet (Verzögerung über ${l.loopMs} ms)`);
  check('queue', (r) => (r.queue ?? 0) >= l.queue, `Mehr als ${l.queue} E-Mails warten`);
  check('database', (r) => (100 * (r.db_connections ?? 0)) / pool >= l.dbPct, `Datenbankverbindungen seit 30 Minuten zu über ${l.dbPct} % belegt`);
  return out;
}

export async function problems(c: Ctx): Promise<{ id: string; text: string }[]> {
  const l = await limits(c);
  const rows = (await c.db.rows(`select * from ops_samples where at > now() - interval '40 minutes' order by at`)) as unknown as OpsRow[];
  const out = lasting(rows, l, c.cfg.DB_POOL);
  const r = await readReport(c);
  if (r?.fresh) {
    if (r.failedUnits.length) out.push({ id: 'units', text: `Fehlgeschlagene Systemdienste: ${r.failedUnits.join(', ')}` });
    if (r.lastBackup !== null && Date.now() - r.lastBackup > l.backupHours * 3_600_000) out.push({ id: 'backup', text: `Letztes Backup ist älter als ${l.backupHours} Stunden` });
    if (r.certDays !== null && r.certDays < 14) out.push({ id: 'cert', text: `Zertifikat läuft in ${r.certDays} Tagen ab` });
  } else if (c.cfg.HOST_STATUS_FILE) out.push({ id: 'report', text: 'Die Systemprüfung des Servers meldet sich nicht' });
  return out;
}

/** Each cause at most once in six hours. Other alarms (ALERT_URL of the server) work without this service. */
export async function warn(c: Ctx) {
  if (!c.cfg.OPS_MAIL_TO || !c.mail.enabled) return;
  const fresh: string[] = [];
  for (const p of await problems(c)) {
    try {
      await throttle(c.db, `ops-warning:${p.id}`, 1, 6 * 3600);
      fresh.push(p.text);
    } catch {
      // Already told.
    }
  }
  if (fresh.length) await c.mail.post({ key: `ops:${Date.now()}`, kind: 'ops', to: c.cfg.OPS_MAIL_TO, hours: 6, content: templates.ops(fresh, c.cfg.APP_ORIGIN) });
}

/* ---------------------------------------------------------------- forecast */

/** Straight line through daily values. Says nothing below ten days or when the values do not follow a line. */
export function trend(points: { x: number; y: number }[]): { perDay: number; fit: number } | null {
  if (points.length < 10) return null;
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const sxx = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const sxy = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const syy = points.reduce((s, p) => s + (p.y - my) ** 2, 0);
  if (!sxx) return null;
  const fit = syy ? (sxy * sxy) / (sxx * syy) : 0;
  return { perDay: sxy / sxx, fit };
}
