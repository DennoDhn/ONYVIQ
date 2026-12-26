# Rechte-Matrix

Quelle: `src/domain/permissions.ts` (diese Tabelle wurde aus dem Code erzeugt). Geprüft durch `tests/unit/permissions.test.ts`.

## Grundsätze

1. **Default Deny** – erlaubt ist nur, was eine Rolle ausdrücklich gewährt.
2. **Reihenfolge der Prüfung:** Account gesperrt → Konto eingeschränkt → nur eigene Inhalte (`*.own`) → Rollen (Rollenprüfung, Probezeit, Scope).
3. **Eingeschränkte Konten** (z. B. während einer Prüfung wegen mutmaßlicher Minderjährigkeit) dürfen nur noch melden. Lesen ist keine Berechtigung.
4. **Besondere Rollen** (alles außer `member`) wirken nur nach einer **gesonderten Rollenprüfung** (`roleChecked`), getrennt von der Registrierung. Sie wird nie aus Rang, Titel oder Aktivität abgeleitet.
5. **Scope:** Rollen können auf einen Raum, einen geschützten Bereich, eine Region, einen Fall oder eine Location begrenzt sein (z. B. Host nur für den eigenen Raum).
6. **Probezeit** entzieht folgenreiche Rechte: `user.suspend`, `role.assign`, `room.close`, `article.publish`, `flags.manage`, `trust.review`, `trust.appeal`, `area.manage`, `mail.privacy`, `mail.security`, `mail.manage`, `newsletter.release`, `insights.export`, `insights.grant`, `ops.manage`, `modbot.manage`, `ads.release`.
7. **Keine Eigenzuweisung** von Rollen; besondere Rollen nur an Personen mit bestandener Rollenprüfung. Jede Vergabe trägt Vergebende und Zeitpunkt (`grantedBy`, `grantedAt`). Es gibt keine automatischen Administrationsrechte.
8. **Kosmetischer Status, Reputation und Berechtigungen sind getrennt.** Rang, Titel und Kosmetik verleihen **keine** Rechte.
9. Es gibt keine Altersbereiche mehr: ONYVIQ ist nur für Erwachsene (18+, Selbstauskunft).
10. In der Live-App prüft der Server jede Anfrage mit denselben Regeln und lädt die Rollen aus der Datenbank. Team-Rechte gelten zusätzlich nur in Sitzungen mit zweitem Faktor. In der Demo ist die Prüfung eine Simulation im Browser.
11. **Geschützte Räume sind für plattformweite Rollen verschlossen**, auch für Administration und Inhaber. Inhalte und Fälle aus Räumen mit Einladung, Freigabe oder Nachweis und aus geschützten Bereichen sieht nur, wer dort eigens zugewiesen ist. Zuweisungen stehen im Protokoll.
12. **Zugang ist kein Recht einer Rolle.** Wer über Anträge entscheidet (`trustreviewer`), sieht weder Räume noch Fälle. Moderation sieht keine Nachweise und keine Anträge.
13. **Vier Augen:** Niemand entscheidet über den eigenen Antrag. Über eine Beschwerde entscheidet nie die Person, die zuvor entschieden hat. Niemand gibt den eigenen Raumvorschlag frei.
14. **Post und Auswertung haben eigene Rollen:** `mailagent` (allgemeine Post und Support), `privacyofficer` (nur Datenschutz), `securityofficer` (nur Sicherheit), `newseditor` (nur Entwürfe), `analyst` (nur Zahlen und Export). Keine davon moderiert. Einfache Moderation sieht keine E-Mails. Die Administration sieht Datenschutz und Sicherheit nur mit der jeweiligen Rolle.
15. **Newsletter:** Wer schreibt, gibt nicht frei. Nur die Inhaberrolle darf beides, das steht im Protokoll.
16. **Lesezugang für Programme:** nur die Inhaberrolle, höchstens 30 Tage, siehe [INTELLIGENCE_EXPORT.md](INTELLIGENCE_EXPORT.md).
17. **Werbung:** Über eine Anzeige entscheidet immer eine andere Person als die, die sie aufgegeben hat. Das sichert auch die Datenbank.
18. **ModBOT** ist kein Teil dieser Tabelle: Er hat keine Rolle und kann keine Maßnahme verhängen.

## Berechtigungen und Rollen

