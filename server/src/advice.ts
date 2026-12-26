import { TILES, type TileId } from '../../src/domain/dashboard';
import type { Id } from '../../src/domain/types';
import { audit, requirePermission } from './audit';
import type { Ctx } from './ctx';
import { notFound } from './errors';
import { collect, operation, rangeOf, type Figures, type Operation } from './insights';
import type { Me } from './session';

/**
 * Recommendations from the figures. Fixed rules, no model and no guessing: each one names the numbers
 * it is based on and the limit it uses. Nothing is changed by itself. A person decides, and that is noted.
 */
export interface Advice {
  /** Stable, so that a decision about it stays attached. */
  id: string;
  area: 'rooms' | 'wishes' | 'registration' | 'compat' | 'performance' | 'mail' | 'support' | 'modbot' | 'identity' | 'dashboard' | 'market';
  weight: 1 | 2 | 3;
  title: string;
  /** Figures behind it, in words. */
  because: string;
  /** The rule, so that anybody can check it. */
  rule: string;
}

const share = (a: number, b: number) => Math.round((100 * a) / b);

export function advise(f: Figures, o: Operation, tickets: { category: string; label: string; now: number; before: number }[]): Advice[] {
  const out: Advice[] = [];
  const add = (a: Advice) => out.push(a);
  const d = f.range.days;

  for (const t of f.topics.list) if (!t.rooms && (t.follows ?? 0) >= 10) add({ id: `room.demand:${t.id}`, area: 'rooms', weight: 2, title: `Raum zum Thema „${t.name}“ prüfen`, because: `${t.follows} Mitglieder folgen dem Thema, es gibt noch keinen Raum.`, rule: 'Mindestens 10 Mitglieder folgen einem Thema ohne aktiven Raum.' });
  for (const s of f.regions.states.items) {
    const t = f.topics.list.find((x) => x.name === s.name);
    if (t && !t.rooms && s.n >= 15) add({ id: `room.region:${t.id}`, area: 'rooms', weight: 1, title: `Regionalen Raum „${s.name}“ prüfen`, because: `${s.n} Mitglieder haben diese Region freiwillig angegeben, es gibt keinen Raum.`, rule: 'Mindestens 15 Mitglieder einer Region ohne eigenen Raum.' });
  }
  for (const s of f.rooms.similar) add({ id: `room.similar:${[s.a, s.b].sort().join('|').slice(0, 100)}`, area: 'rooms', weight: 1, title: `„${s.a}“ und „${s.b}“ vergleichen`, because: 'Die Namen sind sich sehr ähnlich. Vielleicht genügt ein gemeinsamer Raum.', rule: 'Mindestens 80 Prozent gleiche Wortanfänge im Namen.' });
  for (const r of f.rooms.list) {
    if (r.id === 'global') continue;
    if (d >= 28 && r.ageDays >= 60 && r.messages === 0) add({ id: `room.quiet:${r.id}`, area: 'rooms', weight: 1, title: `„${r.name}“: Archivieren oder beleben?`, because: `In ${d} Tagen keine Nachricht. Der Raum besteht seit ${r.ageDays} Tagen.`, rule: 'Raum älter als 60 Tage, keine Nachricht in mindestens 28 Tagen.' });
    if (r.messages >= 200 && r.before >= 50 && r.messages >= 2 * r.before) add({ id: `room.growth:${r.id}`, area: 'rooms', weight: 2, title: `Moderation für „${r.name}“ verstärken`, because: `${r.messages} Nachrichten in ${d} Tagen, davor ${r.before}.`, rule: 'Mindestens 200 Nachrichten und doppelt so viele wie im gleich langen Zeitraum davor (dort mindestens 50).' });
  }

  for (const w of f.wishes) if (w.status === 'open' && w.votes >= 10) add({ id: `wish.votes:${w.number}`, area: 'wishes', weight: w.votes >= 25 ? 3 : 2, title: `Wunsch „${w.title}“ einplanen oder beantworten`, because: `${w.votes} Stimmen, noch keine Entscheidung.`, rule: 'Offener Wunsch mit mindestens 10 Stimmen.' });

  const r = f.registration;
  if (r.opened >= 50 && r.done / r.opened < 0.4) add({ id: 'register.drop', area: 'registration', weight: 3, title: 'Registrierung überprüfen', because: `Nur ${share(r.done, r.opened)} Prozent der ${r.opened} geöffneten Formulare wurden abgeschlossen.`, rule: 'Mindestens 50 geöffnete Formulare, unter 40 Prozent Abschluss.' });
  const ob = f.onboarding;
  if ((ob.started ?? 0) >= 20 && (ob.skipped ?? 0) / ob.started! > 0.5) add({ id: 'onboarding.skip', area: 'registration', weight: 2, title: 'Einstieg kürzen oder klarer machen', because: `${share(ob.skipped!, ob.started!)} Prozent überspringen die ersten Schritte.`, rule: 'Mindestens 20 Durchläufe, mehr als die Hälfte übersprungen.' });
  const week = r.returned.find((x) => x.day === 7);
  if (week?.base && week.base >= 20 && week.n !== null && week.n / week.base < 0.15) add({ id: 'return.week', area: 'registration', weight: 2, title: 'Rückkehr neuer Mitglieder verbessern', because: `${share(week.n, week.base)} Prozent kommen am siebten Tag wieder (${week.n} von ${week.base}).`, rule: 'Mindestens 20 neue Mitglieder, unter 15 Prozent am siebten Tag.' });

  for (const x of f.technical.faults) if (x.source === 'app' && x.count >= 20) add({ id: `compat.fault:${x.message.slice(0, 60)}|${x.version}`, area: 'compat', weight: x.count >= 100 ? 3 : 2, title: 'Wiederkehrenden Fehler der App beheben', because: `${x.count}-mal: ${x.message.slice(0, 100)}${x.version ? ` (Version ${x.version})` : ''}`, rule: 'Mindestens 20 gleiche Meldungen im Zeitraum.' });
  const overflow = f.app.overflow.reduce((s, x) => s + x.n, 0);
  if (overflow >= 5) add({ id: 'compat.overflow', area: 'compat', weight: 3, title: 'Darstellung auf kleinen Bildschirmen prüfen', because: `${overflow}-mal war eine Ansicht breiter als der Bildschirm.`, rule: 'Mindestens 5 gemeldete Fälle.' });
  if (f.app.workerFailed >= 10) add({ id: 'compat.worker', area: 'compat', weight: 3, title: 'Aktualisierung der App prüfen', because: `${f.app.workerFailed} fehlgeschlagene Anmeldungen des Service Workers.`, rule: 'Mindestens 10 Fälle.' });
  if (f.visitors.visits >= 100 && f.app.liveFailed > f.visitors.visits * 0.05) add({ id: 'compat.live', area: 'compat', weight: 2, title: 'Live-Verbindung prüfen', because: `${f.app.liveFailed} gescheiterte Verbindungen bei ${f.visitors.visits} Starts.`, rule: 'Mehr als 5 Prozent der Starts, ab 100 Starts.' });

  for (const p of o.problems) add({ id: `ops:${p.id}`, area: 'performance', weight: 3, title: 'Betriebswarnung bearbeiten', because: p.text, rule: 'Grenzwert unter Betrieb mindestens 25 von 30 Minuten überschritten.' });
  if (f.technical.requests >= 1000 && f.technical.p95 >= o.limits.p95Ms) add({ id: 'perf.p95', area: 'performance', weight: 2, title: 'Antwortzeiten untersuchen', because: `95 Prozent der Anfragen brauchen bis zu ${f.technical.p95} ms.`, rule: `Ab 1000 Anfragen, Grenzwert ${o.limits.p95Ms} ms.` });
  const left = o.forecast.disk.daysToLimit;
  if (left !== null && left < 60) add({ id: 'perf.disk', area: 'performance', weight: left < 14 ? 3 : 2, title: 'Speicherplatz erweitern oder aufräumen', because: `Bei gleichem Wachstum (${o.forecast.disk.perDay} MB am Tag) ist die Grenze in etwa ${left} Tagen erreicht.`, rule: 'Gerade durch die Tageswerte, mindestens 10 Tage, weniger als 60 Tage bis zum Grenzwert.' });
  const swapped = o.course.slice(-48).filter((x) => (x.swap ?? 0) > 256).length;
  if (swapped >= 36) add({ id: 'perf.swap', area: 'performance', weight: 2, title: 'Mehr Arbeitsspeicher einplanen', because: 'Seit rund einem Tag sind dauerhaft über 256 MB ausgelagert.', rule: 'In 36 der letzten 48 halben Stunden mehr als 256 MB Swap.' });

  const m = f.mail.byStatus;
  const sent = Object.entries(m).filter(([s]) => !['queued', 'sending', 'cancelled'].includes(s)).reduce((s, [, n]) => s + n, 0);
  if (sent >= 50 && (m.bounced ?? 0) / sent > 0.04) add({ id: 'mail.bounces', area: 'mail', weight: 3, title: 'Unzustellbare E-Mails prüfen', because: `${share(m.bounced!, sent)} Prozent kommen zurück. Anbieter sperren den Versand ab etwa 4 Prozent.`, rule: 'Ab 50 E-Mails in 30 Tagen, mehr als 4 Prozent unzustellbar.' });
  if (sent >= 50 && (m.complained ?? 0) / sent > 0.0008) add({ id: 'mail.complaints', area: 'mail', weight: 3, title: 'Beschwerden über E-Mails ernst nehmen', because: `${m.complained} Beschwerden bei ${sent} E-Mails.`, rule: 'Mehr als 0,08 Prozent, ab 50 E-Mails.' });

  const b = f.modbot;
  const asked = b.answered + b.unanswered;
  if (asked >= 30 && b.unanswered / asked > 0.25) add({ id: 'modbot.missed', area: 'modbot', weight: 2, title: 'Hilfe von ModBOT ergänzen', because: `${share(b.unanswered, asked)} Prozent von ${asked} Fragen fanden keinen Artikel. Die Fragen selbst sind nicht gespeichert, Hinweise geben Support und Wünsche.`, rule: 'Ab 30 Fragen mehr als 25 Prozent ohne Treffer.' });
  const quit = b.abandoned.reduce((s, x) => s + x.n, 0);
  if (quit >= 20) add({ id: 'modbot.left', area: 'modbot', weight: 2, title: 'Melden einfacher machen', because: `${quit} Meldungen wurden begonnen und nicht abgeschickt, am häufigsten bei „${b.abandoned[0]!.name}“.`, rule: 'Mindestens 20 Abbrüche.' });
  const judged = b.dismissed + b.cases;
  if (judged >= 10 && b.dismissed / judged > 0.6) add({ id: 'modbot.rules', area: 'modbot', weight: 3, title: 'Regeln von ModBOT lockern', because: `${share(b.dismissed, judged)} Prozent der ${judged} geprüften Übergaben waren unbegründet.`, rule: 'Ab 10 geprüften Übergaben mehr als 60 Prozent verworfen.' });
  if (f.identity.thanks.eagerPairs >= 5) add({ id: 'identity.pairs', area: 'identity', weight: 1, title: 'Dank zwischen festen Paaren ansehen', because: `${f.identity.thanks.eagerPairs} Paare mit mindestens 10 Tagen Dank im Zeitraum. Punkte bringt das ab einer kleinen Grenze nicht mehr.`, rule: 'Mindestens 5 solche Paare.' });
  for (const t of f.dashboard.hidden.items) if ((f.dashboard.custom ?? 0) >= 20 && t.n / f.dashboard.custom! > 0.6) add({ id: `dashboard.hidden:${t.name}`, area: 'dashboard', weight: 1, title: `„${TILES[t.name as TileId]?.label ?? t.name}“ aus der Vorgabe nehmen`, because: `${share(t.n, f.dashboard.custom!)} Prozent der angepassten Ansichten zeigen diesen Bereich nicht.`, rule: 'Ab 20 eigenen Anordnungen mehr als 60 Prozent ausgeblendet.' });
  if (f.market.waiting >= 3) add({ id: 'market.waiting', area: 'market', weight: 2, title: 'Marktplatz-Einträge prüfen', because: `${f.market.waiting} Einträge warten länger als zwei Tage.`, rule: 'Mindestens 3 Einträge, älter als 2 Tage.' });

  for (const t of tickets) if (t.now >= 8 && t.now >= 2 * Math.max(1, t.before)) add({ id: `support:${t.category}`, area: 'support', weight: 2, title: `Häufung bei „${t.label}“ untersuchen`, because: `${t.now} Anfragen in 30 Tagen, davor ${t.before}.`, rule: 'Mindestens 8 Anfragen und doppelt so viele wie in den 30 Tagen davor.' });
  return out.sort((a, b) => b.weight - a.weight);
}

