# Vertrauen und geschützte Räume

Stand: v0.8.1. Entwickelt und getestet. **Nachweise und Safe Zone sind abgeschaltet**, bis die [Freigabe](#freigabe) vorliegt.

## Was getrennt voneinander gilt

| Merkmal | Woher | Was es bewirkt |
|---|---|---|
| Selbstauskunft 18+ | Registrierung | Voraussetzung für ein Konto, kein Nachweis |
| Bestätigte E-Mail | Link in einer Nachricht | erfüllt nur die Anforderung „E-Mail“ eines Raums |
| Nachgewiesene Volljährigkeit | Prüfanbieter, befristet | erfüllt nur die Anforderung „Volljährigkeit“ |
| Geprüfte Identität | Prüfanbieter, befristet | erfüllt nur die Anforderung „Identität“ |
| Freigabe für einen Raum oder Bereich | Entscheidung eines Menschen, befristbar | Zutritt genau dort |
| Rollenprüfung | Betreiber, von Hand | Voraussetzung für Teamrollen, öffnet keinen Raum |

Keines ersetzt ein anderes. Wer seine Identität nachweist, bekommt dadurch keinen Zutritt.

## Raumarten

| Art | Wer sieht den Raum | Wer liest |
|---|---|---|
| Offen, Auf Zeit | alle | alle |
| Moderiert | alle | alle, Schreiben nach Zustimmung zu den Regeln |
| Mit Einladung | alle | Eingeladene |
| Geschützt | alle | Personen mit Freigabe |
| Mit Nachweis | alle | Personen mit den verlangten Nachweisen |
| Privat | nur Eingeladene | nur Eingeladene |
| Im geschützten Bereich | nur Aufgenommene | Aufgenommene, nach den Regeln der Raumart |

Jede Art lässt sich zusätzlich mit Anforderungen versehen.

## Wie der Zugang durchgesetzt wird

- Eine einzige Regel im Server (`server/src/access.ts`) entscheidet für Verlauf, Echtzeit, Suche, gespeicherte Nachrichten, Mitteilungen, Push, Termine und Raumlisten.
- Entzug, Ablauf, Austritt oder das Schließen eines Bereichs beenden offene Verbindungen sofort. Ein Ablauf wirkt auch ohne den stündlichen Lauf.
- Von Räumen ohne Leserecht zeigt die App nur die Tür: Name, Beschreibung, Bedingungen. Private Räume und die Safe Zone verraten nicht einmal, dass es sie gibt.
- Mitteilungen über Zugänge sind neutral und nennen weder Raum noch Grund.
- Plattformweite Rollen, auch die Inhaberrolle, sehen keine Inhalte und Fälle aus geschützten Räumen. Zuständig ist nur, wer eigens zugewiesen wurde.
- Niemand entscheidet über den eigenen Antrag. Beschwerden entscheidet eine andere Person.
- Das Protokoll verweist auf die Entscheidung, nennt aber nicht die betroffene Person.

**Grenze:** Wer die Datenbank verwaltet, kann technisch alles lesen. Mitglieder können sich merken, was sie gelesen haben. Die App verspricht deshalb weder Anonymität noch Sicherheit.

## Nachweise

Die Schnittstelle (`server/src/proofs.ts`) kennt keinen bestimmten Anbieter. Gespeichert werden nur Art, Anbieter, eine Belegnummer ohne Personenbezug und das Ende der Gültigkeit. Ausweise, Bilder, Namen und Geburtsdaten bleiben beim Anbieter.

Für Entwicklung und Tests gibt es ein **Testverfahren ohne Beweiskraft**. In `alpha` und `production` startet der Server damit nicht. Vorhandene Testergebnisse zählen dort ebenfalls nicht, weil immer nur Ergebnisse des eingestellten Anbieters gelten.

**Einen Anbieter anbinden:** `ProofProvider` umsetzen (`start`, `finish`), in `server/src/app.ts` eintragen, `PROOF_PROVIDER` setzen. Das Ergebnis muss der Server direkt beim Anbieter abholen, nie aus dem Browser übernehmen.

## Safe Zone für Frauen

Vorbereitet sind zehn Themen, ein eigenes Aufnahmeverfahren, eigene Moderation, Pseudonyme, Sperre neuer Nachrichtenanfragen, schnelles Verlassen, diskretes Melden, Ausschluss und Beschwerde sowie Hilfsangebote.

**Das Aufnahmeverfahren ist absichtlich leer.** Welche Voraussetzung gilt und wie sie geprüft wird, entscheidet der Betreiber nach rechtlicher Beratung. Die App fragt niemanden nach dem Geschlecht und legt nichts dazu fest.

## Freigabe

### Technik (prüft der Server beim Öffnen)

- `FEATURE_SAFE_ZONE=true` und `PROTECTED_AREAS_APPROVED=true`, Modul eingeschaltet
- Aufnahmeverfahren beschrieben, Freigabe vermerkt
- Zwei eigens zugewiesene Moderatorinnen, eine davon in der Senior-Moderation
- Eine Person für Anträge und eine andere für Beschwerden
- Für jeden verlangten Nachweis ein Verfahren
- Hilfsangebote hinterlegt

### Organisation (Betreiber)

- [ ] Aufnahmeverfahren festgelegt, Text geschrieben, mit einer kleinen Gruppe erprobt
- [ ] Moderatorinnen ausgewählt, geschult und erreichbar, Vertretung geregelt
- [ ] Ablauf für Gewaltschilderungen, Suizidankündigungen und Bedrohung durch Mitglieder
- [ ] Alle Hilfsangebote angerufen oder geprüft, regionale Stellen ergänzt
- [ ] Mindestens ein Raum angelegt, Beschreibung und Regeln gelesen
- [ ] Umgang mit Personen, die sich Zutritt erschleichen

### Recht (Fachperson)

- [ ] Zulässigkeit und Ausgestaltung des Aufnahmeverfahrens (AGG, Selbstbestimmungsgesetz)
- [ ] Rechtsgrundlage für besondere Daten (Art. 9 DSGVO), Text der Einwilligung
- [ ] Datenschutz-Folgenabschätzung
- [ ] Vertrag mit dem Prüfanbieter, zulässige Verfahren zur Altersprüfung (JMStV)
- [ ] Aufbewahrungsfristen, besonders für Ausschlüsse
- [ ] [Entwürfe](rechtsentwuerfe/README.md) geprüft und veröffentlicht

`PROTECTED_AREAS_APPROVED=true` erst setzen, wenn diese Liste vollständig ist. Die Einstellung ersetzt die Prüfung nicht, sie bestätigt sie.

## Wieder abschalten

Council → Betrieb → Modul „Safe Zone“ abschalten, oder Council → Bereiche → „Bereich schließen“. Beides wirkt sofort und löscht nichts.
