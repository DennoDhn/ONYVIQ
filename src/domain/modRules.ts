import { tokenize } from './text';

/**
 * Rules ModBOT applies to messages in open rooms. Plain counting and word lists, no model, no score
 * for a person, nothing about private conversations or protected rooms. Every hit says which rule and
 * which numbers led to it. The strongest thing a rule can do is to ask a human to have a look.
 */
export type RuleId = 'flood' | 'repeat' | 'link' | 'insult' | 'threat' | 'heated';
export const RULES: Record<RuleId, { label: string; text: string; category: 'spam' | 'harassment' }> = {
  flood: { label: 'Sehr viele Nachrichten', text: 'Mehr Nachrichten in kurzer Zeit als eingestellt.', category: 'spam' },
  repeat: { label: 'Wiederholte Werbung', text: 'Fast gleiche Nachricht oder derselbe Link mehrmals.', category: 'spam' },
  link: { label: 'Auffälliger Link', text: 'Kurzlink, reine IP-Adresse oder nachgeahmte Adresse.', category: 'spam' },
  insult: { label: 'Verletzende Sprache', text: 'Ein Ausdruck aus der Liste, an eine Person gerichtet.', category: 'harassment' },
  threat: { label: 'Mögliche Drohung', text: 'Eine Wendung aus der Liste. Geht sofort an Menschen.', category: 'harassment' },
  heated: { label: 'Aufgeheiztes Gespräch', text: 'Mehrere verletzende Nachrichten verschiedener Personen in kurzer Zeit.', category: 'harassment' },
};
export const RULE_IDS = Object.keys(RULES) as RuleId[];

/** What follows the first, second, third … hit of a person within the window. */
export const STEPS = {
  1: 'Neutraler Hinweis, nur für die Person',
  2: 'Erinnerung an die Raumregeln, nur für die Person',
  3: 'Empfehlung einer freiwilligen Pause',
  4: 'Übergabe an Menschen im Council',
} as const;
export type Step = keyof typeof STEPS;

export interface ModbotSettings {
  active: boolean;
  /** Watching the rules below at all. Help and protection work without it. */
  rules: Record<RuleId, boolean>;
  floodCount: number;
  floodSeconds: number;
  repeatCount: number;
  repeatMinutes: number;
  /** Hits of one person are added up for this long. */
  windowMinutes: number;
  /** Hits that lead to the steps 2, 3 and 4. */
  remindAt: number;
  pauseAt: number;
  handoverAt: number;
  insults: string[];
  threats: string[];
  /** Domains that are never suspicious. */
  safeDomains: string[];
  commandsOff: string[];
}
export const DEFAULT_MODBOT: ModbotSettings = {
  active: true,
  rules: { flood: true, repeat: true, link: true, insult: true, threat: true, heated: true },
  floodCount: 8,
  floodSeconds: 20,
  repeatCount: 3,
  repeatMinutes: 10,
  windowMinutes: 30,
  remindAt: 2,
  pauseAt: 3,
  handoverAt: 4,
  insults: ['idiot', 'vollidiot', 'arschloch', 'wichser', 'hurensohn', 'missgeburt', 'spast', 'drecksau', 'halt die fresse', 'halt dein maul', 'verpiss dich'],
  threats: ['ich bring dich um', 'ich bringe dich um', 'ich mach dich fertig', 'ich finde dich', 'ich weiß wo du wohnst', 'ich schlag dich', 'du bist tot', 'bring dich um'],
  safeDomains: ['onyviq.de'],
  commandsOff: [],
};

/** Short addresses hide where they lead. */
const SHORT = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'cutt.ly', 'rebrand.ly', 'ow.ly', 'shorturl.at', 't.ly', 'rb.gy'];

export interface Seen {
  at: number;
  key: string;
  hosts: string[];
}
export interface Hit {
  rule: RuleId;
  detail: string;
}

export const wordsOf = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
/** Same words in another dress count as the same message. */
export const keyOf = (text: string) => wordsOf(text).trim().slice(0, 200);
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};
export const hostsOf = (text: string): string[] => tokenize(text).flatMap((t) => (t.type === 'link' ? [hostOf(t.href)] : [])).filter(Boolean);

