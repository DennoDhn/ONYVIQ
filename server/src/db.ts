import pg from 'pg';

// bigint counters stay far below 2^53; timestamps travel as epoch milliseconds.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (v) => new Date(v).getTime());

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface Q {
  rows<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T | undefined>;
  /** Number of affected rows. */
  run(sql: string, params?: unknown[]): Promise<number>;
}

function wrap(c: { query(sql: string, params?: unknown[]): Promise<pg.QueryResult> }): Q {
  return {
    rows: async <T extends Row>(sql: string, params?: unknown[]) => (await c.query(sql, params)).rows as T[],
    one: async <T extends Row>(sql: string, params?: unknown[]) => (await c.query(sql, params)).rows[0] as T | undefined,
    run: async (sql, params) => (await c.query(sql, params)).rowCount ?? 0,
  };
}

export class Db implements Q {
  readonly pool: pg.Pool;
  private q: Q;
  rows: Q['rows'];
  one: Q['one'];
  run: Q['run'];

  constructor(url: string, max: number, onError: (e: Error) => void = () => {}) {
    this.pool = new pg.Pool({
      connectionString: url,
      max,
      idleTimeoutMillis: 60_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      idle_in_transaction_session_timeout: 10_000,
      application_name: 'onyviq',
      // Tells the database that this version enforces protected rooms (migration 003) , knows the roles of 0.9 (migration 004) and what came with 0.10 (migration 005).
      options: '-c onyviq.spaces=1 -c onyviq.platform=1 -c onyviq.companion=1',
    });
    // An idle connection dropped by a database restart must not take the process down.
    this.pool.on('error', onError);
    this.q = wrap(this.pool);
    this.rows = this.q.rows;
    this.one = this.q.one;
    this.run = this.q.run;
  }

  async tx<T>(fn: (q: Q) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    let broken: Error | undefined;
    try {
      await c.query('begin');
      const out = await fn(wrap(c));
      await c.query('commit');
      return out;
    } catch (e) {
      await c.query('rollback').catch((r: Error) => (broken = r));
      throw e;
    } finally {
      c.release(broken);
    }
  }

  close() {
    return this.pool.end();
  }
}

export const isUniqueViolation = (e: unknown, constraint?: string) =>
  (e as { code?: string }).code === '23505' && (!constraint || (e as { constraint?: string }).constraint === constraint);
