# E-Mail über Resend einrichten

Für Betreiber und Codex. ONYVIQ verschickt und empfängt E-Mails über [Resend](https://resend.com). Ein eigener Mailserver läuft nicht auf dem VPS. Ohne API-Schlüssel startet ONYVIQ normal, verschickt aber nichts und sagt das in der Oberfläche.

**Stand:** entwickelt und gegen einen nachgebauten Resend-Dienst geprüft. Mit dem echten Konto ist noch nichts verschickt worden.

## 1. DNS

Die genauen Werte zeigt Resend unter *Domains → onyviq.de*. Nur diese übernehmen, die Tabelle nennt Art und Zweck:

| Zweck | Typ | Name | Wert |
|---|---|---|---|
| Echtheit (DKIM) | TXT | wie bei Resend angezeigt, meist `resend._domainkey` | von Resend |
| Absender (SPF) | TXT | Subdomain für den Versand, meist `send` | von Resend |
| Rückläufer | MX | dieselbe Subdomain | von Resend |
| **Empfang** | MX | `@` | von Resend, nach Einschalten von *Receiving* |
| Regel für Fälschungen (DMARC) | TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:<eigene Adresse>` |

- **Vor dem MX für `@` prüfen, ob die Domain schon E-Mails empfängt** (`dig MX onyviq.de`). Dieser Eintrag leitet **alle** Adressen der Domain zu Resend. Gibt es schon Postfächer bei einem anderen Anbieter, stattdessen eine Subdomain wie `post.onyviq.de` bei Resend anlegen und in `MAIL_DOMAIN` eintragen.
- DMARC mit `p=none` beginnen. Wenn über einige Wochen alle eigenen E-Mails bestehen, auf `p=quarantine` erhöhen.
- A-Einträge der Website nicht ändern.

**Weiter, wenn** Resend die Domain als *Verified* zeigt.

## 2. API-Schlüssel

Bei Resend unter *API Keys* anlegen. Für den Empfang braucht der Schlüssel **Full access**, weil ONYVIQ eingegangene E-Mails und Anhänge abholt; *Sending access* genügt nur zum Verschicken. Der Schlüssel gehört ausschließlich in `/etc/onyviq/onyviq.env`, nie in das Repository, ein Protokoll oder einen Chat.

## 3. Webhook

Bei Resend unter *Webhooks* anlegen:

- Adresse: `https://onyviq.de/api/hooks/resend`
- Ereignisse: `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed`, `email.suppressed`, `email.received`
- *Signing Secret* (`whsec_…`) kopieren. Ohne gültige Signatur lehnt ONYVIQ jede Meldung ab.

Öffnungen und Klicks wertet ONYVIQ nicht aus. Bei Resend *Open Tracking* und *Click Tracking* ausgeschaltet lassen.

## 4. Einstellungen auf dem Server

In `/etc/onyviq/onyviq.env`, zuerst im Testbetrieb:

```bash
RESEND_API_KEY=re_…
RESEND_WEBHOOK_SECRET=whsec_…
MAIL_FROM="ONYVIQ <noreply@onyviq.de>"
MAIL_DOMAIN=onyviq.de
MAIL_MODE=test
MAIL_TEST_TO=<Testadresse des Betreibers>
MAIL_DAILY_LIMIT=100
```

```bash
sudo onyviq check-config && sudo systemctl restart onyviq
```

| Einstellung | Bedeutung |
|---|---|
| `MAIL_FROM` | Absender der Kontomails, in Anführungszeichen |
| `MAIL_DOMAIN` | Domain der Postfächer; leer: die von `MAIL_FROM` |
| `MAIL_MODE` | `test`: **jede** E-Mail geht an `MAIL_TEST_TO`, Betreff beginnt mit „[Test]“. `live`: echte Empfänger. Mit Resend-Schlüssel Pflicht, ohne die Zeile startet der Server nicht |
| `MAIL_DAILY_LIMIT` | Tagesgrenze des Tarifs, 0 = keine. Newsletter dürfen höchstens 60 Prozent davon nutzen |
| `MAIL_PER_SECOND` | Tempo der Übergabe, voreingestellt 2 |
| `OPS_MAIL_TO` | Empfänger von Betriebswarnungen, höchstens eine je Ursache in sechs Stunden |

## 5. Prüfen

1. Council → Postfächer zeigt „Testbetrieb“. Unter „Versand und Zahlen“ darf keine Störung stehen.
2. Mit einem Testkonto „Passwort vergessen“ auslösen. Die E-Mail kommt an der Testadresse an, der Link funktioniert.
3. In der Quelle der E-Mail stehen `spf=pass`, `dkim=pass` und `dmarc=pass`.
4. Im Council steht die Zustellung nach kurzer Zeit auf „Zugestellt“. Damit ist auch der Webhook geprüft.
5. Von außen eine E-Mail mit kleinem Anhang an `support@onyviq.de` schicken. Sie erscheint im Postfach Support und als Ticket. Die Eingangsbestätigung geht im Testbetrieb an die Testadresse.
6. Aus dem Council antworten und auf die Antwort erneut antworten. Alles bleibt in einem Gespräch.
7. Unzustellbarkeit mit `bounced@resend.dev`, Beschwerde mit `complained@resend.dev` prüfen. Das geht nur mit `MAIL_TEST_TO=<diese Adresse>`; danach zurückstellen und die Sperre der Adresse stehen lassen.

Erst danach `MAIL_MODE=live` setzen und neu starten. Beim Umschalten noch wartende E-Mails gehen dann an die echten Empfänger. Deshalb vorher im Council prüfen, dass nichts wartet.

## Welche Adressen einzurichten sind

**Bei Resend und beim Domainanbieter: keine einzelnen.** Der MX-Eintrag bringt alles, was an die Domain geht. ONYVIQ nimmt nur die folgenden Namen an und verwirft den Rest ungelesen.

| Adresse | Empfängt | Wer sie sieht | Nötig |
|---|---|---|---|
| `kontakt@` | ja | Post allgemein | ja, etwa für das Impressum |
| `support@` | ja, wird zum Ticket | Support | ja |
| `datenschutz@` | ja, vertraulich | Datenschutz, Inhaber | ja, für Anfragen von Betroffenen |
| `security@` | ja, vertraulich | Sicherheit, Inhaber | empfohlen |
| `moderation@` | ja, vertraulich | leitende Moderation, Administration, Inhaber | empfohlen, für Meldungen ohne Konto |
| `noreply@` | nein | – | ja, Absender |
| `info@` | ja | Post allgemein | verzichtbar, `kontakt@` genügt |
| `newsletter@` | ja | Post allgemein | erst mit dem Newsletter |
| `status@` | ja | Post allgemein | Reserve für Betriebsmeldungen, derzeit verzichtbar |

`abuse@` und `postmaster@` empfiehlt der Standard RFC 2142 für jede Domain mit E-Mail. ONYVIQ nimmt sie nicht an; bei Bedarf eine Weiterleitung beim Domainanbieter vorsehen.

## So arbeitet der Versand

- Jede E-Mail wird mit ihrem Anlass in der Datenbank gespeichert und danach übergeben. Ein Neustart verliert nichts. Der Inhalt ist verschlüsselt und wird nach der Übergabe gelöscht.
- Fehlt die Verbindung, folgen bis zu sieben weitere Versuche innerhalb von 21 Stunden. Resend erkennt Wiederholungen 24 Stunden lang und verschickt nicht doppelt.
- Ist der Schlüssel falsch, die Domain nicht bestätigt oder die Tagesgrenze erreicht, pausiert die ganze Warteschlange, ohne E-Mails zu verlieren. Der Council nennt den Grund.
- Adressen mit dauerhaftem Rückläufer oder Beschwerde bekommen nichts mehr, auch keine Passwort-Links. Aufheben: Council → Postfächer → Versand und Zahlen → Adresse freigeben, dazu bei Resend unter *Suppressions*.
- Passwörter stehen nie in E-Mails, nur Links mit begrenzter Gültigkeit.
- Antworten auf Tickets gehen nur an bestätigte Adressen und nur, wenn die Person das eingeschaltet hat.

## So arbeitet der Empfang

- Der Webhook meldet nur, dass eine E-Mail da ist. ONYVIQ holt sie danach bei Resend ab, bei Störungen bis zu zwölfmal.
- Angezeigt wird reiner Text. HTML, Bilder von außen und Skripte werden nie ausgeführt oder geladen.
- Anhänge bleiben bei Resend und kommen erst beim Herunterladen über ONYVIQ. Erlaubt sind Bilder, PDF, Text, CSV, DOCX, XLSX, ODT und ODS bis 10 MB. **Eine Virenprüfung gibt es nicht.**
- Gefälschte Absender (DMARC nicht bestanden) landen im Spam und bekommen keine Bestätigung.
- Jedes Öffnen eines vertraulichen Gesprächs steht im Protokoll.

## Störungen

| Anzeichen | Ursache |
|---|---|
| „Resend 401“ oder „403“ | Schlüssel falsch, ohne Recht oder Domain nicht bestätigt |
| „Resend 422“ | `MAIL_FROM` oder Empfänger ungültig |
| Zustellung bleibt bei „Gesendet“ | Webhook fehlt oder Signatur falsch; bei Resend unter *Webhooks* die Antwort ansehen |
| Webhook antwortet 404 | `RESEND_WEBHOOK_SECRET` fehlt |
| Webhook antwortet 401 | falsches Secret oder Uhr des Servers geht mehr als fünf Minuten falsch |
| Empfang fehlt, Versand geht | Schlüssel nur mit *Sending access*, MX fehlt oder zeigt woandershin |

Der Schlüssel lässt sich jederzeit bei Resend widerrufen. Danach neuen eintragen und neu starten; wartende E-Mails gehen dann hinaus.
