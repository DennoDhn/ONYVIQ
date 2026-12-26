export type NewsletterTopic = 'news' | 'events' | 'development';
export const NEWSLETTER_TOPICS: Record<NewsletterTopic, { label: string; hint: string }> = {
  news: { label: 'Neuigkeiten', hint: 'Was sich in der Community tut' },
  events: { label: 'Veranstaltungen', hint: 'Termine und Gesprächsrunden' },
  development: { label: 'Entwicklung', hint: 'Neue Funktionen und was geplant ist' },
};
/** Stored with every consent. A change of the text needs a new version. */
export const CONSENT_VERSION = '2026-12';
export const CONSENT_TEXT = 'Ich möchte den Newsletter von ONYVIQ zu den gewählten Themen per E-Mail bekommen. Ich kann ihn jederzeit im Profil oder über den Link in jeder Ausgabe abbestellen.';
