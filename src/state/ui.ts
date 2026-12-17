import { create } from 'zustand';
import type { Id } from '../domain/types';

/** Transient UI state for app-wide overlays. Not persisted. */
interface UiState {
  profileId: Id | null;
  report: { subjectId: Id; messageId?: Id; channelId?: Id } | null;
  studio: boolean;
  pulse: boolean;
  rules: boolean;
  link: string | null;
  installHelp: boolean;
  composerFocused: boolean;
}

export const useUi = create<UiState>(() => ({
  profileId: null,
  report: null,
  studio: false,
  pulse: false,
  rules: false,
  link: null,
  installHelp: false,
  composerFocused: false,
}));

export const ui = {
  openProfile: (profileId: Id) => useUi.setState({ profileId }),
  closeProfile: () => useUi.setState({ profileId: null }),
  openReport: (report: UiState['report']) => useUi.setState({ report }),
  closeReport: () => useUi.setState({ report: null }),
  setStudio: (studio: boolean) => useUi.setState({ studio }),
  setPulse: (pulse: boolean) => useUi.setState({ pulse }),
  setRules: (rules: boolean) => useUi.setState({ rules }),
  openLink: (link: string | null) => useUi.setState({ link }),
  setInstallHelp: (installHelp: boolean) => useUi.setState({ installHelp }),
  setComposerFocused: (composerFocused: boolean) => useUi.setState({ composerFocused }),
};
