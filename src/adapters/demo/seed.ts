import type { AgeBand, Interest, PermissionGrant, PresenceState, PublicProfile, Rank, Room, TitleId } from '../../domain/types';
import { createRng, hashString } from '../../domain/random';

/**
 * Entirely fictional demo world. No real persons, no real data.
 * Generated deterministically from a fixed seed.
 */

export const SEED = 20261217;

export interface Persona {
  id: string;
  nick: string;
  band: AgeBand;
  label: string;
  summary: string;
  grants: PermissionGrant[];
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
    band: 'adult',
    label: 'Mitglied · 18+',
    summary: 'Normales Mitglied. Global Chat, Räume, private Nachrichten.',
    grants: [],
    rank: 'insider',
    title: 'night-owl',
    interests: ['talk', 'friends', 'meet'],
    hue: 38,
    bio: 'Nachtmensch, Plattensammler, immer für ein gutes Gespräch zu haben.',
  },
  {
    id: 'p-selin',
    nick: 'Selin.Nord',
    band: 'adult',
    label: 'Moderatorin · 18+',
    summary: 'Demo-Moderation: Meldungen bearbeiten, Audit einsehen.',
    grants: [G('moderator'), G('senior-moderator')],
    rank: 'regular',
    title: 'top-helper',
    interests: ['talk', 'friends'],
    hue: 162,
    bio: 'Sorgt dafür, dass sich hier alle wohlfühlen.',
  },
  {
    id: 'p-edda',
    nick: 'Edda',
    band: 'adult',
    label: 'Host · 18+',
    summary: 'Betreut „Der Stammtisch“ und plant Community-Abende.',
    grants: [G('host', { kind: 'room', id: 'r-stammtisch' })],
    rank: 'ambassador',
    title: 'lounge-legend',
    interests: ['talk', 'friends', 'meet'],
    hue: 280,
    bio: 'Gastgeberin mit Herz. Dienstags Stammtisch.',
  },
  {
    id: 'p-jonte',
    nick: 'Jonte',
    band: 'youth',
    label: 'Jugendbereich · 14–17',
    summary: 'Moderierter, altersgerechter Bereich. Keine privaten Kontakte.',
    grants: [],
    interests: ['talk', 'friends'],
    hue: 205,
    bio: 'Gaming, Basketball und Musik.',
  },
];

