import type { Config } from './config';
import type { Keys } from './crypto';
import type { Db } from './db';
import type { Hub } from './hub';
import type { Mailer } from './mail';
import type { Challenges } from './passkeys';
import type { People } from './people';
import type { Pusher } from './push';

export interface Log {
  info(o: object, m?: string): void;
  warn(o: object, m?: string): void;
  error(o: object, m?: string): void;
}

/** Everything a service needs. One instance per process, no globals. */
export interface Ctx {
  cfg: Config;
  db: Db;
  keys: Keys;
  mail: Mailer;
  hub: Hub;
  people: People;
  push: Pusher;
  /** Open passkey questions, see `passkeys.ts`. */
  challenges: Challenges;
  log: Log;
  counters: { messages: number; errors: number; rejected: number; dropped: number };
}
