/** Traffic reports. Observations by members and entries of the team from a named public source, always told apart. */
export type TrafficKind = 'jam' | 'roadworks' | 'closure' | 'disruption' | 'transit' | 'hazard' | 'notice';
export const TRAFFIC: Record<TrafficKind, { label: string; hours: number; max: number }> = {
  jam: { label: 'Stau', hours: 1, max: 6 },
  hazard: { label: 'Gefahr', hours: 2, max: 8 },
  closure: { label: 'Sperrung', hours: 12, max: 24 * 30 },
  roadworks: { label: 'Baustelle', hours: 72, max: 24 * 60 },
  transit: { label: 'Bus und Bahn', hours: 4, max: 48 },
  disruption: { label: 'Störung', hours: 4, max: 48 },
  notice: { label: 'Hinweis', hours: 12, max: 24 * 14 },
};
export const TRAFFIC_KINDS = Object.keys(TRAFFIC) as TrafficKind[];
/** So many "no longer true" than "still true" end an observation. */
export const DENIALS_TO_END = 2;
/** From here on an observation counts as confirmed, and people of the region who want it are told. */
export const CONFIRMATIONS = 2;

export interface TrafficReport {
  id: string;
  kind: TrafficKind;
  region: string;
  place: string;
  details: string;
  source: 'member' | 'official';
  sourceName: string;
  sourceUrl: string;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  still: number;
  over: number;
  own: boolean;
  mine?: boolean;
}

/** How long it is shown from now on. Each confirmation starts the time again, up to a limit after the first report. */
export const trafficEnd = (kind: TrafficKind, createdAt: number, now: number) => Math.min(now + TRAFFIC[kind].hours * 3_600_000, createdAt + TRAFFIC[kind].max * 3_600_000);
