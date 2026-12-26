/**
 * One layout for all mails: works without images and without loading anything, in light and dark mode,
 * on narrow screens, and always comes with the same content as plain text.
 */
export interface MailContent {
  subject: string;
  /** Short line many programs show next to the subject. */
  preheader?: string;
  title: string;
  /** Paragraphs. Plain text: markup is escaped. */
  text: string[];
  action?: { label: string; url: string };
  /** Smaller print below the button. */
  notes?: string[];
  /** Why somebody gets this mail and how to stop it. */
  footer: string;
  footerLinks?: { label: string; url: string }[];
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const p = (html: string, style = '') => `<p style="margin:0 0 16px;${style}">${html}</p>`;

export function layout(o: { subject: string; preheader?: string; title: string; body: string; footer: string; footerLinks?: { label: string; url: string }[]; origin: string }): string {
  const links = (o.footerLinks ?? []).map((l) => `<a href="${escapeHtml(l.url)}" style="color:#8a6f3c;text-decoration:underline">${escapeHtml(l.label)}</a>`).join(' &nbsp;·&nbsp; ');
  return `<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(o.subject)}</title>
<style>@media (prefers-color-scheme:dark){.bg{background:#090b0e!important}.card{background:#12161b!important;border-color:#2a2f36!important}.ink{color:#ece7dc!important}.soft{color:#a9a59b!important}}@media (max-width:480px){.pad{padding:28px 20px!important}}</style></head>
<body class="bg" style="margin:0;padding:0;background:#f3f1ec">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(o.preheader ?? '')}</div>
<table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f1ec"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2ddd1;border-radius:16px;overflow:hidden">
<tr><td style="background:#0b0e12;padding:22px 32px;border-bottom:2px solid #c9a86a"><a href="${escapeHtml(o.origin)}" style="color:#f0e6d2;text-decoration:none;font:600 18px ${FONT};letter-spacing:.24em">ONYVIQ</a><br><span style="color:#b8a982;font:13px ${FONT}">Connect Beyond.</span></td></tr>
<tr><td class="pad ink" style="padding:32px;font:16px/1.6 ${FONT};color:#23262b">
<h1 class="ink" style="margin:0 0 18px;font:600 22px/1.3 ${FONT};color:#14171b">${escapeHtml(o.title)}</h1>
${o.body}
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td class="soft" style="padding:18px 20px;font:13px/1.5 ${FONT};color:#6b6a64;text-align:center">${escapeHtml(o.footer)}${links ? `<br>${links}` : ''}</td></tr></table>
</td></tr></table></body></html>`;
}

export const button = (a: { label: string; url: string }) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px"><tr><td style="border-radius:999px;background:#c9a86a"><a href="${escapeHtml(a.url)}" style="display:inline-block;padding:13px 28px;font:600 16px ${FONT};color:#14110a;text-decoration:none">${escapeHtml(a.label)}</a></td></tr></table>`;

export const wrapText = (parts: string[], footer: string, links: { label: string; url: string }[] = []) => `${parts.filter(Boolean).join('\n\n')}\n\n–\nONYVIQ · Connect Beyond\n${[footer, ...links.map((l) => `${l.label}: ${l.url}`)].join('\n')}`;

export function render(m: MailContent, origin: string): { subject: string; html: string; text: string } {
  const body = [
    ...m.text.map((t) => p(escapeHtml(t).replace(/\n/g, '<br>'))),
    m.action ? button(m.action) + p(`Falls der Knopf nicht funktioniert, öffne diese Adresse:<br><a href="${escapeHtml(m.action.url)}" style="color:#8a6f3c;word-break:break-all">${escapeHtml(m.action.url)}</a>`, 'font-size:13px') : '',
    ...(m.notes ?? []).map((t) => p(escapeHtml(t), 'font-size:14px')),
  ].join('\n');
  return {
    subject: m.subject,
    html: layout({ ...m, body, origin }),
    text: wrapText([...m.text, ...(m.action ? [`${m.action.label}:\n${m.action.url}`] : []), ...(m.notes ?? [])], m.footer, m.footerLinks),
  };
}

const ACCOUNT = 'Diese Nachricht gehört zu deinem Konto bei ONYVIQ.';
const when = (t = Date.now()) => new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Berlin' }).format(t);
/** Mails about security name the time, never an address or a location. */
const notYou = (origin: string) => ({ label: 'Konto prüfen', url: `${origin}/#/profile` });

/** All mails that belong to an account. Each one says what happened and what to do if it was somebody else. */
export const templates = {
  verify: (url: string): MailContent => ({
    subject: 'Bitte bestätige deine E-Mail-Adresse',
    preheader: 'Ein Tippen, dann ist deine Adresse bestätigt.',
    title: 'Willkommen bei ONYVIQ',
    text: ['Bestätige deine Adresse. Dann kannst du dein Passwort jederzeit selbst zurücksetzen.'],
    action: { label: 'Adresse bestätigen', url },
    notes: ['Der Link gilt 48 Stunden. Du hast dich nicht angemeldet? Dann ignoriere diese Nachricht.'],
    footer: ACCOUNT,
  }),
  /** First mail after the public pre-registration. */
  prelaunchVerify: (url: string, start: string): MailContent => ({
    subject: 'Noch ein Schritt: Bestätige deine Vorregistrierung',
    preheader: 'Ein Tippen, dann ist dein Platz bei ONYVIQ sicher.',
    title: 'Schön, dass du dabei bist',
    text: ['Du hast dich bei ONYVIQ vorregistriert. Bestätige deine E-Mail-Adresse, dann ist dein Nickname für dich reserviert und dein Zugang vorgemerkt.', ...(start ? [`Geplanter Start der Community: ${start}.`] : [])],
    action: { label: 'Vorregistrierung bestätigen', url },
    notes: ['Der Link gilt 48 Stunden. Einen neuen bekommst du auf deiner Warteseite.', 'Du warst das nicht? Dann ignoriere diese Nachricht. Ohne Bestätigung öffnet sich kein Zugang.'],
    footer: ACCOUNT,
  }),
  prelaunchConfirmed: (start: string, founding: boolean, origin: string): MailContent => ({
    subject: 'Du bist vorgemerkt',
    preheader: start ? `Geplanter Start: ${start}` : 'Wir schreiben dir, sobald es losgeht.',
    title: 'Dein Platz ist reserviert',
    text: [
      `Deine E-Mail-Adresse ist bestätigt.${start ? ` Die Community soll am ${start} öffnen.` : ''} Sobald dein Zugang frei ist, bekommst du eine Nachricht.`,
      ...(founding ? ['Du gehörst zu den Ersten. Zum Start liegen für dich bereit: der Titel „Gründungsmitglied“, ein eigenes Siegel, der Profilrahmen „Gründung“ und die Namensfarbe „Morgenlicht“. Sie sind Schmuck und verleihen keine Rechte.'] : []),
    ],
    action: { label: 'Meine Warteseite öffnen', url: origin },
    notes: ['Der Termin ist geplant, nicht garantiert. Verschiebt er sich, steht das auf deiner Warteseite.'],
    footer: ACCOUNT,
  }),
  communityStart: (founding: boolean, origin: string): MailContent => ({
    subject: 'ONYVIQ ist offen. Komm rein',
    preheader: 'Dein Zugang ist freigeschaltet.',
    title: 'Willkommen bei ONYVIQ',
    text: ['Dein Zugang ist frei. Im Global Chat sind alle zusammen, in den Räumen findest du deine Themen.', ...(founding ? ['Deine Gründungsauszeichnungen erscheinen unter Mein ONYVIQ → Fortschritt. Dort wählst du aus, was andere sehen.'] : [])],
    action: { label: 'ONYVIQ öffnen', url: origin },
    notes: ['Beim ersten Öffnen helfen dir ein paar kurze Schritte beim Einrichten. Du kannst sie überspringen.'],
    footer: ACCOUNT,
  }),
  reset: (url: string, byTeam = false): MailContent => ({
    subject: 'Neues Passwort festlegen',
    title: 'Neues Passwort festlegen',
    text: [byTeam ? 'Das Team hat dir einen Link für ein neues Passwort erstellt.' : 'Mit diesem Link legst du ein neues Passwort fest. Danach wirst du auf allen Geräten abgemeldet.'],
    action: { label: 'Passwort festlegen', url },
    notes: ['Der Link gilt eine Stunde und nur einmal.', byTeam ? 'Du hast nicht darum gebeten? Melde dich beim Team.' : 'Du hast das nicht angefordert? Dann musst du nichts tun.'],
    footer: ACCOUNT,
  }),
  passwordChanged: (origin: string): MailContent => ({
    subject: 'Dein Passwort wurde geändert',
    title: 'Dein Passwort wurde geändert',
    text: [`Geändert am ${when()}. Alle anderen Geräte sind abgemeldet.`, 'Das warst nicht du? Setze dein Passwort sofort zurück und prüfe deine Passkeys.'],
    action: { label: 'Passwort zurücksetzen', url: `${origin}/#/welcome/forgot` },
    footer: ACCOUNT,
  }),
  emailConfirm: (url: string): MailContent => ({
    subject: 'Neue E-Mail-Adresse bestätigen',
    title: 'Neue Adresse bestätigen',
    text: ['Für ein Konto bei ONYVIQ wurde diese Adresse eingetragen. Sie gilt erst, wenn du sie bestätigst.'],
    action: { label: 'Neue Adresse bestätigen', url },
    notes: ['Der Link gilt 24 Stunden. Das warst nicht du? Dann ignoriere diese Nachricht.'],
    footer: 'Diese Nachricht ging einmalig an die eingetragene Adresse.',
  }),
  emailRequested: (origin: string): MailContent => ({
    subject: 'Änderung deiner E-Mail-Adresse angefordert',
    title: 'Neue Adresse angefordert',
    text: [`Am ${when()} wurde für dein Konto eine andere E-Mail-Adresse eingetragen. Bis zur Bestätigung gilt weiter diese.`, 'Das warst nicht du? Ändere jetzt dein Passwort. Damit wird die Änderung ungültig.'],
    action: notYou(origin),
    footer: ACCOUNT,
  }),
  emailChanged: (origin: string): MailContent => ({
    subject: 'Deine E-Mail-Adresse wurde geändert',
    title: 'Deine Adresse wurde geändert',
    text: [`Seit ${when()} gehört zu deinem Konto eine andere E-Mail-Adresse. Diese hier wird nicht mehr benutzt.`, 'Das warst nicht du? Melde dich sofort beim Support und nenne deinen Nickname.'],
    action: { label: 'ONYVIQ öffnen', url: origin },
    footer: ACCOUNT,
  }),
  security: (what: string, origin: string): MailContent => ({
    subject: 'Sicherheitshinweis zu deinem Konto',
    title: 'Änderung an deiner Anmeldung',
    text: [`${what} Zeitpunkt: ${when()}.`, 'Das warst nicht du? Ändere sofort dein Passwort und prüfe deine angemeldeten Geräte.'],
    action: notYou(origin),
    footer: ACCOUNT,
  }),
  deletionPlanned: (day: number, origin: string): MailContent => ({
    subject: 'Dein Konto wird gelöscht',
    title: 'Dein Konto ist zur Löschung vorgemerkt',
    text: [`Am ${new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: 'Europe/Berlin' }).format(day)} löschen wir dein Konto und deine Inhalte endgültig.`, 'Bis dahin kannst du dich anmelden und die Löschung zurücknehmen.'],
    action: { label: 'Konto behalten', url: origin },
    notes: ['Du hast das nicht veranlasst? Melde dich an, behalte das Konto und ändere dein Passwort.'],
    footer: ACCOUNT,
  }),
  deletionDone: (): MailContent => ({
    subject: 'Dein Konto wurde gelöscht',
    title: 'Dein Konto ist gelöscht',
    text: ['Dein Konto und deine Inhalte bei ONYVIQ sind gelöscht. In verschlüsselten Sicherungen verschwinden sie mit deren Ablauf.', 'Danke, dass du dabei warst.'],
    footer: 'Das ist die letzte Nachricht zu deinem Konto. Deine Adresse haben wir danach entfernt.',
  }),
  invite: (code: string, url: string, days: number): MailContent => ({
    subject: 'Deine Einladung zu ONYVIQ',
    title: 'Du bist eingeladen',
    text: ['ONYVIQ ist ein ruhiger Textchat für Erwachsene. Das Team hat dich eingeladen, dabei zu sein.', `Dein Einladungscode: ${code}`],
    action: { label: 'Einladung annehmen', url },
    notes: [`Die Einladung gilt ${days === 1 ? 'einen Tag' : `${days} Tage`}. Nur für Personen ab 18 Jahren.`, 'Du möchtest nicht? Dann ignoriere diese Nachricht. Es folgt keine weitere.'],
    footer: 'Diese Einladung wurde einmalig verschickt. Deine Adresse wird nicht gespeichert.',
  }),
  ticket: (number: number, origin: string): MailContent => ({
    subject: `Antwort auf deine Anfrage ONY-${number}`,
    title: 'Das Team hat dir geantwortet',
    text: [`Zu deiner Anfrage ONY-${number} gibt es eine Antwort. Aus Rücksicht auf deine Privatsphäre steht sie nur in der App.`],
    action: { label: 'Antwort lesen', url: `${origin}/#/support` },
    footer: 'Du bekommst diese E-Mail, weil du sie bei der Anfrage gewünscht hast.',
  }),
  digest: (count: number, origin: string): MailContent => ({
    subject: count === 1 ? 'Eine neue Mitteilung bei ONYVIQ' : `${count} neue Mitteilungen bei ONYVIQ`,
    title: 'Es ist etwas für dich da',
    text: [count === 1 ? 'Während du weg warst, ist eine Mitteilung eingegangen.' : `Während du weg warst, sind ${count} Mitteilungen eingegangen.`],
    action: { label: 'Ansehen', url: `${origin}/#/notices` },
    footer: 'Höchstens eine Zusammenfassung am Tag. Abschalten: Profil → Benachrichtigungen.',
    footerLinks: [{ label: 'Einstellungen', url: `${origin}/#/profile` }],
  }),
  ops: (problems: string[], origin: string): MailContent => ({
    subject: `Betriebswarnung: ${problems[0]!.slice(0, 60)}`,
    title: 'Betriebswarnung',
    text: [problems.join('\n'), 'Die Werte und ihr Verlauf stehen im Council unter Betrieb.'],
    action: { label: 'Betrieb öffnen', url: `${origin}/#/council/server` },
    footer: 'Technische Warnung des Servers, höchstens alle sechs Stunden je Ursache.',
  }),
};

/* -------------------------------------------------------------- newsletter */

/** The few signs the editor knows: `# Zwischenzeile`, `- Punkt`, `[Text](https://…)`. Everything else is text. */
const LINK = /\[([^\]\n]{1,120})\]\((https:\/\/[^\s()<>"']{4,400})\)/g;
const inline = (s: string) => {
  let out = '';
  let last = 0;
  for (const m of s.matchAll(LINK)) {
    out += `${escapeHtml(s.slice(last, m.index))}<a href="${escapeHtml(m[2]!)}" style="color:#8a6f3c">${escapeHtml(m[1]!)}</a>`;
    last = m.index + m[0].length;
  }
  return out + escapeHtml(s.slice(last));
};
export type NewsletterTemplate = 'letter' | 'events' | 'release';
const KICKER: Record<NewsletterTemplate, string> = { letter: '', events: 'Termine der Community', release: 'Neu in ONYVIQ' };

export function renderNewsletter(n: { subject: string; preheader: string; template: NewsletterTemplate; body: string }, leaveUrl: string, origin: string): { subject: string; html: string; text: string } {
  const blocks = n.body.replace(/\r\n?/g, '\n').trim().split(/\n{2,}/);
  const html = blocks
    .map((b) => {
      if (/^# /.test(b)) return `<h2 class="ink" style="margin:26px 0 10px;font:600 18px/1.4 ${FONT};color:#14171b">${inline(b.slice(2))}</h2>`;
      const lines = b.split('\n');
      if (lines.every((l) => /^- /.test(l))) return `<ul style="margin:0 0 16px;padding-left:20px">${lines.map((l) => `<li style="margin:0 0 6px">${inline(l.slice(2))}</li>`).join('')}</ul>`;
      return p(lines.map(inline).join('<br>'));
    })
    .join('\n');
  const kicker = KICKER[n.template];
  const footer = 'Du bekommst diese E-Mail, weil du den Newsletter von ONYVIQ bestellt und die Bestellung bestätigt hast.';
  const footerLinks = [
    { label: 'Abbestellen', url: leaveUrl },
    { label: 'Impressum', url: `${origin}/#/legal` },
  ];
  return {
    subject: n.subject,
    html: layout({ subject: n.subject, preheader: n.preheader, title: n.subject, body: (kicker ? p(escapeHtml(kicker), 'color:#8a6f3c;font-size:14px;margin-top:-10px') : '') + html, footer, footerLinks, origin }),
    text: wrapText([n.subject, ...(kicker ? [kicker] : []), ...blocks.map((b) => b.replace(LINK, '$1: $2').replace(/^# /, ''))], footer, footerLinks),
  };
}

export const newsletterConfirm = (url: string, topics: string): MailContent => ({
  subject: 'Bitte bestätige den Newsletter',
  title: 'Newsletter bestätigen',
  text: [`Jemand hat mit dieser Adresse den Newsletter von ONYVIQ bestellt: ${topics}.`, 'Du bekommst ihn erst, wenn du das bestätigst.'],
  action: { label: 'Newsletter bestätigen', url },
  notes: ['Der Link gilt drei Tage. Du warst das nicht? Dann ignoriere diese Nachricht, es kommt nichts weiter.', 'Abbestellen geht jederzeit mit einem Tippen in jeder Ausgabe oder im Profil.'],
  footer: 'Einmalige Nachricht zur Bestätigung deiner Bestellung.',
});
