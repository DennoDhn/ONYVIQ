import type { ModuleId } from './modules';

/** Parts of "Mein ONYVIQ". Which ones exist here depends on the modules that are released. */
export type TileId = 'global' | 'rooms' | 'suggested' | 'private' | 'traffic' | 'events' | 'dates' | 'notices' | 'progress' | 'modbot' | 'market' | 'ads' | 'games' | 'region';
export const TILES: Record<TileId, { label: string; text: string; module?: ModuleId; to: string }> = {
  global: { label: 'Global Chat', text: 'Was gerade gesprochen wird', to: '/global' },
  rooms: { label: 'Meine Räume', text: 'Favoriten und beigetretene Räume', to: '/rooms' },
  private: { label: 'Private Nachrichten', text: 'Neue Nachrichten und Anfragen', to: '/private' },
  notices: { label: 'Mitteilungen', text: 'Antworten, Erwähnungen, Bescheide', to: '/notices' },
  suggested: { label: 'Empfohlene Räume', text: 'Nach deinen Themen und deiner Region', to: '/rooms' },
  dates: { label: 'Meine Termine', text: 'Zugesagt, gemerkt oder mit Erinnerung', to: '/termine' },
  events: { label: 'Veranstaltungen', text: 'Was demnächst stattfindet', to: '/termine' },
  traffic: { label: 'Verkehr', text: 'Meldungen aus deiner Region', module: 'traffic', to: '/verkehr' },
  region: { label: 'Aus deiner Region', text: 'Räume, Termine und Meldungen in deiner Nähe', to: '/rooms' },
  progress: { label: 'Fortschritt', text: 'Level, Rang und Auszeichnungen', to: '/fortschritt' },
  modbot: { label: 'ModBOT', text: 'Hilfe, Schutz und Feedback', module: 'modbot', to: '' },
  market: { label: 'Marktplatz', text: 'Neue Angebote und Gesuche', module: 'market', to: '/markt' },
  ads: { label: 'Anzeigen', text: 'Gekennzeichnete Werbung aus der Region', module: 'ads', to: '/markt' },
  games: { label: 'Spiele', text: 'Offene Partien in privaten Gesprächen', module: 'games', to: '/private' },
};
export const TILE_IDS = Object.keys(TILES) as TileId[];

export interface DashLayout {
  /** Shown, in this order. */
  tiles: TileId[];
  /** Up to six rooms or screens that stand at the top. */
  links: string[];
}
/** Calm to begin with: five parts, the rest is one tap away. Advertising is never there by itself. */
export const DEFAULT_LAYOUT: DashLayout = { tiles: ['global', 'rooms', 'private', 'events', 'suggested', 'traffic'], links: [] };
export const MAX_LINKS = 6;
/** Screens that can be a quick link; rooms are `/rooms/<id>`. */
export const LINKS: Record<string, { label: string; module?: ModuleId }> = {
  '/global': { label: 'Global Chat' },
  '/rooms': { label: 'Räume' },
  '/private': { label: 'Privat' },
  '/termine': { label: 'Termine' },
  '/verkehr': { label: 'Verkehr', module: 'traffic' },
  '/markt': { label: 'Markt', module: 'market' },
  '/signal': { label: 'Signal', module: 'signal' },
  '/fortschritt': { label: 'Fortschritt' },
  '/support': { label: 'Support', module: 'support' },
  '/wishes': { label: 'Wünsche', module: 'wishes' },
  '/notices': { label: 'Mitteilungen' },
};

/** Screens without a place in the bar of a phone. What no visible part leads to is named at the end of the page. */
export const beyond = (l: DashLayout) => ['/termine', '/verkehr', '/markt', '/signal', '/fortschritt'].filter((p) => !l.links.includes(p) && !l.tiles.some((t) => TILES[t].to === p));

export function cleanLayout(raw: unknown, base: DashLayout = DEFAULT_LAYOUT): DashLayout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof DashLayout, unknown>>;
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : null);
  const tiles = list(r.tiles)?.filter((x): x is TileId => Object.hasOwn(TILES, x));
  const links = list(r.links)?.filter((x) => Object.hasOwn(LINKS, x) || /^\/rooms\/r-[a-z0-9-]{1,40}$/.test(x)).slice(0, MAX_LINKS);
  return { tiles: tiles ?? base.tiles, links: links ?? base.links };
}