function suspicious(host: string, safe: string[]): string | null {
  if (safe.some((d) => host === d || host.endsWith(`.${d}`))) return null;
  if (SHORT.includes(host)) return 'Kurzlink';
  if (/^\d+(\.\d+){3}$|^\[/.test(host)) return 'reine IP-Adresse';
  if (/onyv[i1l]q|0nyviq|onyvlq/.test(host.replace(/-/g, ''))) return 'Adresse, die ONYVIQ nachahmt';
  if (host.includes('xn--')) return 'Adresse mit fremden Schriftzeichen';
  return null;
}

/** `before`: what the same person wrote lately in open rooms, newest last, without this message. */
export function check(text: string, o: { now: number; before: Seen[]; addressed: boolean; settings: ModbotSettings }): Hit[] {
  const { settings: s, now, before } = o;
  const out: Hit[] = [];
  const words = wordsOf(text);
  const has = (list: string[]) => list.some((x) => x.trim() && words.includes(wordsOf(x)));

  if (s.rules.threat && has(s.threats)) out.push({ rule: 'threat', detail: 'Wendung aus der Liste möglicher Drohungen' });
  // Swearing about the weather is nobody's business. It has to be aimed at somebody.
  else if (s.rules.insult && has(s.insults) && (o.addressed || / (du|dich|dir|ihr|euch|dein|deine) /.test(words))) out.push({ rule: 'insult', detail: 'Ausdruck aus der Liste, an eine Person gerichtet' });

  if (s.rules.link) for (const h of hostsOf(text)) {
    const why = suspicious(h, s.safeDomains);
    if (why) {
      out.push({ rule: 'link', detail: why });
      break;
    }
  }
  if (s.rules.repeat) {
    const since = now - s.repeatMinutes * 60_000;
    const key = keyOf(text);
    const hosts = hostsOf(text).filter((h) => !s.safeDomains.includes(h));
    const same = 1 + before.filter((b) => b.at > since && ((key.length >= 12 && b.key === key) || b.hosts.some((h) => hosts.includes(h)))).length;
    if (same >= s.repeatCount) out.push({ rule: 'repeat', detail: `${same} gleiche Nachrichten oder Links in ${s.repeatMinutes} Minuten` });
  }
  if (s.rules.flood) {
    const n = 1 + before.filter((b) => b.at > now - s.floodSeconds * 1000).length;
    if (n >= s.floodCount) out.push({ rule: 'flood', detail: `${n} Nachrichten in ${s.floodSeconds} Sekunden` });
  }
  return out;
}

/** Hits within the window, this one included → what happens. A possible threat always goes to people. */
export function stepFor(rule: RuleId, hits: number, s: ModbotSettings): Step {
  if (rule === 'threat' || hits >= s.handoverAt) return 4;
  return hits >= s.pauseAt ? 3 : hits >= s.remindAt ? 2 : 1;
}

/** The words of ModBOT. Neutral: what was noticed, not what somebody is like. */
export function hintText(rule: RuleId, step: Step): string {
  if (step === 4) return rule === 'threat' ? 'Deine Nachricht klingt nach einer Drohung. Jemand aus dem Team sieht sie sich an. Du kannst sie jederzeit löschen.' : 'Das Team schaut sich das Gespräch an. Bis dahin ändert sich für dich nichts.';
  if (step === 3) return 'Vielleicht tut eine kurze Pause gut. Du entscheidest, ob du eine einlegst.';
  if (step === 2) return 'Kurze Erinnerung an die Regeln dieses Raums. Sie gelten für alle gleich.';
  return {
    flood: 'Du schreibst gerade sehr viel hintereinander. Mit etwas Abstand kommen alle mit.',
    repeat: 'Diese Nachricht steht schon da. Einmal reicht, dann bleibt es übersichtlich.',
    link: 'Bei diesem Link sieht man nicht, wohin er führt. Die vollständige Adresse schafft Vertrauen.',
    insult: 'Das kann verletzend ankommen. Du kannst die Nachricht bearbeiten oder löschen.',
    threat: '',
    heated: 'Das Gespräch wird gerade hitzig. Ein ruhiger Ton hilft allen.',
  }[rule];
}
