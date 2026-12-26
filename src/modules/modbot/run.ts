import { ALWAYS_ON, COMMANDS, parseCommand, suggestCommands, type Command, type CommandId } from '../../domain/commands';
import type { ModbotInfo } from '../../domain/modbot';
import type { ModuleId } from '../../domain/modules';
import type { Id } from '../../domain/types';
import { create } from 'zustand';
import { navigate } from '../../app/router';
import { countModbot, loadModbot } from '#adapter/later';
import { SCREENS } from '#adapter/ui';
import { findPerson, toast, toggleMute, useApp } from '../../state/store';
import { ui, useUi } from '../../state/ui';

export const NO_INFO: ModbotInfo = { active: true, off: [], rooms: {}, articles: [] };
export const useBot = create<{ info: ModbotInfo; at: number }>(() => ({ info: NO_INFO, at: 0 }));
/** Asked for once an hour. Without an answer the built-in help still works. */
export async function needInfo() {
  if (Date.now() - useBot.getState().at < 3_600_000) return;
  useBot.setState({ at: Date.now() });
  const info = await loadModbot();
  useBot.setState(info ? { info } : { at: 0 });
}
window.addEventListener('onyviq:structure', () => useBot.setState({ at: 0 }));

/** Whether a part of the platform is there for this person. */
export function moduleOn(m?: ModuleId): boolean {
  const f = useApp.getState().features;
  return !m || !!({ support: f.support, wishes: f.wishes, modbot: f.modbot, traffic: f.traffic, market: f.market, ads: f.ads, games: f.games, signal: f.signal, communities: f.communities } as Partial<Record<ModuleId, boolean>>)[m];
}
/** Whether a path leads somewhere here. The demo has fewer screens than the platform. */
export function pathOn(path: string): boolean {
  const [, part = ''] = path.split('/');
  if (['global', 'rooms', 'private', 'profile', 'council'].includes(part)) return true;
  const m = ({ verkehr: 'traffic', markt: 'market', support: 'support', wishes: 'wishes', signal: 'signal' } as Record<string, ModuleId>)[part];
  return !!SCREENS[part] && moduleOn(m);
}
export function usable(c: Command, channelId?: Id): boolean {
  if (!moduleOn(c.module) || (GO[c.id] && !pathOn(GO[c.id]!))) return false;
  if (ALWAYS_ON.includes(c.id)) return true;
  const { info } = useBot.getState();
  return !info.off.includes(c.id) && !(channelId && info.rooms[channelId]?.off.includes(c.id));
}
export const suggestions = (text: string, channelId: Id): Command[] => {
  const p = parseCommand(text);
  if (!p || p.rest || (p.command && /\s$/.test(text))) return p?.command && usable(p.command, channelId) ? [p.command] : [];
  return suggestCommands(p.word, (c) => usable(c, channelId));
};

const GO: Partial<Record<CommandId, string>> = { raeume: '/rooms', mein: '/mein', verkehr: '/verkehr', termine: '/termine', markt: '/markt', fortschritt: '/fortschritt' };

/** Carries out a command on the own screen. Nothing of it reaches the chat. */
export async function runCommand(id: CommandId, rest: string, channelId?: Id) {
  countModbot('command', id);
  if (GO[id]) return leave(GO[id]);
  if (id === 'app') return ui.setInstallHelp(true);
  const nick = rest.replace(/^@/, '').split(/\s/)[0] ?? '';
  if (nick && ['melden', 'stumm', 'blockieren'].includes(id)) {
    const personId = await findPerson(nick);
    if (!personId) return toast(`${nick} wurde nicht gefunden.`);
    if (personId === useApp.getState().me?.id) return toast('Das bist du selbst.');
    if (id === 'stumm') return toggleMute(personId);
    return ui.askBot({ command: id, personId, channelId });
  }
  ui.askBot({ command: id, rest, channelId });
}

/** Goes somewhere from the window. On a phone it makes room for the new screen, on a desktop it stays. */
export function leave(path: string) {
  if (useUi.getState().bot === 'open' && matchMedia('(max-width: 899px)').matches) ui.setBot('closed');
  navigate(path);
}

/** Runs what was typed after a slash. False: that is no command, and it was not sent either. */
export function submitCommand(text: string, channelId: Id): string | null {
  const p = parseCommand(text);
  if (!p?.command) return 'Diesen Befehl gibt es nicht. Tippe / für alle Befehle. Der Text wurde nicht gesendet.';
  if (!usable(p.command, channelId)) return 'Dieser Befehl ist hier ausgeschaltet.';
  void runCommand(p.command.id, p.rest, channelId);
  return null;
}
export { COMMANDS };
