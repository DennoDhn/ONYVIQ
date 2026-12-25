import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

/**
 * Forward-only migrations. Runs as the owning database role, one process at a time, each file in
 * its own transaction. An already applied file that was edited afterwards stops the run.
 */
export async function migrate(url: string, dir: string, opts: { appRole?: string; log?: (s: string) => void; upTo?: string } = {}): Promise<string[]> {
  const log = opts.log ?? (() => {});
  const c = new pg.Client({ connectionString: url, application_name: 'onyviq-migrate' });
  await c.connect();
  const applied: string[] = [];
  try {
    await c.query('select pg_advisory_lock(727100)');
    await c.query('create table if not exists schema_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())');
    const done = new Map((await c.query('select name, checksum from schema_migrations')).rows.map((r: { name: string; checksum: string }) => [r.name, r.checksum]));
    const files = readdirSync(dir).filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f)).sort();
    for (const name of done.keys()) if (!files.includes(name)) log(`Hinweis: ${name} ist angewendet, aber in dieser Version unbekannt (neuere Datenbank).`);
    for (const f of files) {
      if (opts.upTo && f > opts.upTo) break;
      const sql = readFileSync(join(dir, f), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      if (done.has(f)) {
        if (done.get(f) !== checksum) throw new Error(`Migration ${f} wurde nach der Anwendung verändert.`);
        continue;
      }
      await c.query('begin');
      try {
        await c.query("set local lock_timeout = '10s'");
        await c.query(sql);
        await c.query('insert into schema_migrations (name, checksum) values ($1, $2)', [f, checksum]);
        await c.query('commit');
      } catch (e) {
        await c.query('rollback');
        throw new Error(`Migration ${f} fehlgeschlagen: ${(e as Error).message}`, { cause: e });
      }
      applied.push(f);
      log(`Angewendet: ${f}`);
    }
    if (opts.appRole) {
      const role = c.escapeIdentifier(opts.appRole);
      await c.query('begin');
      await c.query(`grant usage on schema public to ${role}`);
      await c.query(`grant select, insert, update, delete on all tables in schema public to ${role}`);
      await c.query(`grant usage, select on all sequences in schema public to ${role}`);
      await c.query(`revoke update, delete, truncate on audit_events from ${role}`);
      await c.query(`revoke insert, update, delete on schema_migrations from ${role}`);
      await c.query('commit');
    }
  } finally {
    await c.end();
  }
  return applied;
}
