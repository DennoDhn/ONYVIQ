# Live-Gates

Bevor irgendein Teil mit echten Menschen betrieben wird, müssen mindestens diese Bedingungen erfüllt und dokumentiert sein. Bis dahin bleibt ONYVIQ eine Demo.

## Recht und Marke
- [ ] Markenrecherche und Anmeldung „ONYVIQ“, Domainklärung
- [ ] Impressum, Datenschutzerklärung, Nutzungsbedingungen, Community-Regeln – juristisch geprüft
- [ ] Jugendschutz für ein reines 18+-Angebot ohne technische Altersverifikation juristisch bewerten: Reicht die Selbstauskunft für Flirt und private Bilder? Pornografische Inhalte überall verboten und durchsetzbar (§ 4 Abs. 2 JMStV verlangt dafür eine geschlossene Benutzergruppe)
- [ ] Pflichten bei tatsächlicher Nutzung durch Minderjährige prüfen (§ 24a JuSchG, Art. 28 DSA): Meldeweg „mutmaßlich minderjährig“, Prüfung, Einschränkung, Sperre
- [ ] Datenminimierung der Registrierung entscheiden (Klarname, vollständiges Geburtsdatum), Datenschutz-Folgenabschätzung
- [ ] Verfahren für die gesonderte Rollenprüfung besonderer Rollen (Identität, Eignung), datensparsam
- [ ] Markenprüfung „ONYVIQ“ und „ONYVIQ Signal“ (Verwechslung mit dem gleichnamigen Messenger)
- [ ] Verfahren nach DSA (Meldewege, Begründungen, Beschwerden), Ansprechpartner

## Sicherheit
- [ ] Server-seitige Autorisierung für jede Aktion (Default Deny), Tests gegen die Rechte-Matrix
- [ ] Authentifizierung mit sicherem Sitzungsmanagement, Rate-Limits und Missbrauchsschutz serverseitig
- [ ] Unveränderliches, zugriffsbeschränktes Audit-Log
- [ ] Bilder: Upload-Prüfung, Metadatenentfernung, Malware-/Missbrauchsscan, private Speicherung
- [ ] Penetrationstest und Threat Model, Secrets-Management, Abhängigkeits-Scans
- [ ] Datenminimierung, Löschkonzept, Verschlüsselung in Transit und at Rest

## Moderation und Betrieb
- [ ] Geschultes Moderationsteam mit Schichtplan, Eskalationspfad, Notfallkontakte
- [ ] Monitoring, Alerting, Backups, Wiederherstellungstest
- [ ] Lasttests gegen die echte Infrastruktur (nicht nur Browser-Simulation)

## Qualität
- [ ] Barrierefreiheitstest mit echten Hilfstechnologien
- [ ] Usability-Tests mit erwachsenen Zielgruppen
- [ ] Herkunft und Lizenz der Porträts bestätigt, sonst nur Monogramme
