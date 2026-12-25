import type { CommunityEvent, Interest, PermissionGrant, PortraitId, PresenceState, PublicProfile, Rank, Room, TitleId } from '../../domain/types';
import { createRng, hashString } from '../../domain/random';

/**
 * Entirely fictional demo world for adults (18+). No real persons, no real data.
 * Generated deterministically from a fixed seed.
 */

export const SEED = 20261217;

export interface Persona {
  id: string;
  nick: string;
  label: string;
  summary: string;
  grants: PermissionGrant[];
  /** Separate role check passed (only relevant for special roles). */
  roleChecked: boolean;
  rank?: Rank;
  title?: TitleId;
  interests: Interest[];
  hue: number;
  bio: string;
}

const G = (role: PermissionGrant['role'], scope: PermissionGrant['scope'] = { kind: 'global' }): PermissionGrant => ({
  role,
  scope,
  grantedBy: 'demo-owner',
  grantedAt: '2026-11-01T10:00:00Z',
});

export const PERSONAS: Persona[] = [
  {
    id: 'p-amaro',
    nick: 'Amaro',
    label: 'Mitglied · Demo-Persona',
    summary: 'Normales Mitglied: Global Chat, Räume, private Nachrichten.',
    grants: [],
    roleChecked: false,
    rank: 'insider',
    title: 'night-owl',
    interests: ['talk', 'friends', 'meet'],
    hue: 38,
    bio: 'Nachtmensch, Plattensammler, immer für ein gutes Gespräch zu haben.',
  },
  {
    id: 'p-selin',
    nick: 'Selin.Nord',
    label: 'Moderatorin · Demo-Persona',
    summary: 'Rolle gesondert geprüft (simuliert). Meldungen bearbeiten, Audit einsehen.',
    grants: [G('moderator'), G('senior-moderator')],
    roleChecked: true,
    rank: 'regular',
    title: 'top-helper',
    interests: ['talk', 'friends'],
    hue: 162,
    bio: 'Sorgt dafür, dass sich hier alle wohlfühlen.',
  },
  {
    id: 'p-edda',
    nick: 'Edda',
    label: 'Host · Demo-Persona',
    summary: 'Rolle gesondert geprüft (simuliert). Betreut „Der Stammtisch“.',
    grants: [G('host', { kind: 'room', id: 'r-stammtisch' })],
    roleChecked: true,
    rank: 'ambassador',
    title: 'lounge-legend',
    interests: ['talk', 'friends', 'meet'],
    hue: 280,
    bio: 'Gastgeberin mit Herz. Dienstags Stammtisch.',
  },
];

/**
 * Fixed portrait assignment for fictional demo identities (synthetic, AI-generated images of
 * fictional adults, see assets/LICENSES.md). Explicit id → image table: never derived from nick,
 * role, rank or list position, never repeated by modulo, stable across scenarios.
 * The 13 bot ids are recurring writers of the default scenario. Everyone else keeps a monogram,
 * as do self-registered demo identities.
 */
export const DEMO_PORTRAITS: Readonly<Record<string, PortraitId>> = {
  'p-amaro': 'p01',
  'p-selin': 'p02',
  'p-edda': 'p03',
  'b-2': 'p04',
  'b-14': 'p05',
  'b-1': 'p06',
  'b-12': 'p07',
  'b-8': 'p08',
  'b-6': 'p09',
  'b-7': 'p10',
  'b-0': 'p11',
  'b-5': 'p12',
  'b-4': 'p13',
  'b-3': 'p14',
  'b-11': 'p15',
  'b-9': 'p16',
};