export const ROOMS: Room[] = [
  {
    id: 'global',
    slug: 'global',
    name: 'Global',
    description: 'Der große gemeinsame Chat.',
    category: 'global',
    status: 'active',
    policy: { band: 'adult', slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 40,
    glyph: '◎',
    moderatorIds: ['p-selin'],
    rules: ['Respektvoll bleiben.', 'Keine privaten Kontaktdaten öffentlich teilen.', 'Keine Werbung, kein Spam.'],
    simulatedPresence: 0,
  },
  {
    id: 'r-midnight',
    slug: 'midnight-lounge',
    name: 'Midnight Lounge',
    description: 'Ruhige Gespräche, wenn die Stadt schläft.',
    category: 'lounge',
    status: 'active',
    policy: { band: 'adult', slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 228,
    glyph: '☾',
    hostId: 'b-adult-3',
    moderatorIds: ['p-selin'],
    rules: ['Leise Töne, gute Gespräche.', 'Kennenlernen mit Respekt.'],
    announcement: 'Freitag ab 23 Uhr: „Lieblingsplatten der Nacht“.',
    simulatedPresence: 214,
  },
  {
    id: 'r-stammtisch',
    slug: 'stammtisch',
    name: 'Der Stammtisch',
    description: 'Virtueller Stammtisch für Bremen-Nord und alle Zugezogenen.',
    category: 'lounge',
    status: 'active',
    policy: { band: 'adult', slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 32,
    glyph: '◇',
    hostId: 'p-edda',
    moderatorIds: ['p-selin'],
    rules: ['Jede Meinung darf an den Tisch – freundlich bleiben.'],
    announcement: 'Dienstag 20 Uhr: Stammtisch-Runde mit Edda.',
    simulatedPresence: 96,
  },
  {
    id: 'r-motor',
    slug: 'motor-lounge',
    name: 'Motor Lounge',
    description: 'Oldtimer, Schrauben, Ausfahrten.',
    category: 'lounge',
    status: 'active',
    policy: { band: 'adult', slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 8,
    glyph: '⌁',
    moderatorIds: [],
    rules: ['Fachsimpeln erwünscht.'],
    simulatedPresence: 61,
  },
  {
    id: 'r-afterhours',
    slug: 'after-hours',
    name: 'After Hours',
    description: 'Kennenlernen und lockere Gespräche für Erwachsene.',
    category: 'lounge',
    status: 'active',
    policy: { band: 'adult', slowModeSeconds: 10, maxLength: 400, textOnly: true },
    hue: 338,
    glyph: '✦',
    moderatorIds: ['p-selin'],
    rules: ['Flirten mit Respekt. Ein Nein ist ein Nein.', 'Keine expliziten Inhalte.'],
    simulatedPresence: 143,
  },
  {
    id: 'r-tech',
    slug: 'technik',
    name: 'Technik & Digitales',
    description: 'Fragen zu Handy, PC und Internet.',
    category: 'topic',
    status: 'active',
    policy: { band: 'adult', slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 190,
    glyph: '⌘',
    moderatorIds: [],
    rules: ['Hilfe unter Mitgliedern ersetzt keinen offiziellen Support.'],
    simulatedPresence: 37,
  },
  {
    id: 'r-work',
    slug: 'arbeit',
    name: 'Arbeit & Bewerbung',
    description: 'Erfahrungen austauschen, Tipps geben.',
    category: 'topic',
    status: 'active',
    policy: { band: 'adult', slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 140,
    glyph: '▤',
    moderatorIds: [],
    rules: ['Keine Personalunterlagen oder Dokumente posten.'],
    simulatedPresence: 22,
  },
  {
    id: 'r-music',
    slug: 'musik',
    name: 'Musik',
    description: 'Von Vinyl bis Playlist.',
    category: 'topic',
    status: 'active',
    policy: { band: 'adult', slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 300,
    glyph: '♪',
    moderatorIds: [],
    rules: [],
    simulatedPresence: 48,
  },
  {
    id: 'r-archive',
    slug: 'winter-2025',
    name: 'Winterabend 2025',
    description: 'Archivierter Eventraum.',
    category: 'lounge',
    status: 'closed',
    policy: { band: 'adult', slowModeSeconds: 0, maxLength: 500, textOnly: true },
    hue: 210,
    glyph: '❄',
    moderatorIds: [],
    rules: [],
    simulatedPresence: 0,
  },
  // Youth band: separate, moderated, age-appropriate rooms only.
  {
    id: 'y-global',
    slug: 'global',
    name: 'Global',
    description: 'Der moderierte Chat für 14- bis 17-Jährige.',
    category: 'global',
    status: 'active',
    policy: { band: 'youth', slowModeSeconds: 3, maxLength: 300, textOnly: true },
    hue: 205,
    glyph: '◎',
    moderatorIds: [],
    rules: ['Freundlich bleiben.', 'Keine Kontaktdaten, keine Treffen mit Unbekannten.', 'Etwas komisch? Melden.'],
    simulatedPresence: 0,
  },
  {
    id: 'y-gaming',
    slug: 'gaming',
    name: 'Gaming',
    description: 'Spiele, Tipps und Lieblingslevel.',
    category: 'youth',
    status: 'active',
    policy: { band: 'youth', slowModeSeconds: 3, maxLength: 300, textOnly: true },
    hue: 265,
    glyph: '◆',
    moderatorIds: [],
    rules: ['Fair bleiben, nicht spoilern ohne Warnung.'],
    simulatedPresence: 58,
  },
  {
    id: 'y-school',
    slug: 'schule',
    name: 'Schule & Lernen',
    description: 'Hausaufgabenhilfe und Prüfungsstress teilen.',
    category: 'youth',
    status: 'active',
    policy: { band: 'youth', slowModeSeconds: 3, maxLength: 300, textOnly: true },
    hue: 150,
    glyph: '✎',
    moderatorIds: [],
    rules: ['Erklären statt abschreiben lassen.'],
    simulatedPresence: 33,
  },
];

export const globalRoomId = (band: AgeBand) => (band === 'adult' ? 'global' : 'y-global');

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

const ADULT_BIOS = [
  'Kaffee zuerst, Gespräche danach.',
  'Fahrradfahrer bei jedem Wetter.',
  'Liest gerade drei Bücher gleichzeitig.',
  'Kocht gern für Freunde, hasst Abwasch.',
  'Neu in der Stadt und offen für Tipps.',
  'Spielt Bass in einer Garagenband.',
  'Spaziergänge an der Weser, Fotos vom Himmel.',
  'Schrauber, Bastler, Nachteule.',
  '',
  '',
];
const YOUTH_BIOS = ['Basketball und Musik.', 'Zeichnet gern.', 'Lernt gerade Gitarre.', 'Lieblingsfach: Bio.', '', ''];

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
const ADULT_INTEREST_SETS: Interest[][] = [['talk'], ['talk', 'friends'], ['friends'], ['meet', 'talk'], ['flirt', 'meet'], ['talk', 'flirt'], ['friends', 'meet'], ['photos', 'talk'], ['flirt'], []];
const YOUTH_INTEREST_SETS: Interest[][] = [['talk'], ['talk', 'friends'], ['friends'], []];

/** Named, hand-placed bots so the first impression has recurring faces. */
export const BOT_COUNT = { adult: 64, youth: 24 } as const;

export function botProfile(band: AgeBand, index: number): PublicProfile {
  const rng = createRng(SEED + index * 7919 + (band === 'youth' ? 104729 : 0));
  const useWord = rng.chance(0.28);
  const base = useWord ? rng.pick(WORDS) : FIRST[(index * 7 + (band === 'youth' ? 3 : 0)) % FIRST.length]!;
  let nick = base + rng.pick(SUFFIX);
  if (index >= FIRST.length) nick = `${base}${index % 97}`;
  const id = `b-${band}-${index}`;
  const TEAM_BY_INDEX: Record<number, NonNullable<PublicProfile['teamBadge']>> = { 5: 'moderator', 13: 'support', 22: 'press' };
  const team = band === 'adult' ? TEAM_BY_INDEX[index] : undefined;
  return {
    id,
    nick,
    band,
    ageLabel: band === 'adult' ? undefined : '14–17',
    presence: rng.pick(PRESENCE_POOL),
    interests: band === 'adult' ? rng.pick(ADULT_INTEREST_SETS) : rng.pick(YOUTH_INTEREST_SETS),
    interestsVisible: rng.chance(0.85),
    // No public reputation dynamics in the youth band.
    rank: band === 'adult' ? (RANK_BY_INDEX[index] ?? rng.pick(RANK_POOL)) : undefined,
    title: band === 'adult' ? rng.pick(TITLE_POOL) : undefined,
    teamBadge: team,
    bio: band === 'adult' ? rng.pick(ADULT_BIOS) : rng.pick(YOUTH_BIOS),
    hue: hashString(id) % 360,
    cosmetics: band === 'adult' && rng.chance(0.2) ? { frame: rng.chance(0.5) ? 'satin' : 'hairline', nameAccent: rng.chance(0.3) } : undefined,
    demo: true,
  };
}

export function personaProfile(p: Persona): PublicProfile {
  return {
    id: p.id,
    nick: p.nick,
    band: p.band,
    presence: 'online',
    interests: p.interests,
    interestsVisible: true,
    rank: p.rank,
    title: p.title,
    teamBadge: p.grants.some((g) => g.role === 'moderator') ? 'moderator' : p.grants.some((g) => g.role === 'host') ? 'host' : undefined,
    bio: p.bio,
    hue: p.hue,
    cosmetics: p.band === 'adult' ? { frame: 'satin' } : undefined,
    demo: true,
  };
}

/* --------------------------------------------------------------- corpus */

export const ADULT_LINES = [
  'Guten Abend zusammen ✨',
  'Moin aus Vegesack! Wie war euer Tag?',
  'Hat jemand einen Tipp für ein gutes Buch für den Winter?',
  'Ich hab heute endlich die Fahrradkette gewechselt. Fühlt sich an wie ein neues Rad 🚲',
  'Bei uns regnet es seit Stunden. Perfekter Abend für Tee und Musik.',
  'Kennt jemand ein ruhiges Café mit gutem Kuchen am Wasser?',
  'Ich koche gerade Linsencurry, die ganze Wohnung riecht fantastisch 🍛',
  'Wer schaut heute noch die Sterne? Der Himmel ist erstaunlich klar.',
  'Erste Woche im neuen Job geschafft 🙌',
  'Was hört ihr gerade? Bei mir läuft alter Soul.',
  'Kleine Frage: Wie bekommt man Kerzenwachs aus einer Tischdecke?',
  'Bügeleisen und Backpapier, hat bei mir immer funktioniert.',
  'Hat jemand Lust, morgen Abend im Stammtisch über Lieblingsserien zu reden?',
  'Ich finde es schön, dass es hier so entspannt zugeht.',
  'Gerade vom Spaziergang am Deich zurück. Wind ohne Ende 🌬️',
  'Heute mal das Handy früher weglegen. Gute Nacht euch!',
  'Weiß jemand, ob die Fähre am Wochenende normal fährt?',
  'Laut Aushang ja, aber lieber nochmal auf der offiziellen Seite nachsehen.',
  'Ich lerne gerade Spanisch, jeden Tag zehn Minuten. Klappt erstaunlich gut.',
  'Mein Sauerteig lebt seit drei Monaten. Ich nenne ihn Gustav 🍞',
  'Gustav ist ein sehr guter Name für einen Sauerteig 😄',
  'Wer von euch fährt im Winter noch Fahrrad?',
  'Jeden Tag. Gute Handschuhe sind alles.',
  'Hat jemand Erfahrungen mit Balkonkraftwerken?',
  'Ja, seit einem Jahr. Lohnt sich, wenn der Balkon nach Süden zeigt ☀️',
  'Ich bin neu hier, hallo! 👋',
  'Willkommen! Schau gern auch mal in die Lounges rein.',
  'Danke für den Tipp mit dem Café gestern, war wirklich wunderbar.',
  'Das Licht heute Nachmittag über der Weser war unglaublich.',
  'Kurze Durchsage: Ich habe Kekse gebacken und kann sie leider nicht teilen 🍪',
  'Grausam 😄',
  'Welche Serie lohnt sich gerade wirklich?',
  'Etwas Ruhiges mit guter Kamera. Ich mag langsame Krimis.',
  'Manchmal ist ein guter Chat besser als jeder Feed.',
  'Ich repariere gerade eine alte Stehlampe. Kabel neu, Schalter neu, Seele bleibt.',
  'Hat jemand einen Tipp gegen beschlagene Fenster im Auto?',
  'Lüftung auf warm und Umluft aus. Und ein Mikrofasertuch im Handschuhfach.',
  'Morgen früh geht es zum Markt. Wer braucht Inspiration fürs Abendessen?',
  'Bratkartoffeln. Immer Bratkartoffeln.',
  'Ich glaube, ich bleibe heute länger wach als geplant 🌙',
  'Gibt es hier eigentlich auch Leute, die Brettspiele mögen?',
  'Sehr! Am liebsten kooperative Spiele.',
  'Kleiner Erfolg: Steuererklärung ist raus 🎉',
  'Respekt, die liegt bei mir noch unangetastet.',
  'Hat jemand Erfahrungen mit Zimmerpflanzen, die wenig Licht brauchen?',
  'Efeutute. Unkaputtbar.',
  'Ich freue mich auf das Wochenende. Nichts geplant, und das ist der Plan.',
  'Der beste Plan überhaupt.',
  'Wer war schon mal im Planetarium? Lohnt es sich?',
  'Absolut. Unbedingt eine Abendvorstellung nehmen.',
];

export const ADULT_REPLIES = [
  'Guter Punkt, {nick}.',
  'Da stimme ich dir zu, {nick} 🙂',
  '{nick}, das klingt richtig gut!',
  'Haha, {nick}, genau so 😄',
  'Spannend, erzähl mehr, {nick}.',
  'Danke dir, {nick}!',
  'Oh, das wusste ich nicht, {nick}.',
];

export const RESPONSES_TO_ME = [
  'Willkommen zurück, {me}! 👋',
  'Hey {me}, schön dich zu lesen.',
  'Gute Frage, {me}. Ich glaube, das hängt vom Abend ab 😄',
  '{me}, das sehe ich genauso.',
  'Ha, {me}, du sprichst mir aus der Seele.',
  'Erzähl mal mehr, {me}!',
  'Danke für den Gedanken, {me} 🙏',
];

export const YOUTH_LINES = [
  'Hey Leute 👋',
  'Hat jemand die Mathe-Aufgabe mit den Funktionen verstanden?',
  'Ja, du musst erst die Nullstellen suchen, dann wird es einfacher.',
  'Welches Spiel spielt ihr gerade?',
  'Ein Aufbauspiel, ich baue gerade eine riesige Stadt 🏙️',
  'Morgen Bio-Test 😬',
  'Viel Glück! Du schaffst das 💪',
  'Was hört ihr gerade für Musik?',
  'Basketballtraining war heute richtig gut 🏀',
  'Ich lerne gerade Gitarre, die Finger tun weh 😅',
  'Das wird besser, nach zwei Wochen merkt man es kaum noch.',
  'Hat jemand einen Buchtipp für die Ferien?',
  'Bitte keine Spoiler zum neuen Level 😄',
  'Ich hab heute ein Bild für den Kunstwettbewerb fertig gemalt 🎨',
  'Cool! Viel Erfolg damit.',
  'Wer freut sich auch auf die Ferien?',
  'Ich! Endlich ausschlafen.',
  'Hat jemand Tipps zum Vokabellernen?',
  'Karteikarten und jeden Tag ein bisschen, das hilft wirklich.',
  'Gute Nacht, bis morgen 🌙',
];

export const YOUTH_REPLIES = ['Stimmt, {nick} 🙂', 'Haha {nick} 😄', 'Danke {nick}!', 'Gute Idee, {nick}.'];
export const YOUTH_RESPONSES_TO_ME = ['Hey {me} 👋', 'Willkommen {me}!', 'Gute Frage, {me}.', 'Haha, {me} 😄'];

export const DM_REPLIES = [
  'Das freut mich zu hören 🙂',
  'Haha, ja, absolut.',
  'Erzähl, wie war es?',
  'Ich bin heute auch eher ruhig unterwegs.',
  'Klingt gut! Ich melde mich später nochmal.',
  'Oh schön, danke dir!',
  'Ich muss gleich los, aber lass uns morgen weiterschreiben.',
];

export const SYSTEM_WELCOME: Record<AgeBand, string> = {
  adult: 'Willkommen im Global Chat. Bitte bleib respektvoll und teile keine privaten Kontaktdaten öffentlich.',
  youth: 'Willkommen im moderierten Global Chat für 14- bis 17-Jährige. Teile keine Kontaktdaten und triff dich nicht mit Unbekannten. Etwas komisch? Melde es.',
};

/* ---------------------------------------------------------------- events */

export interface CommunityEvent {
  id: string;
  title: string;
  roomId: string;
  hostNick: string;
  /** Offset in minutes from "now" when the demo starts, so the demo always shows upcoming events. */
  startsInMinutes: number;
  durationMinutes: number;
  band: AgeBand;
  description: string;
}

export const EVENTS: CommunityEvent[] = [
  { id: 'e-1', title: 'Stammtisch-Runde', roomId: 'r-stammtisch', hostNick: 'Edda', startsInMinutes: 95, durationMinutes: 90, band: 'adult', description: 'Offene Runde: Was hat euch diese Woche bewegt?' },
  { id: 'e-2', title: 'Lieblingsplatten der Nacht', roomId: 'r-midnight', hostNick: 'Lumen', startsInMinutes: 60 * 26, durationMinutes: 120, band: 'adult', description: 'Jeder bringt einen Song mit und erzählt die Geschichte dazu.' },
  { id: 'e-3', title: 'Technik-Sprechstunde', roomId: 'r-tech', hostNick: 'Jasper', startsInMinutes: 60 * 50, durationMinutes: 60, band: 'adult', description: 'Fragen rund um Handy und PC – Mitglieder helfen Mitgliedern.' },
  { id: 'e-4', title: 'Gaming-Talk', roomId: 'y-gaming', hostNick: 'Team ONYVIQ', startsInMinutes: 120, durationMinutes: 60, band: 'youth', description: 'Moderierte Runde zu euren Lieblingsspielen.' },
];

const EVENT_EPOCH = Date.now();
/** Event start for the demo: relative to page load, rounded to a quarter hour so times read naturally. */
export function eventStart(e: { startsInMinutes: number }): number {
  const q = 15 * 60_000;
  return Math.round((EVENT_EPOCH + e.startsInMinutes * 60_000) / q) * q;
}
