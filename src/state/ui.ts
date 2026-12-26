import { create } from 'zustand';
import type { CommandId } from '../domain/commands';
import type { Step } from '../domain/modRules';
import type { Id } from '../domain/types';

/** What is reported: a person, a message, or something published. */
export interface ReportTarget {
  subjectId?: Id;
  messageId?: Id;
  channelId?: Id;
  object?: { type: 'event' | 'listing' | 'traffic'; id: Id; name: string };
}
export interface BotAsk {
  command: CommandId;
  rest?: string;
  channelId?: Id;
  personId?: Id;
  /** Counts up, so that the same question can be asked twice. */
  n: number;
}

/** Transient UI state for app-wide overlays. Not persisted. */
interface UiState {
  profileId: Id | null;
  report: ReportTarget | null;
  /** ModBOT: the window on the own screen. */
  bot: 'closed' | 'open' | 'small';
  botAsk: BotAsk | null;
  /** Hints of ModBOT per room. Only this person has them, and only until they are read. */
  hints: Record<Id, { text: string; step: Step; messageId: Id }>;
  /** A break from writing somebody chose. Only this device knows. */
  restUntil: number;
  /** The form for an own room is open. */
  applying: boolean;
  pulse: boolean;
  rules: boolean;
  link: string | null;
  installHelp: boolean;
  /** First steps, opened again from the profile. */
  onboarding: boolean;
  composerFocused: boolean;
  /** A message to show as soon as its chat is open. */
  jump: { channelId: Id; messageId: Id } | null;
}

export const useUi = create<UiState>(() => ({
  profileId: null,
  report: null,
  bot: 'closed',
  botAsk: null,
  hints: {},
  restUntil: 0,
  applying: false,
  pulse: false,
  rules: false,
  link: null,
  installHelp: false,
  onboarding: false,
  composerFocused: false,
  jump: null,
}));

export const ui = {
  openProfile: (profileId: Id) => useUi.setState({ profileId }),
  closeProfile: () => useUi.setState({ profileId: null }),
  openReport: (report: UiState['report']) => useUi.setState({ report }),
  closeReport: () => useUi.setState({ report: null }),
  setBot: (bot: UiState['bot']) => useUi.setState({ bot }),
  askBot: (ask: Omit<BotAsk, 'n'>) => useUi.setState((s) => ({ bot: 'open', botAsk: { ...ask, n: (s.botAsk?.n ?? 0) + 1 } })),
  setHint: (channelId: Id, hint: UiState['hints'][string] | null) =>
    useUi.setState((s) => {
      const { [channelId]: _old, ...rest } = s.hints;
      return { hints: hint ? { ...rest, [channelId]: hint } : rest };
    }),
  rest: (minutes: number) => useUi.setState({ restUntil: minutes ? Date.now() + minutes * 60_000 : 0 }),
  setApplying: (applying: boolean) => useUi.setState({ applying }),
  setPulse: (pulse: boolean) => useUi.setState({ pulse }),
  setRules: (rules: boolean) => useUi.setState({ rules }),
  openLink: (link: string | null) => useUi.setState({ link }),
  setInstallHelp: (installHelp: boolean) => useUi.setState({ installHelp }),
  setOnboarding: (onboarding: boolean) => useUi.setState({ onboarding }),
  jumpTo: (jump: UiState['jump']) => useUi.setState({ jump }),
  setComposerFocused: (composerFocused: boolean) => useUi.setState({ composerFocused }),
};

window.addEventListener('onyviq:forget', () => useUi.setState({ bot: 'closed', botAsk: null, hints: {}, report: null, profileId: null, restUntil: 0 }));