export async function current(c: Ctx, f?: Figures) {
  const { SUPPORT_CATEGORIES } = await import('../../src/domain/support');
  const [figures, op, tickets, states] = await Promise.all([
    f ?? collect(c, rangeOf(30)),
    operation(c),
    c.db.rows(`select category, count(*) filter (where created_at > now() - interval '30 days') as now, count(*) filter (where created_at <= now() - interval '30 days') as before from tickets where created_at > now() - interval '60 days' group by category`),
    c.db.rows('select id, state, note, at from recommendations'),
  ]);
  const list = advise(figures, op, tickets.map((t) => ({ category: t.category, label: SUPPORT_CATEGORIES.find((x) => x.id === t.category)?.label ?? t.category, now: t.now, before: t.before })));
  return list.map((a) => {
    const id = a.id.slice(0, 120);
    const s = states.find((x) => x.id === id);
    return { ...a, id, state: (s?.state ?? 'new') as 'new' | 'accepted' | 'dismissed' | 'done', note: (s?.note ?? '') as string };
  });
}

export async function list(c: Ctx, me: Me) {
  await requirePermission(c.db, me, 'insights.read', { action: 'advice.read', objectType: 'recommendation', objectId: '*' });
  return current(c);
}
/** Notes a decision. It does not carry anything out. */
export async function decide(c: Ctx, me: Me, id: Id, d: { state: 'new' | 'accepted' | 'dismissed' | 'done'; note: string }) {
  const entry = { action: `advice.${d.state}`, objectType: 'recommendation', objectId: id };
  await requirePermission(c.db, me, 'insights.read', entry);
  if (d.state !== 'new' && !(await current(c)).some((a) => a.id === id)) throw notFound('Diese Empfehlung gibt es nicht mehr.');
  await c.db.tx(async (q) => {
    if (d.state === 'new') await q.run('delete from recommendations where id = $1', [id]);
    else await q.run('insert into recommendations (id, state, note, by) values ($1, $2, $3, $4) on conflict (id) do update set state = $2, note = $3, by = $4, at = now()', [id, d.state, d.note, me.id]);
    await audit(q, me, { ...entry, permission: 'insights.read', reason: d.note || undefined });
  });
}
