export const EXPORT_AREAS = {
  visitors: 'Besuche und Nutzer',
  devices: 'Geräte und Browser',
  regions: 'Regionale Auswertung',
  registrations: 'Registrierungen',
  onboarding: 'Einstieg',
  rooms: 'Räume und Themen',
  wishes: 'Wünsche und Abstimmungen',
  errors: 'Technische Fehler',
  logs: 'Bereinigte Protokolle',
  moderation: 'Moderationsstatistik',
  security: 'Sicherheitsereignisse',
  mail: 'E-Mail-Statistik',
  support: 'Supportstatistik',
  pwa: 'App-Installation und Aktualisierung',
  server: 'Serverzustand und Ressourcen',
  database: 'Datenbankzustand',
  versions: 'Versionen',
  tasks: 'Bekannte Fehler und offene Aufgaben',
  modules: 'Module',
  recommendations: 'Empfehlungen',
} as const;
export type ExportArea = keyof typeof EXPORT_AREAS;
export const EXPORT_AREA_IDS = Object.keys(EXPORT_AREAS) as ExportArea[];