export const ROOMS: Room[] = [
  {
    id: 'global',
    slug: 'global',
    name: 'Global',
    description: 'Der große gemeinsame Chat.',
    category: 'global',
    status: 'active',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 40,
    glyph: '◎',
    moderatorIds: ['p-selin'],
    rules: ['Respektvoll bleiben.', 'Keine privaten Kontaktdaten öffentlich teilen.', 'Keine Werbung, kein Spam.', 'Keine Bilder oder Videos im Global Chat.'],
  },
  {
    id: 'r-midnight',
    topicId: 't-treffpunkt',
    slug: 'midnight-lounge',
    name: 'Midnight Lounge',
    description: 'Ruhige Gespräche, wenn die Stadt schläft.',
    category: 'lounge',
    status: 'active',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 228,
    glyph: '☾',
    hostId: 'b-3',
    moderatorIds: ['p-selin'],
    rules: ['Leise Töne, gute Gespräche.', 'Kennenlernen mit Respekt.'],
    announcement: 'Freitag ab 23 Uhr: „Lieblingsplatten der Nacht“.',
  },
  {
    id: 'r-stammtisch',
    topicId: 't-bremen',
    slug: 'stammtisch',
    name: 'Der Stammtisch',
    description: 'Virtueller Stammtisch für Bremen-Nord, Schwanewede und alle Zugezogenen.',
    category: 'lounge',
    status: 'active',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 32,
    glyph: '◇',
    hostId: 'p-edda',
    moderatorIds: ['p-selin'],
    rules: ['Jede Meinung darf an den Tisch – freundlich bleiben.'],
    announcement: 'Dienstag 20 Uhr: Stammtisch-Runde mit Edda.',
  },
  {
    id: 'r-motor',
    topicId: 't-autos',
    slug: 'motor-lounge',
    name: 'Motor Lounge',
    description: 'Oldtimer, Schrauben, Ausfahrten.',
    category: 'lounge',
    status: 'active',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 8,
    glyph: '⌁',
    moderatorIds: [],
    rules: ['Fachsimpeln erwünscht.'],
  },
  {
    id: 'r-afterhours',
    topicId: 't-treffpunkt',
    slug: 'after-hours',
    name: 'After Hours',
    description: 'Kennenlernen und lockere Gespräche für Erwachsene.',
    category: 'lounge',
    status: 'active',
    policy: { slowModeSeconds: 10, maxLength: 400, textOnly: true },
    hue: 338,
    glyph: '✦',
    moderatorIds: ['p-selin'],
    rules: ['Flirten mit Respekt. Ein Nein ist ein Nein.', 'Keine expliziten Inhalte.'],
  },
  {
    id: 'r-tech',
    topicId: 't-smartphones',
    slug: 'technik',
    name: 'Technik & Digitales',
    description: 'Fragen zu Handy, PC und Internet.',
    category: 'topic',
    status: 'active',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 190,
    glyph: '⌘',
    moderatorIds: [],
    rules: ['Hilfe unter Mitgliedern ersetzt keinen offiziellen Support.'],
  },
  {
    id: 'r-work',
    topicId: 't-arbeit',
    slug: 'arbeit',
    name: 'Arbeit & Bewerbung',
    description: 'Erfahrungen austauschen, Tipps geben.',
    category: 'topic',
    status: 'active',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 140,
    glyph: '▤',
    moderatorIds: [],
    rules: ['Keine Personalunterlagen oder Dokumente posten.'],
  },
  {
    id: 'r-music',
    topicId: 't-musik',
    slug: 'musik',
    name: 'Musik',
    description: 'Von Vinyl bis Playlist.',
    category: 'topic',
    status: 'active',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 300,
    glyph: '♪',
    moderatorIds: [],
    rules: [],
  },
  {
    id: 'r-archive',
    topicId: 't-treffpunkt',
    slug: 'winter-2025',
    name: 'Winterabend 2025',
    description: 'Archivierter Eventraum.',
    category: 'lounge',
    status: 'closed',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 210,
    glyph: '❄',
    moderatorIds: [],
    rules: [],
  },
  {
    id: 'r-debatte',
    topicId: 't-diskussionen',
    slug: 'debatte',
    name: 'Sachliche Debatte',
    description: 'Strittige Themen, dieselben Regeln für alle Positionen.',
    category: 'topic',
    status: 'active',
    policy: { slowModeSeconds: 15, maxLength: 500, textOnly: true },
    hue: 215,
    glyph: '§',
    moderatorIds: ['p-selin'],
    rules: ['Zur Sache sprechen, nicht zur Person.', 'Behauptungen belegen oder als Meinung kennzeichnen.', 'Moderiert wird das Verhalten, nicht die Meinung.'],
    kind: 'moderated',
    consent: true,
    joined: false,
  },
  {
    id: 'r-austausch',
    topicId: 't-psyche',
    slug: 'austausch',
    name: 'Unter uns gesagt',
    description: 'Geschützter Austausch über schwere Zeiten.',
    category: 'topic',
    status: 'active',
    policy: { slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 150,
    glyph: '✚',
    moderatorIds: ['p-selin'],
    rules: ['Inhalte bleiben im Raum.', 'Kein Ersatz für ärztliche oder therapeutische Hilfe.'],
    kind: 'protected',
    joined: false,
    gate: { read: false, missing: [] },
  },
];

/** Simulated presence, always labelled as such. */
export const ROOM_PRESENCE: Record<string, number> = { 'r-midnight': 214, 'r-stammtisch': 96, 'r-motor': 61, 'r-afterhours': 143, 'r-tech': 37, 'r-work': 22, 'r-music': 48, 'r-debatte': 34, 'r-archive': 0 };

export { GLOBAL_ROOM_ID } from '../../state/core';

/* ------------------------------------------------------------------ bots */

const FIRST = [
  'Lumen', 'Fenja', 'Tjark', 'Mira', 'Onno', 'Smilla', 'Hauke', 'Ilka', 'Jasper', 'Lasse', 'Marit', 'Nele', 'Piet', 'Rieke',
  'Sönke', 'Tamo', 'Wiebke', 'Yara', 'Lio', 'Elif', 'Deniz', 'Mats', 'Kian', 'Juna', 'Kaja', 'Bent', 'Aylin', 'Ole', 'Svea',
  'Malte', 'Noor', 'Ronja', 'Femke', 'Taavi', 'Ida', 'Levke', 'Arne', 'Merle', 'Joris', 'Thilo', 'Inka', 'Esra', 'Bastian',
  'Kalle', 'Linnea', 'Matteo', 'Zoë', 'Henrik', 'Talia', 'Okan',
];
const WORDS = [
  'Nordlicht', 'Weserwind', 'Hafenblick', 'Sternwarte', 'Kiesel', 'Möwe', 'Deichgraf', 'Anker', 'Silberfuchs', 'Bernstein',
  'Leuchtturm', 'Nebelhorn', 'Ebbe', 'Flut', 'Kompass', 'Sextant', 'Lotsin', 'Treibholz', 'Dünenwolf', 'Brise',
];
const SUFFIX = ['', '', '', '_hb', '.nord', '88', '_', '.lux', '_vg', '.sky', '07', '.k'];

const BIOS = [
  'Kaffee zuerst, Gespräche danach.',
  'Fahrradfahrer bei jedem Wetter.',
  'Liest gerade drei Bücher gleichzeitig.',
  'Kocht gern für Freunde, hasst Abwasch.',
  'Neu in der Stadt und offen für Tipps.',
  'Spielt Bass in einer Garagenband.',
  'Spaziergänge an der Weser, Fotos vom Himmel.',
  'Schrauber, Bastler, Nachteule.',
  'Sonntags auf dem Markt, montags im Büro.',
  'Segelt, wenn der Wind es zulässt.',
  '',
  '',
];

// Weighted so high ranks stay rare and the chat stays calm: ~40 % Member … ~3 % Legacy.
const RANK_POOL: Rank[] = [
  ...Array<Rank>(13).fill('member'),
  ...Array<Rank>(8).fill('regular'),
  ...Array<Rank>(5).fill('insider'),
  ...Array<Rank>(4).fill('ambassador'),
  ...Array<Rank>(2).fill('elite'),
  'legacy',
];
/** A few fixed identities so every rank is visible in the demo. */
const RANK_BY_INDEX: Record<number, Rank> = { 2: 'legacy', 7: 'elite', 11: 'ambassador' };
const TITLE_POOL: (TitleId | undefined)[] = [undefined, undefined, undefined, 'early-member', 'pioneer', 'veteran', 'night-owl', 'top-helper', 'lounge-legend', 'community-hero'];
const PRESENCE_POOL: PresenceState[] = ['online', 'online', 'online', 'open', 'open', 'away', 'dnd'];
const INTEREST_SETS: Interest[][] = [['talk'], ['talk', 'friends'], ['friends'], ['meet', 'talk'], ['flirt', 'meet'], ['talk', 'flirt'], ['friends', 'meet'], ['photos', 'talk'], ['flirt'], []];

export const BOT_COUNT = 64;
export const botId = (index: number) => `b-${index}`;

export function botProfile(index: number): PublicProfile {
  // Seeds and nick formula are unchanged since v0.1, so recurring faces keep their names.
  const rng = createRng(SEED + index * 7919);
  const useWord = rng.chance(0.28);
  const base = useWord ? rng.pick(WORDS) : FIRST[(index * 7) % FIRST.length]!;
  let nick = base + rng.pick(SUFFIX);
  if (index >= FIRST.length) nick = `${base}${index % 97}`;
  const id = botId(index);
  const TEAM_BY_INDEX: Record<number, NonNullable<PublicProfile['teamBadge']>> = { 5: 'moderator', 13: 'support', 22: 'press' };
  return {
    id,
    nick,
    presence: rng.pick(PRESENCE_POOL),
    interests: rng.pick(INTEREST_SETS),
    interestsVisible: rng.chance(0.85),
    rank: RANK_BY_INDEX[index] ?? rng.pick(RANK_POOL),
    title: rng.pick(TITLE_POOL),
    teamBadge: TEAM_BY_INDEX[index],
    bio: rng.pick(BIOS),
    hue: hashString(`b-adult-${index}`) % 360,
    cosmetics: rng.chance(0.2) ? { frame: rng.chance(0.5) ? 'satin' : 'hairline', nameAccent: rng.chance(0.3) } : undefined,
    portrait: DEMO_PORTRAITS[id],
    demo: true,
  };
}

export function personaProfile(p: Persona): PublicProfile {
  return {
    id: p.id,
    nick: p.nick,
    presence: 'online',
    interests: p.interests,
    interestsVisible: true,
    rank: p.rank,
    title: p.title,
    teamBadge: p.grants.some((g) => g.role === 'moderator') ? 'moderator' : p.grants.some((g) => g.role === 'host') ? 'host' : undefined,
    bio: p.bio,
    hue: p.hue,
    cosmetics: { frame: 'satin' },
    portrait: DEMO_PORTRAITS[p.id],
    demo: true,
  };
}

/* --------------------------------------------------------------- corpus */

/**
 * Small conversations instead of isolated lines: a thread opens with a first message and later
 * lines answer it (`r: true` marks a visible reply). The engine plays threads from a shuffle bag,
 * so nothing repeats before the whole pool has been used, and answers never appear without
 * their question.
 */
export interface ThreadLine {
  t: string;
  /** Rendered as a reply to the thread's opening message. */
  r?: boolean;
}
export type Thread = ThreadLine[];

const q = (t: string): ThreadLine => ({ t });
const a = (t: string): ThreadLine => ({ t, r: true });

export const THREADS: Thread[] = [
  [q('Moin aus Vegesack! Wie war euer Tag?'), a('Lang, aber gut. Jetzt Tee und Sofa.'), q('Hier auch Feierabend, endlich 🙌')],
  [q('Hat jemand einen Tipp für ein gutes Buch für den Winter?'), a('Einen dicken Familienroman. Im Winter liest sich so etwas am besten.'), a('Krimis von der Küste. Lesen sich weg wie nichts.')],
  [q('Ich hab heute endlich die Fahrradkette gewechselt. Fühlt sich an wie ein neues Rad 🚲'), a('Das beste Gefühl. Gleich noch Öl auf die Schaltung?')],
  [q('Bei uns regnet es seit Stunden. Perfekter Abend für Tee und Musik.')],
  [q('Kennt jemand ein ruhiges Café mit gutem Kuchen am Wasser?'), a('Am Hafen gibt es eins mit Blick auf die Schiffe. Sonntags früh hingehen.'), a('Danke! Probiere ich am Wochenende aus ☕')],
  [q('Ich koche gerade Linsencurry, die ganze Wohnung riecht fantastisch 🍛'), a('Rezept bitte! Mit Kokosmilch?'), a('Ja, und am Ende ein Spritzer Limette.')],
  [q('Wer schaut heute noch die Sterne? Der Himmel ist erstaunlich klar.'), a('Gerade auf dem Balkon. Der Orion ist super zu sehen ✨')],
  [q('Erste Woche im neuen Job geschafft 🙌'), a('Glückwunsch! Wie ist das Team?'), a('Sehr nett. Und die Kaffeemaschine ist besser als erwartet.')],
  [q('Was hört ihr gerade? Bei mir läuft alter Soul.'), a('Jazz aus den 60ern. Passt zum Regen.'), a('Ein Synthpop-Album von früher, ganz nostalgisch.')],
  [q('Kleine Frage: Wie bekommt man Kerzenwachs aus einer Tischdecke?'), a('Bügeleisen und Backpapier, hat bei mir immer funktioniert.')],
  [q('Hat jemand Lust, morgen Abend im Stammtisch über Lieblingsserien zu reden?'), a('Bin dabei, aber ohne Spoiler bitte 😄')],
  [q('Ich finde es schön, dass es hier so entspannt zugeht.')],
  [q('Gerade vom Spaziergang am Deich zurück. Wind ohne Ende 🌬️'), a('Klingt nach roten Wangen und gutem Schlaf.')],
  [q('Weiß jemand, ob die Fähre am Wochenende normal fährt?'), a('Laut Aushang ja, aber lieber nochmal auf der offiziellen Seite nachsehen.')],
  [q('Ich lerne gerade Spanisch, jeden Tag zehn Minuten. Klappt erstaunlich gut.'), a('¡Muy bien! Welche App nutzt du?'), a('Keine App, ein altes Lehrbuch und Podcasts.')],
  [q('Mein Sauerteig lebt seit drei Monaten. Ich nenne ihn Gustav 🍞'), a('Gustav ist ein sehr guter Name für einen Sauerteig 😄')],
  [q('Wer von euch fährt im Winter noch Fahrrad?'), a('Jeden Tag. Gute Handschuhe sind alles.'), a('Nur bis es glatt wird, dann Bus.')],
  [q('Hat jemand Erfahrungen mit Balkonkraftwerken?'), a('Ja, seit einem Jahr. Lohnt sich, wenn der Balkon nach Süden zeigt ☀️')],
  [q('Ich bin neu hier, hallo! 👋'), a('Willkommen! Schau gern auch mal in die Räume rein.'), a('Moin und willkommen 🙂')],
  [q('Das Licht heute Nachmittag über der Weser war unglaublich.')],
  [q('Kurze Durchsage: Ich habe Kekse gebacken und kann sie leider nicht teilen 🍪'), a('Grausam 😄')],
  [q('Welche Serie lohnt sich gerade wirklich?'), a('Etwas Ruhiges mit guter Kamera. Ich mag langsame Krimis.')],
  [q('Manchmal ist ein guter Chat besser als jeder Feed.')],
  [q('Ich repariere gerade eine alte Stehlampe. Kabel neu, Schalter neu, Seele bleibt.'), a('Das ist die richtige Einstellung 💡')],
  [q('Hat jemand einen Tipp gegen beschlagene Fenster im Auto?'), a('Lüftung auf warm und Umluft aus. Und ein Mikrofasertuch im Handschuhfach.')],
  [q('Morgen früh geht es zum Markt. Wer braucht Inspiration fürs Abendessen?'), a('Bratkartoffeln. Immer Bratkartoffeln.'), a('Kürbissuppe, solange es noch Kürbisse gibt.')],
  [q('Ich glaube, ich bleibe heute länger wach als geplant 🌙')],
  [q('Gibt es hier eigentlich auch Leute, die Brettspiele mögen?'), a('Sehr! Am liebsten kooperative Spiele.'), a('Wir könnten mal einen Spieleabend im Stammtisch machen.')],
  [q('Kleiner Erfolg: Steuererklärung ist raus 🎉'), a('Respekt, die liegt bei mir noch unangetastet.')],
  [q('Hat jemand Erfahrungen mit Zimmerpflanzen, die wenig Licht brauchen?'), a('Efeutute. Unkaputtbar.'), a('Bogenhanf geht auch, der verzeiht fast alles.')],
  [q('Ich freue mich auf das Wochenende. Nichts geplant, und das ist der Plan.'), a('Der beste Plan überhaupt.')],
  [q('Wer war schon mal im Planetarium? Lohnt es sich?'), a('Absolut. Unbedingt eine Abendvorstellung nehmen.')],
  [q('Guten Abend zusammen ✨')],
  [q('Kennt ihr eine gute Werkstatt für alte Vespas hier in der Nähe?'), a('Frag mal in der Motor Lounge, da sitzen die Profis.')],
  [q('Heute zum ersten Mal Brot ohne Rezept gebacken. Es ist … essbar.'), a('Essbar ist der Anfang von großartig 😄')],
  [q('Heute Abend gibt es Grünkohl. Ja, ich weiß, früh im Jahr.'), a('Für Grünkohl ist es nie zu früh.')],
  [q('Hat jemand eine Idee, wo man abends noch gut spazieren kann, ohne ganz im Dunkeln zu stehen?'), a('Die Promenade am Wasser ist gut beleuchtet.')],
  [q('Mein Kater hat heute beschlossen, dass die Tastatur sein Bett ist. Grüße von ihm: jjjjjjjjjj'), a('Bitte grüß zurück 🐈')],
  [q('Wer von euch macht eigentlich noch Fotos mit einer richtigen Kamera?'), a('Ich, eine alte Spiegelreflex. Langsamer, aber schöner.')],
  [q('Gerade die erste Tasse Glühwein des Jahres. Zu früh? Egal.')],
  [q('Hat jemand Lust auf eine Laufrunde am Samstagmorgen? Ganz gemütliches Tempo.'), a('Wenn es nicht regnet, gern.'), a('Wie früh ist „Morgen“? 😅')],
  [q('Ich habe heute einen alten Schulfreund zufällig im Supermarkt getroffen. Zwanzig Jahre!'), a('Solche Begegnungen sind das Beste.')],
  [q('Weiß jemand, wann der Flohmarkt wieder stattfindet?'), a('Ich glaube, am ersten Sonntag im Monat. Lieber nochmal nachlesen.')],
  [q('Kurze Frage an die Profis: Lieber Induktion oder Gas?'), a('Induktion. Schnell und leicht zu putzen.'), a('Gas, wegen des Gefühls. Aber ich bin altmodisch.')],
  [q('Ich mag es, wie leise es hier um diese Uhrzeit ist.')],
  [q('Wer hat Tipps für einen Ausflug mit dem Rad, so 30 Kilometer?'), a('Am Deich entlang Richtung Norden. Flach und schön.')],
  [q('Heute gelernt: Möwen klauen auch Pommes direkt aus der Hand.'), a('Lehrgeld. Jeder zahlt es einmal 😄')],
  [q('Ich räume gerade den Keller auf und finde Dinge, von denen ich nichts wusste.'), a('Das Beste daran ist das Gefühl danach.')],
  [q('Hat jemand Erfahrung mit Nachtzügen? Ich überlege, im Frühjahr so nach Süden zu fahren.'), a('Einmal gemacht, nie bereut. Ohrstöpsel einpacken.'), a('Abteil früh buchen, die guten sind schnell weg.')],
  [q('Ich habe heute zum ersten Mal Knödel selbst gemacht. Sie haben überlebt.'), a('Überlebt ist bei Knödeln ein echtes Qualitätsmerkmal 😄')],
  [q('Was macht ihr gegen das Wintertief? Bei mir hilft gerade nur Licht und Bewegung.'), a('Mittags raus, auch wenn es nur zehn Minuten sind.'), a('Tageslichtlampe am Schreibtisch. Hätte ich früher kaufen sollen.')],
  [q('Gerade ein Hörbuch beendet und jetzt dieses leere Gefühl danach.'), a('Kenne ich. Direkt was Leichtes hinterher, sonst bleibt man hängen.')],
  [q('Kleine Umfrage: Tee mit Kandis oder ohne?'), a('Mit Kandis und Sahne, alles andere ist Wasser mit Geschmack.'), a('Ohne. Ich weiß, ich mache mir hier keine Freunde.')],
  [q('Meine Nachbarin hat mir heute Suppe vorbeigebracht, einfach so. Solche Menschen braucht die Welt.')],
  [q('Kann jemand eine einfache Schreibmaschine empfehlen? Ich will wieder Briefe tippen.'), a('Auf Flohmärkten findet man oft gut erhaltene. Farbband gibt es noch online.')],
  [q('Heute hat mir im Bus jemand mit genau meiner Jacke gegenübergesessen. Wir haben beide gelacht.')],
  [q('Wie organisiert ihr eure Fotos? Ich habe 14.000 Bilder auf dem Handy 🙈'), a('Einmal im Monat aussortieren und in Ordner nach Jahr.'), a('Gar nicht. Ich lebe im Chaos und finde trotzdem alles.')],
  [q('Wer spielt hier eigentlich ein Instrument?'), a('Gitarre, seit zwei Jahren, sehr langsam, aber mit Freude.'), a('Klavier früher, jetzt wieder angefangen.')],
  [q('Heute im Wald gewesen, die Luft riecht schon nach Schnee.'), a('Schnee wäre schön. Hier gibt es nur Nieselregen.')],
  [q('Ich glaube, mein Lieblingsgeräusch ist Regen auf einem Dachfenster.')],
  [q('Hat jemand einen Tipp, wie man morgens besser aus dem Bett kommt?'), a('Wecker ans andere Ende des Zimmers legen. Brutal, aber wirksam.'), a('Abends früher Handy weg. Klingt langweilig, hilft aber.')],
  [q('Heute einen Igel im Garten gesehen. Ist das nicht zu spät im Jahr?'), a('Manche sind noch unterwegs. Wenn er sehr klein ist, lieber eine Wildtierhilfe fragen.')],
  [q('Ich habe beschlossen, dieses Jahr jeden Monat ein neues Rezept zu kochen. Dezember: Rouladen.'), a('Ambitioniert! Mit Rotkohl?'), a('Natürlich. Selbst gemacht, mit Apfel.')],
  [q('Sagt mal, wie heißt noch mal dieses Spiel mit den kleinen Holzklötzen, die man stapelt?'), a('Meinst du das mit dem Turm, der irgendwann umfällt?'), a('Genau das! Mir fällt der Name trotzdem nicht ein 😅')],
  [q('Kurzer Zwischenstand: Kaffee Nummer drei. Ich bereue nichts.')],
  [q('Ich will dieses Jahr mehr wandern. Hat jemand Lieblingsstrecken in der Gegend?'), a('Die Runde durch die Heide im Herbst ist wunderschön.'), a('Am Fluss entlang, da kann man jederzeit abbrechen.')],
  [q('Wer von euch schreibt noch Postkarten aus dem Urlaub?'), a('Immer! An mich selbst auch, als Erinnerung.')],
  [q('Ich habe heute eine Stunde lang den Schiffen zugeschaut. Bestes Programm.')],
  [q('Wie bekommt ihr eure Pflanzen über den Winter? Meine Zitrone sieht traurig aus.'), a('Hell und kühl stellen, wenig gießen. Die erholt sich im Frühjahr.')],
  [q('Mein Fahrradlicht ist schon wieder kaputt. Gibt es irgendwo welche, die länger halten?'), a('Nabendynamo. Einmal einbauen, nie wieder Ärger.')],
  [q('Der erste Frost auf dem Autodach heute früh. Es geht los.'), a('Eiskratzer gesucht, Eiskratzer nicht gefunden. Klassiker.')],
  [q('Wer hat Lust, ein Buch gemeinsam zu lesen und hier drüber zu reden?'), a('Klingt gut! Am besten etwas, das nicht zu dick ist.'), a('Ich bin dabei. Vielleicht ein Klassiker, den keiner in der Schule gelesen hat 😄')],
  [q('Manche Abende brauchen einfach nur eine Decke und eine Kerze.')],
  [q('Kennt jemand gute Podcasts über Geschichte, die nicht zu trocken sind?'), a('Es gibt einen über Alltagsgeschichte, kurze Folgen, sehr unterhaltsam.'), a('Ich höre gerade einen über alte Seefahrt. Passt zur Gegend.')],
  [q('Ich habe heute aus Versehen Salz statt Zucker in den Kaffee getan. Mehr muss ich nicht sagen.'), a('Das passiert jedem genau einmal 😄')],
  [q('Gibt es hier jemanden, der strickt? Ich will es endlich lernen.'), a('Ja! Fang mit einem Schal an, da verzeiht man sich Fehler leichter.')],
  [q('Heute Mittag kurz Sonne gehabt und sofort zehn Minuten draußen gesessen. Gönnung.')],
  [q('Wer hat einen Tipp für warme Füße im Homeoffice?'), a('Wollsocken und ein kleiner Teppich unter dem Schreibtisch.'), a('Hausschuhe mit Lammfell. Lebensverändernd.')],
  [q('Ich übe gerade Kalligrafie. Meine Einkaufsliste sieht jetzt sehr feierlich aus.'), a('Eine feierliche Einkaufsliste ist genau das, was die Welt braucht ✒️')],
  [q('Weiß jemand, ob man Weihnachtsbäume hier irgendwo selbst schlagen kann?'), a('Es gibt ein paar Höfe in der Umgebung, die das anbieten. Am besten vorher anrufen.')],
  [q('Gerade gemerkt, dass ich seit Wochen dasselbe Lied im Kopf habe. Hilfe.'), a('Ein anderes Lied hören. Klappt nur leider nie.')],
  [q('Eine schöne Sache an diesem Chat: Niemand muss hier etwas beweisen.')],
  [q('Wer bastelt hier eigentlich gern? Ich suche eine Idee für ein kleines Geschenk.'), a('Selbst gemachte Kerzen in alten Tassen. Sieht toll aus.'), a('Ein kleines Fotobuch mit gemeinsamen Momenten.')],
];

/** Replies a bot may send to the user's own message. {me} is replaced by the user's mention. */
export const RESPONSES_TO_ME = [
  'Willkommen zurück, {me}! 👋',
  'Hey {me}, schön dich zu lesen.',
  'Gute Frage, {me}. Ich glaube, das hängt vom Abend ab 😄',
  '{me}, das sehe ich genauso.',
  'Ha, {me}, du sprichst mir aus der Seele.',
  'Erzähl mal mehr, {me}!',
  'Danke für den Gedanken, {me} 🙏',
  '{me}, da bin ich ganz bei dir.',
  'Spannend, {me}. Wie kommst du darauf?',
];

/** Short conversations for private chats: alternating peer / me, played in order (no random repeats). */
export const DM_SCRIPTS: string[][] = [
  ['Hey, wie geht’s dir?', 'Ganz gut, danke! Und dir?', 'Bin gerade vom Spaziergang zurück.', 'Schön! Wo warst du unterwegs?', 'Unten am Fluss, war richtig windig.', 'Klingt herrlich. Hier regnet es seit Mittag.', 'Dann ist heute ein Sofa-Abend?', 'Genau. Mit Tee und einer Serie.', 'Welche Serie?', 'Ein ruhiger Krimi aus Skandinavien.', 'Den Tipp merke ich mir 🙂', 'Gern! Gute Nacht schon mal.', 'Dir auch, bis morgen.', 'Bis morgen 🌙'],
  ['Hast du die Empfehlung aus der Midnight Lounge schon gehört?', 'Ja, die Platte ist wirklich großartig.', 'Ich höre sie gerade zum dritten Mal.', 'Die zweite Seite ist noch besser.', 'Stimmt, das letzte Stück vor allem.', 'Gehst du Freitag zur Runde?', 'Ich versuche es, wenn ich nicht zu müde bin.', 'Wäre schön, dich da zu lesen.', 'Dann bringe ich einen Song mit.', 'Abgemacht 🎶', 'Danke nochmal für den Tipp gestern 🙏', 'Gerne doch!', 'Ich lese gerade ein spannendes Buch über Leuchttürme.', 'Klingt nach dir 😄'],
  ['Wollen wir am Dienstag beim Stammtisch vorbeischauen?', 'Gern, ich bin dabei.', 'Edda hat ein neues Thema angekündigt.', 'Weißt du schon, welches?', 'Irgendwas mit Lieblingsorten in der Stadt.', 'Da habe ich einige 😄', 'Ich auch. Der alte Hafen steht ganz oben.', 'Bei mir die Bank am Deich.', 'Gute Wahl. Bis Dienstag dann!', 'Bis Dienstag 👋'],
];

export const DM_REPLIES = [
  'Das freut mich zu hören 🙂',
  'Haha, ja, absolut.',
  'Erzähl, wie war es?',
  'Ich bin heute auch eher ruhig unterwegs.',
  'Klingt gut! Ich melde mich später nochmal.',
  'Oh schön, danke dir!',
  'Ich muss gleich los, aber lass uns morgen weiterschreiben.',
  'Da hast du recht.',
  'Spannend, das wusste ich nicht.',
];

/* ---------------------------------------------------------------- events */

interface DemoEvent extends Omit<CommunityEvent, 'startsAt'> {
  /** Offset in minutes from "now" when the demo starts, so the demo always shows upcoming events. */
  startsInMinutes: number;
}

export const EVENTS: DemoEvent[] = [
  { id: 'e-1', title: 'Stammtisch-Runde', roomId: 'r-stammtisch', hostNick: 'Edda', startsInMinutes: 95, description: 'Offene Runde: Was hat euch diese Woche bewegt?' },
  { id: 'e-2', title: 'Lieblingsplatten der Nacht', roomId: 'r-midnight', hostNick: 'Anker', startsInMinutes: 60 * 26, description: 'Jeder bringt einen Song mit und erzählt die Geschichte dazu.' },
  { id: 'e-3', title: 'Technik-Sprechstunde', roomId: 'r-tech', hostNick: 'Hauke', startsInMinutes: 60 * 50, description: 'Fragen rund um Handy und PC – Mitglieder helfen Mitgliedern.' },
];

const EVENT_EPOCH = Date.now();
/** Event start for the demo: relative to page load, rounded to a quarter hour so times read naturally. */
export function eventStart(e: { startsInMinutes: number }): number {
  const q15 = 15 * 60_000;
  return Math.round((EVENT_EPOCH + e.startsInMinutes * 60_000) / q15) * q15;
}

export const demoEvents = (): CommunityEvent[] => EVENTS.map(({ startsInMinutes, ...e }) => ({ ...e, startsAt: eventStart({ startsInMinutes }) }));
