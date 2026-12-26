import { MODULE_IDS, type ModuleId } from '../../src/domain/modules';
import { tellMembers } from './areas';
import { audit, requirePermission } from './audit';
import type { Config } from './config';
import type { Ctx } from './ctx';
import type { Q } from './db';
import { conflict } from './errors';
import type { Me } from './session';

/**
 * Module switches. The configuration says what may run at all; the owner can switch it off (and back
 * on) while the service runs. A switch in the database never enables what the configuration forbids.
 */
export class Modules {
  private off = new Set<ModuleId>();
  private allowed: Record<ModuleId, boolean>;
  constructor(cfg: Config) {
    this.allowed = { communities: cfg.FEATURE_COMMUNITIES, trust: cfg.FEATURE_TRUST, 'safe-zone': cfg.FEATURE_SAFE_ZONE, signal: cfg.FEATURE_SIGNAL, games: cfg.FEATURE_GAMES, 'private-images': cfg.FEATURE_PRIVATE_IMAGES, support: cfg.FEATURE_SUPPORT, wishes: cfg.FEATURE_WISHES, insights: cfg.FEATURE_INSIGHTS, newsletter: cfg.FEATURE_NEWSLETTER, modbot: cfg.FEATURE_MODBOT, traffic: cfg.FEATURE_TRAFFIC, market: cfg.FEATURE_MARKET, ads: cfg.FEATURE_ADS };
  }
  async load(q: Q) {
    this.off = new Set((await q.rows('select id from modules where not enabled')).map((r) => r.id as ModuleId));
  }
  mayRun = (id: ModuleId) => this.allowed[id];
  on = (id: ModuleId) => this.allowed[id] && !this.off.has(id);
}

export async function list(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'audit.read', { action: 'module.list', objectType: 'module', objectId: '*' });
  const rows = await c.db.rows('select * from modules');
  return MODULE_IDS.map((id) => {
    const r = rows.find((x) => x.id === id);
    return { id, allowed: c.modules.mayRun(id), on: c.modules.on(id), reason: (r?.reason ?? '') as string, at: (r?.updated_at ?? undefined) as number | undefined };
  });
}

export async function setModule(c: Ctx, me: Me, id: ModuleId, enabled: boolean, reason: string) {
  const entry = { permission: 'flags.manage' as const, action: enabled ? 'module.on' : 'module.off', objectType: 'module', objectId: id, reason };
  await requirePermission(c.db, me, 'flags.manage', entry);
  if (enabled && !c.modules.mayRun(id)) throw conflict('Dieses Modul ist in der Serverkonfiguration nicht freigegeben.');
  await c.db.tx(async (q) => {
    await q.run('insert into modules (id, enabled, reason, updated_by) values ($1, $2, $3, $4) on conflict (id) do update set enabled = $2, reason = $3, updated_by = $4, updated_at = now()', [id, enabled, reason, me.id]);
    await audit(q, me, entry);
  });
  await c.modules.load(c.db);
  // A module that is switched off ends for everybody right away, also for those who are in it.
  c.hub.recheck();
  if (id === 'safe-zone' || id === 'trust') await tellMembers(c);
  c.hub.toAll({ t: 'config' });
}
