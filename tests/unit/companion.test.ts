import { describe, expect, it } from 'vitest';
import { ALWAYS_ON, COMMANDS, isCommand, parseCommand, suggestCommands } from '../../src/domain/commands';
import { beyond, cleanLayout, DEFAULT_LAYOUT, LINKS, MAX_LINKS, TILES } from '../../src/domain/dashboard';
import { AWARD_GLYPHS, cleanLook, COSMETICS, LEVEL_POINTS, levelAt, levelFor, levelPoints, MAX_BADGES, MAX_LEVEL, unlocked, type Progress } from '../../src/domain/identity';
import { KNOWLEDGE, mergeKnowledge, searchKnowledge } from '../../src/domain/knowledge';
import { needsLook } from '../../src/domain/market';
import { check, DEFAULT_MODBOT, hintText, keyOf, RULE_IDS, stepFor, type Seen } from '../../src/domain/modRules';
import { ROLE_PERMISSIONS } from '../../src/domain/permissions';
import { TRAFFIC, TRAFFIC_KINDS, samePlace, trafficEnd } from '../../src/domain/traffic';
import { AWARD_MARK } from '../../src/design/icons/awards';
import { GLYPHS } from '../../src/design/icons/glyphs';

describe('commands belong to the person who types them', () => {
  it('knows every command in any spelling, with what follows', () => {
    for (const c of COMMANDS) for (const n of [c.name, ...c.also, c.name.toUpperCase()]) expect(parseCommand(`/${n} Mira`)?.command?.id, n).toBe(c.id);
    expect(parseCommand('/melden  Mira am Hafen')).toMatchObject({ rest: 'Mira am Hafen' });
    expect(new Set(COMMANDS.flatMap((c) => [c.name, ...c.also])).size).toBe(COMMANDS.reduce((n, c) => n + 1 + c.also.length, 0));
  });
  it('refuses to send commands, but not text that only looks similar', () => {
    for (const t of ['/hilfe', '  /melden Mira', '/räume', '/raeume', '/Ruhe\n']) expect(isCommand(t), t).toBe(true);
    for (const t of ['ich nutze /hilfe', '/', '/ hilfe', '1/2 Liter', '/unbekannt', 'https://onyviq.de/hilfe', '//hilfe']) expect(isCommand(t), t).toBe(false);
  });
  it('lists all of them after a slash, those that begin with the letters first', () => {
    expect(suggestCommands('', () => true)).toHaveLength(COMMANDS.length);
    expect(suggestCommands('me', () => true)[0]!.id).toBe('melden');
    expect(suggestCommands('markt', (c) => !c.module)).toHaveLength(0);
    expect(ALWAYS_ON).toEqual(expect.arrayContaining(['hilfe', 'melden', 'blockieren', 'stumm', 'support']));
  });
});

describe('rules of ModBOT', () => {
  const now = 1_800_000_000_000;
  const look = (text: string, before: Seen[] = [], addressed = false) => check(text, { now, before, addressed, settings: DEFAULT_MODBOT }).map((h) => h.rule);
  const seen = (text: string, ago: number): Seen => ({ at: now - ago * 1000, key: keyOf(text), hosts: [] });
  it('leaves ordinary conversation alone', () => {
    for (const t of ['Moin zusammen!', 'So ein Idiot, dieses Wetter', 'Schau mal https://www.kiel.de/hafen', 'Ich bringe dir morgen das Buch', 'Der Film ist der Tod'])
      expect(look(t), t).toEqual([]);
  });
  it('notices insults only when they are aimed at somebody', () => {
    expect(look('Du Idiot')).toEqual(['insult']);
    expect(look('Idiot!', [], true)).toEqual(['insult']);
    expect(look('Ich war so ein Idiot')).toEqual([]);
  });
  it('notices possible threats, hidden links, repetition and floods', () => {
    expect(look('Ich weiß, wo du wohnst')).toEqual(['threat']);
    expect(look('Hier: https://bit.ly/abc')).toEqual(['link']);
    expect(look('Hier: http://192.168.0.1/x')).toEqual(['link']);
    expect(look('Hier: https://onyv1q.de/login')).toEqual(['link']);
    expect(look('Hier: https://onyviq.de/hilfe')).toEqual([]);
    const ad = 'Jetzt günstige Reifen kaufen';
    expect(look(ad, [seen(ad, 60)])).toEqual([]);
    expect(look(ad.toUpperCase() + '!!', [seen(ad, 60), seen(ad, 30)])).toEqual(['repeat']);
    expect(look(ad, [seen(ad, 3600), seen(ad, 3000)])).toEqual([]);
    expect(look('noch was', Array.from({ length: 7 }, (_, i) => seen(`Satz ${i}`, i)))).toEqual(['flood']);
  });
  it('escalates step by step and ends with people, never with a measure', () => {
    expect([1, 2, 3, 4, 9].map((n) => stepFor('flood', n, DEFAULT_MODBOT))).toEqual([1, 2, 3, 4, 4]);
    expect(stepFor('threat', 1, DEFAULT_MODBOT)).toBe(4);
    for (const r of RULE_IDS) for (const s of [1, 2, 3, 4] as const) expect(hintText(r, s), `${r} ${s}`).toMatch(r === 'threat' && s === 1 ? /^$/ : /\.$/);
  });
  it('does nothing with a rule that is off', () => {
    const settings = { ...DEFAULT_MODBOT, rules: { ...DEFAULT_MODBOT.rules, insult: false } };
    expect(check('Du Idiot', { now, before: [], addressed: true, settings })).toEqual([]);
  });
});

