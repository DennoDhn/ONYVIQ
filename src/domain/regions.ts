/** Voluntary region of a member. Coarse on purpose: no street, no position. */
export interface UserRegion {
  country: string;
  region?: string;
  postcode?: string;
  city?: string;
  district?: string;
}
export const COUNTRIES: Record<string, string> = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz', LI: 'Liechtenstein', LU: 'Luxemburg', XX: 'Anderes Land' };
/** Federal states with the topic that stands for them. */
export const REGIONS: Record<string, { name: string; topic: string }> = {
  'DE-SH': { name: 'Schleswig-Holstein', topic: 't-schleswig-holstein' },
  'DE-HH': { name: 'Hamburg', topic: 't-hamburg' },
  'DE-MV': { name: 'Mecklenburg-Vorpommern', topic: 't-mecklenburg-vorpommern' },
  'DE-HB': { name: 'Bremen', topic: 't-bremen' },
  'DE-NI': { name: 'Niedersachsen', topic: 't-niedersachsen' },
  'DE-BE': { name: 'Berlin', topic: 't-berlin' },
  'DE-BB': { name: 'Brandenburg', topic: 't-brandenburg' },
  'DE-ST': { name: 'Sachsen-Anhalt', topic: 't-sachsen-anhalt' },
  'DE-NW': { name: 'Nordrhein-Westfalen', topic: 't-nordrhein-westfalen' },
  'DE-HE': { name: 'Hessen', topic: 't-hessen' },
  'DE-TH': { name: 'Thüringen', topic: 't-thueringen' },
  'DE-SN': { name: 'Sachsen', topic: 't-sachsen' },
  'DE-RP': { name: 'Rheinland-Pfalz', topic: 't-rheinland-pfalz' },
  'DE-SL': { name: 'Saarland', topic: 't-saarland' },
  'DE-BW': { name: 'Baden-Württemberg', topic: 't-baden-wuerttemberg' },
  'DE-BY': { name: 'Bayern', topic: 't-bayern' },
};
const NORTH = ['DE-SH', 'DE-HH', 'DE-MV', 'DE-HB', 'DE-NI'];

/** Topics that fit a region, the closest first. They are suggestions only and never open a room. */
export function regionTopics(r: UserRegion | undefined): string[] {
  if (!r) return [];
  if (r.country === 'AT') return ['t-oesterreich'];
  if (r.country === 'CH') return ['t-schweiz'];
  const own = r.region && REGIONS[r.region];
  return own ? [own.topic, ...(NORTH.includes(r.region!) ? ['t-nord'] : [])] : [];
}

export function checkRegion(r: UserRegion): Partial<Record<keyof UserRegion, string>> {
  const e: Partial<Record<keyof UserRegion, string>> = {};
  if (!COUNTRIES[r.country]) e.country = 'Bitte wähle ein Land.';
  if (r.region && (!REGIONS[r.region] || r.country !== 'DE')) e.region = 'Bitte wähle ein Bundesland.';
  const digits = { DE: 5, AT: 4, CH: 4, LI: 4, LU: 4 }[r.country];
  if (r.postcode && (digits ? !new RegExp(`^\\d{${digits}}$`).test(r.postcode) : !/^[A-Z0-9 -]{3,10}$/.test(r.postcode))) e.postcode = digits ? `Bitte gib ${digits} Ziffern ein.` : 'Bitte prüfe die Postleitzahl.';
  // A number after a name looks like a street address. That is not wanted here.
  for (const k of ['city', 'district'] as const) if (r[k] && !/^[\p{L}][\p{L} .'’()/-]{1,59}$/u.test(r[k])) e[k] = 'Bitte nur den Namen, ohne Straße und Hausnummer.';
  return e;
}
