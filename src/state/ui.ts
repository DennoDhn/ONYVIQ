import { create } from 'zustand';
import type { Id } from '../domain/types';

/** Transient UI state for app-wide overlays. Not persisted. */
interface UiState {
  profileId: Id | null;
  report: { subjectId: Id; messageId?: Id; channelId?: Id } | null;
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
  setPulse: (pulse: boolean) => useUi.setState({ pulse }),
  setRules: (rules: boolean) => useUi.setState({ rules }),
  openLink: (link: string | null) => useUi.setState({ link }),
  setInstallHelp: (installHelp: boolean) => useUi.setState({ installHelp }),
  setOnboarding: (onboarding: boolean) => useUi.setState({ onboarding }),
  jumpTo: (jump: UiState['jump']) => useUi.setState({ jump }),
  setComposerFocused: (composerFocused: boolean) => useUi.setState({ composerFocused }),
};
