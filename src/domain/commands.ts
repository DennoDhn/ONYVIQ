import type { ModuleId } from './modules';

/**
 * What can be typed after a slash. Commands belong to the person who types them: they open something
 * on their own screen and are never sent as a message (`isCommand`, checked in the app and on the server).
 */
export type CommandId = 'mod' | 'hilfe' | 'melden' | 'blockieren' | 'stumm' | 'ruhe' | 'regeln' | 'support' | 'raeume' | 'idee' | 'bug' | 'app' | 'mein' | 'fortschritt' | 'verkehr' | 'termine' | 'markt';
export interface Command {
  id: CommandId;
  name: string;
  /** Other spellings that are understood. */
  also: string[];
  /** What follows the name. */
  arg?: 'person' | 'question';
  text: string;
  area: 'help' | 'protection' | 'feedback' | 'go';
  module?: ModuleId;
}

export const COMMANDS: Command[] = [
  { id: 'hilfe', name: 'hilfe', also: ['help', 'frage', '?'], arg: 'question', text: 'Frage stellen oder Hilfe durchsuchen', area: 'help' },
  { id: 'melden', name: 'melden', also: ['report'], arg: 'person', text: 'Nachricht oder Person vertraulich melden', area: 'protection' },
  { id: 'stumm', name: 'stumm', also: ['mute', 'stummschalten'], arg: 'person', text: 'Eine Person für dich ausblenden', area: 'protection' },
  { id: 'blockieren', name: 'blockieren', also: ['block'], arg: 'person', text: 'Kontakt mit einer Person beenden', area: 'protection' },
  { id: 'ruhe', name: 'ruhe', also: ['pause', 'ruhemodus'], text: 'Ruhemodus: eine Zeit lang weniger mitbekommen', area: 'protection' },
  { id: 'regeln', name: 'regeln', also: ['rules'], text: 'Regeln dieses Raums lesen', area: 'help' },
  { id: 'raeume', name: 'räume', also: ['raeume', 'raum', 'rooms'], text: 'Räume und Themen finden', area: 'go' },
  { id: 'mein', name: 'mein', also: ['start', 'dashboard'], text: 'Mein ONYVIQ öffnen', area: 'go' },
  { id: 'verkehr', name: 'verkehr', also: ['stau'], text: 'Verkehrslage in deiner Region', area: 'go', module: 'traffic' },
  { id: 'termine', name: 'termine', also: ['events', 'veranstaltungen'], text: 'Veranstaltungen ansehen', area: 'go' },
  { id: 'markt', name: 'markt', also: ['marktplatz'], text: 'Marktplatz öffnen', area: 'go', module: 'market' },
  { id: 'fortschritt', name: 'fortschritt', also: ['level', 'rang'], text: 'Level, Rang und Auszeichnungen', area: 'go' },
  { id: 'support', name: 'support', also: ['team'], text: 'Dem Team schreiben', area: 'feedback', module: 'support' },
  { id: 'idee', name: 'idee', also: ['vorschlag', 'wunsch'], text: 'Eine Idee vorschlagen', area: 'feedback', module: 'wishes' },
  { id: 'bug', name: 'bug', also: ['fehler'], text: 'Einen Fehler melden', area: 'feedback', module: 'wishes' },
  { id: 'app', name: 'app', also: ['install', 'installieren'], text: 'ONYVIQ auf dem Gerät installieren', area: 'help' },
  { id: 'mod', name: 'mod', also: ['modbot', 'bot'], text: 'ModBOT öffnen', area: 'help' },
];

/** The bot can never be switched off so far that protection and help disappear. */
export const ALWAYS_ON: CommandId[] = ['mod', 'hilfe', 'melden', 'stumm', 'blockieren', 'ruhe', 'regeln', 'support'];

const plain = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
const names = (c: Command) => [c.name, ...c.also].map(plain);

/** `/melden Mira` → command and the rest. Only at the very start of a text, as people expect it. */
export function parseCommand(text: string): { word: string; rest: string; command?: Command } | null {
  const m = /^\s*\/([\p{L}?][\p{L}\d-]*)?(?:\s+([\s\S]*))?$/u.exec(text);
  if (!m) return null;
  const word = plain(m[1] ?? '');
  return { word, rest: (m[2] ?? '').trim(), command: word ? COMMANDS.find((c) => names(c).includes(word)) : undefined };
}

/** True for text that was meant for ModBOT. The server refuses it, whatever an app might do. */
export const isCommand = (text: string): boolean => !!parseCommand(text)?.command;

/** Commands that fit what has been typed so far; those that begin with it come first. */
export function suggestCommands(word: string, usable: (c: Command) => boolean): Command[] {
  const w = plain(word);
  const list = COMMANDS.filter(usable);
  if (!w) return list;
  const starts = list.filter((c) => names(c).some((n) => n.startsWith(w)));
  return [...starts, ...list.filter((c) => !starts.includes(c) && (names(c).some((n) => n.includes(w)) || plain(c.text).includes(w)))];
}
