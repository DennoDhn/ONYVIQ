/**
 * A small server on this machine: PostgreSQL, nginx with TLS and ONYVIQ share two CPUs (BOX_CPUS) and a fixed amount of memory
 * (Linux control groups v1, needs root). The configuration files are the ones from deploy/.
 * Not included: the operating system itself, real networks, the speed of another processor or disk.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { migrate } from '../src/migrate';

const PG = '/usr/lib/postgresql/16/bin';
export const HOST = 'onyviq.localhost';
export const PORT = 8443;
const API = 4391;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const q = (list: number[], p: number) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor((p / 100) * list.length))] ?? NaN);
/** Every visitor has an own address, as limits per address would see them. */
export const address = (i: number) => `127.${10 + (i >> 16)}.${(i >> 8) & 255}.${(i & 253) + 1}`;

export async function openBox(memoryMb: number, o: { flags?: (dir: string) => string; env?: Record<string, string>; log?: boolean } = {}) {
  const groups = { memory: '/sys/fs/cgroup/memory/onyviq-box', cpu: '/sys/fs/cgroup/cpu/onyviq-box', acct: '/sys/fs/cgroup/cpuacct/onyviq-box' };
  for (const g of new Set(Object.values(groups))) mkdirSync(g, { recursive: true });
  writeFileSync(`${groups.memory}/memory.limit_in_bytes`, String(memoryMb * 1024 * 1024));
  writeFileSync(`${groups.cpu}/cpu.cfs_period_us`, '100000');
  writeFileSync(`${groups.cpu}/cpu.cfs_quota_us`, String(Number(process.env.BOX_CPUS ?? 2) * 100000));
  const enter = Object.values(groups).map((g) => `echo $$ > ${g}/cgroup.procs`).join('; ');
  const boxed = (cmd: string, env: Record<string, string> = {}) => spawn('bash', ['-c', `${enter}; exec ${cmd}`], { env: { PATH: process.env.PATH!, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });
  const stat = (file: string) => Object.fromEntries(readFileSync(file, 'utf8').trim().split('\n').map((l) => l.split(' ')).map(([k, v]) => [k!, Number(v)])) as Record<string, number>;

  const dir = mkdtempSync('/tmp/onyviq-box-');
  chmodSync(dir, 0o755);
  const run = (cmd: string) => execFileSync('bash', ['-c', cmd], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  const owned = `${dir}/pg`;
  let server: ChildProcess | undefined;
  let nginx: ChildProcess | undefined;
  let database: ChildProcess | undefined;
  const url = (user: string) => `postgres://${user}@/onyviq?host=${owned}`;

  const box = {
    dir,
    url,
    memory() {
      const s = stat(`${groups.memory}/memory.stat`);
      const mb = (n = 0) => Math.round(n / 1048576);
      return { processes: mb(s.total_rss), shared: mb(s.total_shmem), cache: mb(s.total_cache), used: mb(Number(readFileSync(`${groups.memory}/memory.usage_in_bytes`, 'utf8'))) };
    },
    cpuSeconds: () => Number(readFileSync(`${groups.acct}/cpuacct.usage`, 'utf8')) / 1e9,
    throttled: () => stat(`${groups.cpu}/cpu.stat`),
    timesAtLimit: () => Number(readFileSync(`${groups.memory}/memory.failcnt`, 'utf8')),
    killedForMemory: () => Number(readFileSync(`${groups.memory}/memory.oom_control`, 'utf8').match(/oom_kill (\d+)/)?.[1] ?? 0),
    logs: () => Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.log')).map((f) => [f, statSync(`${dir}/${f}`).size])),
    metrics: async () => (await (await fetch(`http://127.0.0.1:${API}/internal/metrics`)).json()) as Record<string, number>,
    get server() {
      return server!;
    },
    start() {
      server = boxed(`${process.execPath} --max-old-space-size=256 --enable-source-maps ${o.flags?.(dir) ?? ''} dist-server/main.mjs${o.log ? ` >> ${dir}/server.log 2>&1` : ''}`, {
        APP_ENV: 'alpha', NODE_ENV: 'production', APP_ORIGIN: `https://${HOST}:${PORT}`, PORT: String(API), DATABASE_URL: url('onyviq'), APP_SECRET: 'x'.repeat(48), LOG_LEVEL: 'error', FEATURE_TRAFFIC: 'true', FEATURE_MARKET: 'true', MAX_CONNECTIONS: '2000', ERASURE_LOG: `${dir}/erasures.log`, EXPORT_DIR: `${dir}/exports`,
        ...(process.env.PLAIN_MALLOC ? {} : { MALLOC_MMAP_THRESHOLD_: '1048576' }), ...o.env,
      }); // prettier-ignore
    },
    async ready() {
      const t = Date.now();
      for (let i = 0; i < 300; i++) {
        if ((await fetch(`http://127.0.0.1:${API}/readyz`).catch(() => null))?.ok) return Date.now() - t;
        await sleep(50);
      }
      throw new Error('server does not answer');
    },
    async stopServer(signal: NodeJS.Signals = 'SIGTERM') {
      const old = server!;
      if (old.exitCode !== null) return;
      old.kill(signal);
      await new Promise((r) => old.once('exit', r));
    },
    /** The database stands still for a while, as on a disk or a host that does not answer. */
    async freezeDatabase(ms: number) {
      const inside = readFileSync(`${groups.memory}/cgroup.procs`, 'utf8').trim().split('\n').map(Number);
      const own = inside.filter((p) => { try { return readFileSync(`/proc/${p}/comm`, 'utf8').trim() === 'postgres'; } catch { return false; } }); // prettier-ignore
      const signal = (s: NodeJS.Signals) => { for (const p of own) try { process.kill(p, s); } catch { /* has ended */ } }; // prettier-ignore
      signal('SIGSTOP');
      await sleep(ms);
      signal('SIGCONT');
    },
    async close() {
      const stop = async (p?: ChildProcess, s: NodeJS.Signals = 'SIGTERM') => { if (!p || p.exitCode !== null || p.signalCode) return; p.kill(s); await Promise.race([new Promise((r) => p.once('exit', r)), sleep(8000)]); }; // prettier-ignore
      await stop(server);
      await stop(nginx);
      await stop(database, 'SIGINT');
      await sleep(300);
      for (const g of new Set(Object.values(groups))) try { rmdirSync(g); } catch { /* still in use */ } // prettier-ignore
      rmSync(dir, { recursive: true, force: true });
    },
    /** nginx and the server, after the data is in place. */
    async open() {
      run(`openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=${HOST} -keyout ${dir}/privkey.pem -out ${dir}/fullchain.pem 2>/dev/null`);
      cpSync('dist-live', `${dir}/web`, { recursive: true });
      for (const f of ['proxy', 'headers']) cpSync(`deploy/nginx/${f}.conf`, `${dir}/snippets/onyviq-${f}.conf`, { recursive: true });
      let site = readFileSync('deploy/nginx/site.conf', 'utf8');
      for (const [from, to] of [[/@DOMAIN@/g, HOST], [/@CERT@/g, dir], [/^\s*listen \[::\].*$/gm, ''], [/listen 443/g, `listen ${PORT}`], [/listen 80 /g, 'listen 8480 '], [/127\.0\.0\.1:3000/g, `127.0.0.1:${API}`], [/\/opt\/onyviq\/current\/web/g, `${dir}/web`], [/include snippets/g, `include ${dir}/snippets`], [/\/var\/log\/nginx/g, dir]] as [RegExp, string][]) site = site.replace(from, to); // prettier-ignore
      writeFileSync(`${dir}/nginx.conf`, `user www-data;\nworker_processes 1;\npid ${dir}/nginx.pid;\nerror_log ${dir}/error.log;\nworker_rlimit_nofile 8192;\nevents { worker_connections 2048; }\nhttp {\ninclude /etc/nginx/mime.types;\nsendfile on;\ngzip on;\n${site}\n}\n`);
      nginx = boxed(`nginx -c ${dir}/nginx.conf -g 'daemon off;'`);
      box.start();
      await box.ready();
    },
  };

  try {
    run(`install -d -o postgres -g postgres ${owned} && su postgres -s /bin/bash -c "${PG}/initdb -D ${owned}/data --locale=C.UTF-8 -A trust >/dev/null"`);
    run(`cp deploy/config/postgresql.conf ${owned}/data/onyviq.conf && echo "include 'onyviq.conf'" >> ${owned}/data/postgresql.conf && echo "unix_socket_directories = '${owned}'" >> ${owned}/data/postgresql.conf`);
    database = boxed(`setpriv --reuid=postgres --regid=postgres --init-groups ${PG}/postgres -D ${owned}/data`);
    for (let i = 0; i < 50; i++) if (run(`${PG}/pg_isready -q -h ${owned} && echo ok || true`).trim() === 'ok') break; else await sleep(200); // prettier-ignore
    run(`psql -q -h ${owned} -U postgres -c "create role onyviq login" -c "create database onyviq"`);
    await migrate(url('postgres'), 'server/migrations', { appRole: 'onyviq' });
  } catch (e) {
    await box.close();
    throw e;
  }
  return box;
}