describe('level, cosmetics and awards', () => {
  const none: Progress = { days: 0, months: 0, people: 0, reviewed: 0, hosted: 0, attended: 0, ideas: 0 };
  it('grows slowly and stops at the top', () => {
    expect(levelFor(0)).toBe(1);
    for (let l = 2; l <= MAX_LEVEL; l++) expect([levelFor(levelAt(l) - 1), levelFor(levelAt(l))]).toEqual([l - 1, l]);
    expect(levelFor(1e9)).toBe(MAX_LEVEL);
  });
  it('cannot be reached with one kind of activity alone', () => {
    for (const x of LEVEL_POINTS) expect(levelFor(levelPoints({ ...none, [x.key]: 1e6 })), x.key).toBeLessThan(MAX_LEVEL);
  });
  it('gives every slot something without any condition', () => {
    for (const slot of ['frame', 'tint', 'sheet']) expect(COSMETICS.some((c) => c.slot === slot && unlocked(c, { level: 1, rank: 'member' })), slot).toBe(true);
  });
  it('keeps only what is unlocked, owned and released', () => {
    const me = { level: 5, rank: 'member' as const, awards: [{ id: 'a', kind: 'title' as const }, ...['b', 'c', 'd', 'e'].map((id) => ({ id, kind: 'badge' as const }))], off: ['moos'] };
    expect(cleanLook({ frame: 'polar', tint: 'moos', sheet: 'hafen', title: 'b', badges: ['b', 'c', 'x', 'd', 'e', 'b'], showLevel: 'yes', rank: 'legacy', role: 'owner' }, me)).toEqual({ sheet: 'hafen', badges: ['b', 'c', 'd'] });
    expect(cleanLook({ title: 'a', showLevel: true }, me)).toEqual({ title: 'a', showLevel: true });
    expect(cleanLook('nonsense', me)).toEqual({});
    expect(MAX_BADGES).toBe(3);
  });
  it('never gives a right: no role is named after a rank or an award', () => {
    for (const r of ['regular', 'insider', 'ambassador', 'elite', 'legacy']) expect(Object.keys(ROLE_PERMISSIONS)).not.toContain(r);
  });
  it('has a drawing for every award and one name for every mark', () => {
    for (const g of AWARD_GLYPHS) expect(AWARD_MARK[g], g).toBeTruthy();
    expect(new Set(GLYPHS.map((g) => g.name)).size).toBe(GLYPHS.length);
  });
});

