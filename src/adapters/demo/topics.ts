import type { Topic } from '../../domain/types';

/** Theme worlds of the demo: the same structure that a new server starts with. */
const WORLDS: [id: string, name: string, description: string, glyph: string, hue: number, topics: [id: string, name: string, sensitive?: true][]][] = [
  ['t-treffpunkt', 'Treffpunkt', 'Ankommen und reden, ohne festes Thema.', '◇', 32, []],
  ['t-gesellschaft', 'Gesellschaft und Politik', 'Sachlich diskutieren, was uns alle angeht.', '§', 215, [['t-politik', 'Politik', true], ['t-miteinander', 'Gesellschaft'], ['t-wirtschaft', 'Wirtschaft'], ['t-aktuelles', 'Aktuelle Ereignisse'], ['t-diskussionen', 'Sachliche Diskussionen']]],
  ['t-business', 'Business und Finanzen', 'Gründen, führen, wirtschaften.', '€', 45, [['t-selbststaendig', 'Selbstständigkeit'], ['t-gruendung', 'Unternehmensgründung'], ['t-unternehmertum', 'Unternehmertum'], ['t-finanzen', 'Finanzen'], ['t-netzwerke', 'Berufliche Netzwerke'], ['t-geschaeftsideen', 'Geschäftsideen']]],
  ['t-beruf', 'Beruf und Bildung', 'Arbeit, Ausbildung und Weiterkommen.', '✎', 25, [['t-ausbildung', 'Ausbildung'], ['t-arbeit', 'Arbeit'], ['t-karriere', 'Karriere'], ['t-weiterbildung', 'Weiterbildung'], ['t-beruf-austausch', 'Erfahrungsaustausch']]],
  ['t-familie', 'Familie und Alltag', 'Was das Leben zu Hause ausmacht.', '⌂', 12, [['t-elternschaft', 'Elternschaft'], ['t-kinder', 'Kinder und Erziehung'], ['t-beziehungen', 'Beziehungen', true], ['t-haushalt', 'Haushalt'], ['t-alltagsfragen', 'Alltagsfragen'], ['t-familie-hilfe', 'Gegenseitige Unterstützung']]],
  ['t-gesundheit', 'Gesundheit und Wohlbefinden', 'Erfahrungen teilen, gut zu sich sein.', '✚', 150, [['t-ernaehrung', 'Ernährung'], ['t-fitness', 'Fitness'], ['t-psyche', 'Psychische Gesundheit', true], ['t-entwicklung', 'Persönliche Entwicklung'], ['t-gesundheit-austausch', 'Gesundheitlicher Erfahrungsaustausch', true]]],
  ['t-technik', 'Technik und Digitalisierung', 'Vom ersten Handy bis zur eigenen Software.', '⌘', 205, [['t-ki', 'Künstliche Intelligenz'], ['t-computer', 'Computer'], ['t-programmierung', 'Programmierung'], ['t-smartphones', 'Smartphones'], ['t-smarthome', 'Smart Home'], ['t-projekte', 'Technische Projekte']]],
  ['t-mobilitaet', 'Fahrzeuge und Mobilität', 'Auf zwei, vier oder vielen Rädern.', '⛭', 190, [['t-autos', 'Autos'], ['t-motorraeder', 'Motorräder'], ['t-fahrzeugtechnik', 'Fahrzeugtechnik'], ['t-verkehr', 'Verkehr'], ['t-unterwegs', 'Reisen und Mobilität']]],
  ['t-freizeit', 'Freizeit und Unterhaltung', 'Spielen, hören, schauen, machen.', '♪', 300, [['t-gaming', 'Gaming'], ['t-minigames', 'Minigames'], ['t-sport', 'Sport'], ['t-musik', 'Musik'], ['t-filme', 'Filme und Serien'], ['t-hobbys', 'Hobbys'], ['t-reisen', 'Reisen'], ['t-humor', 'Humor']]],
  ['t-regional', 'Regionale Gemeinschaften', 'Menschen aus deiner Gegend.', '⚑', 175, [['t-nord', 'Norddeutschland'], ['t-bremen', 'Bremen'], ['t-hamburg', 'Hamburg'], ['t-niedersachsen', 'Niedersachsen'], ['t-schleswig-holstein', 'Schleswig-Holstein'], ['t-mecklenburg-vorpommern', 'Mecklenburg-Vorpommern']]],
  ['t-hilfe', 'Hilfe und Erfahrungsaustausch', 'Fragen stellen, Erfahrungen weitergeben.', '?', 60, [['t-fragen', 'Allgemeine Fragen'], ['t-erfahrungen', 'Persönliche Erfahrungen'], ['t-unterstuetzung', 'Praktische Unterstützung'], ['t-empfehlungen', 'Empfehlungen']]],
];

export const TOPICS: Topic[] = WORLDS.flatMap(([id, name, description, glyph, hue, topics], i) => [
  { id, name, description, glyph, hue, position: (i + 1) * 10 },
  ...topics.map(([tid, tname, sensitive], n): Topic => ({ id: tid, parentId: id, name: tname, description: '', glyph, hue, position: n + 1, sensitive })),
]);