| Berechtigung | Rollen |
|---|---|
| Nachrichten senden (`message.send`) | alle |
| Eigene Nachrichten bearbeiten (`message.edit.own`) | alle |
| Eigene Nachrichten löschen (`message.delete.own`) | alle |
| Nachrichten entfernen (Moderation) (`message.remove`) | moderator, senior-moderator, administrator, owner |
| Melden (`report.create`) | alle |
| Meldungen einsehen (`report.read`) | moderator, senior-moderator, administrator, owner |
| Meldungen zuweisen (`report.assign`) | moderator, senior-moderator, administrator, owner |
| Meldungen abschließen (`report.resolve`) | moderator, senior-moderator, administrator, owner |
| Meldungen eskalieren (`report.escalate`) | moderator, senior-moderator, administrator, owner |
| Eskalierte Meldungen entscheiden (`report.handle.escalated`) | senior-moderator, administrator, owner |
| Verwarnen (`user.warn`) | moderator, senior-moderator, administrator, owner |
| Zeitlich stummschalten (`user.timeout`) | moderator, senior-moderator, administrator, owner |
| Account sperren (`user.suspend`) | senior-moderator, administrator, owner |
| Konten verwalten (`user.manage`) | administrator, owner |
| Einladungen verwalten (`invite.manage`) | administrator, owner |
| Raum vorschlagen (`room.propose`) | alle |
| Raum erstellen (`room.create`) | administrator, owner |
| Eigenen Raum bearbeiten (`room.update.own`) | host |
| Räume bearbeiten (`room.update`) | administrator, owner |
| Räume schließen (`room.close`) | administrator, owner |
| Slow Mode steuern (`room.slowmode`) | moderator, senior-moderator, administrator, owner |
| Zugang zum eigenen Raum verwalten (`room.members.own`) | host |
| Zugang zu Räumen entziehen (`room.members`) | moderator, senior-moderator, administrator, owner |
| Themenwelten und Raumvorlagen verwalten (`structure.manage`) | administrator, owner |
| Geschützte Bereiche einrichten (`area.manage`) | administrator, owner |
| Zugangsanträge entscheiden (`trust.review`) | trustreviewer, owner |
| Beschwerden zu Zugängen entscheiden (`trust.appeal`) | administrator, owner |
| Veranstaltung einreichen (`event.submit`) | host, eventmanager, communitymanager |
| Veranstaltung freigeben (`event.approve`) | communitymanager, administrator, owner |
| Artikel entwerfen (`article.draft`) | reporter, journalist, editor |
| Artikel prüfen (`article.review`) | factchecker, editor |
| Artikel veröffentlichen (`article.publish`) | editor |
| Eigene Location pflegen (`location.update.own`) | locationmanager |
| Supporttickets bearbeiten (`support.handle`) | supporter, mailagent, administrator, owner |
| Allgemeine Post bearbeiten (`mail.general`) | mailagent, administrator, owner |
| Postfach Datenschutz (`mail.privacy`) | privacyofficer, owner |
| Postfach Sicherheit (`mail.security`) | securityofficer, owner |
| Postfach Moderation (`mail.moderation`) | senior-moderator, administrator, owner |
| Postfächer und Versand verwalten (`mail.manage`) | administrator, owner |
| Newsletter entwerfen (`newsletter.draft`) | communitymanager, newseditor, administrator, owner |
| Newsletter freigeben (`newsletter.release`) | administrator, owner |
| Ankündigungen veröffentlichen (`announce.publish`) | administrator, owner |
| Wünsche bearbeiten (`wish.manage`) | communitymanager, administrator, owner |
| Insights einsehen (`insights.read`) | analyst, administrator, owner |
| Intelligence Export erstellen (`insights.export`) | analyst, administrator, owner |
| Lesezugänge für den Export vergeben (`insights.grant`) | owner |
| Schwellen des Betriebs ändern (`ops.manage`) | administrator, owner |
| ModBOT und Wissensbasis verwalten (`modbot.manage`) | senior-moderator, administrator, owner |
| Auszeichnungen und Gestaltung verwalten (`identity.manage`) | communitymanager, administrator, owner |
| Verkehrsmeldungen moderieren und amtliche eintragen (`traffic.manage`) | communitymanager, moderator, senior-moderator, administrator, owner |
| Marktplatz prüfen (`market.review`) | communitymanager, moderator, senior-moderator, administrator, owner |
| Werbeanzeigen freigeben (`ads.release`) | administrator, owner |
| Rollen vergeben (`role.assign`) | administrator, owner |
| Audit einsehen (`audit.read`) | senior-moderator, administrator, owner |
| Feature Flags verwalten (`flags.manage`) | owner |
| Council-Arbeitsbereich (`council.access`) | alle außer member |