describe('knowledge', () => {
  const first = (q: string) => searchKnowledge(q, KNOWLEDGE)[0]?.id;
  it('answers what people ask, also with typing mistakes', () => {
    for (const [q, id] of [['Wie lösche ich mein Konto?', 'loeschen'], ['Konto löschn', 'loeschen'], ['Passkey einrichten', 'passwort'], ['App installieren iphone', 'installieren'], ['push kommt nicht', 'push'], ['Verkehrsmeldungen', 'verkehr'], ['marktplatz', 'markt']]) expect(first(q!), q).toBe(id);
  });
  it('says nothing rather than something wrong', () => {
    for (const q of ['', '???', 'xyzzy plugh', 'und oder aber']) expect(searchKnowledge(q, KNOWLEDGE), q).toEqual([]);
  });
  it('takes changes of the team over, hides and adds', () => {
    const c = { id: 'markt', area: 'live', title: 'Neu', body: 'Neuer Text', words: '', route: '', hidden: false };
    const l = mergeKnowledge([c, { ...c, id: 'push', hidden: true }, { ...c, id: 'eigen', area: 'unbekannt' }]);
    expect(l.find((a) => a.id === 'markt')).toMatchObject({ title: 'Neu', words: KNOWLEDGE.find((a) => a.id === 'markt')!.words });
    expect(l.some((a) => a.id === 'push')).toBe(false);
    expect(l.find((a) => a.id === 'eigen')?.area).toBe('start');
  });
  it('is short, unique and leads only to known screens', () => {
    expect(new Set(KNOWLEDGE.map((a) => a.id)).size).toBe(KNOWLEDGE.length);
    for (const a of KNOWLEDGE) {
      expect(a.body.length, a.id).toBeLessThan(420);
      if (a.route) expect(a.route, a.id).toMatch(/^\/(global|rooms|private|profile|mein|fortschritt|termine|verkehr|markt|support|wishes|notices)/);
    }
  });
});

describe('Mein ONYVIQ, traffic and market', () => {
  it('cleans a layout and never adds advertising by itself', () => {
    expect(DEFAULT_LAYOUT.tiles).not.toContain('ads');
    expect(cleanLayout({ tiles: ['events', 'nope', 'events', 'global'], links: ['/mein', '/termine', '/rooms/r-stammtisch', 'javascript:alert(1)', '/rooms/../x'] })).toEqual({ tiles: ['events', 'global'], links: ['/termine', '/rooms/r-stammtisch'] });
    expect(cleanLayout({ tiles: [] }).tiles).toEqual([]);
    expect(cleanLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(cleanLayout({ links: Object.keys(LINKS) }).links).toHaveLength(MAX_LINKS);
    expect(Object.keys(TILES)).toEqual(expect.arrayContaining(DEFAULT_LAYOUT.tiles));
  });
  it('names on a phone every screen no visible part leads to', () => {
    expect(beyond({ tiles: ['events', 'traffic'], links: ['/markt'] })).toEqual(['/signal', '/fortschritt']);
    expect(beyond({ tiles: [], links: [] })).toHaveLength(5);
  });
  it('joins two reports of one place, never those of another road, exit or line', () => {
    for (const [a, b] of [['A7, Rendsburg Richtung Norden', 'A7 Rendsburg, Richtung Norden'], ['A 7 Rendsburg', 'A7, Rendsburg'], ['Rendsburg Hochbrücke', 'Hochbrücke Rendsburg, B77']]) expect(samePlace(a!, b!), a).toBe(true);
    for (const [a, b] of [['A7, Abfahrt 3', 'A7, Abfahrt 5'], ['A7 Rendsburg', 'B77 Rendsburg'], ['Bus 11 Kiel', 'Bus 12 Kiel'], ['A7 Richtung Norden', 'A7 Richtung Süden']]) expect(samePlace(a!, b!), a).toBe(false);
  });
  it('lets traffic reports end, however often they are confirmed', () => {
    for (const k of TRAFFIC_KINDS) {
      expect(trafficEnd(k, 0, 0)).toBe(TRAFFIC[k].hours * 3_600_000);
      expect(trafficEnd(k, 0, 1e12)).toBe(TRAFFIC[k].max * 3_600_000);
    }
  });
  it('sends entries with numbers to a person first', () => {
    for (const t of ['Ruf an: 0431 1234567', '+49 171 2345678', 'DE12 3456 7890 1234 5678']) expect(needsLook(t), t).toBe(true);
    for (const t of ['Damenrad, 28 Zoll, 80 €', 'Regal 200 x 80 x 30 cm', 'Baujahr 2019, 45000 km']) expect(needsLook(t), t).toBe(false);
  });
});
