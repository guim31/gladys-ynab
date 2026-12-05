# YNAB

Dein YNAB-Budget in Gladys: die Kontostände deiner Konten, „Bereit zum Zuweisen“ und für jede Kategorie des
Monats das Verfügbare, Ausgegebene und Zugewiesene, gelesen aus [YNAB](https://www.ynab.com) (You Need A Budget)
über seine offizielle API.

Die Integration liest nur: sie schreibt nie in YNAB und legt keine Buchung an. Die Integration spricht über das Internet
mit den Servern von YNAB, mit einem persönlichen Zugriffstoken. Nicht mit YNAB verbunden.

Ohne YNAB-Konto entwickelt: Rückmeldungen willkommen. Die Tests laufen gegen ein nachgebautes YNAB, das der
API-Dokumentation folgt.

## Was du bekommst

- Ein **Budget-Gerät**: „Bereit zum Zuweisen“ und das Alter des Geldes, mit Verlauf.
- Ein **Gerät pro offenem Konto** (Giro, Sparkonto, Kreditkarte, Tracking-Konten…): sein Kontostand.
- Ein **Gerät pro Kategorie** des Monats: Verfügbar, diesen Monat ausgegeben, diesen Monat zugewiesen.
- Ein **Dashboard-Widget**: „Bereit zum Zuweisen“, die Kontostände und die Kategorien des Monats, gefärbt nach
  dem Verfügbaren.
- Zwei **Szenen-Auslöser**: eine Kategorie wird überzogen, „Bereit zum Zuweisen“ wird negativ.
- Zwei **Szenen-Aktionen**: die Kontostände lesen, oder „Bereit zum Zuweisen“ und die Kategorien, als Satz zum
  Senden per Nachricht oder zum Vorlesen.

## Voraussetzungen

- Gladys Assistant 5.1 oder neuer, mit Internetzugang.
- Ein YNAB-Abo (oder die Testphase) und ein persönliches Zugriffstoken.

## Konfiguration

### Ein persönliches Zugriffstoken erstellen

1. Öffne in YNAB im Web **Account Settings → Developer Settings**
   ([app.ynab.com/settings/developer](https://app.ynab.com/settings/developer)).
2. Klicke unter **Personal Access Tokens** auf **New Token**, gib dein Passwort ein und bestätige.
3. Kopiere das angezeigte Token: YNAB zeigt es nur einmal.

Das Token gibt Zugriff auf alle deine Budgets: halte es so geheim wie dein Passwort. Widerrufe es auf derselben
Seite, um den Zugriff zu beenden.

### Einstellungen

| Einstellung                 | Wirkung                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------- |
| Persönliches Zugriffstoken  | Das oben erstellte Token                                                                             |
| Budget                      | Name des zu verfolgenden Budgets („plan“ in der API). Leer: das zuletzt benutzte, danach beibehalten |
| Angebotene Kategoriegruppen | Gruppen, deren Kategorien im Tab „Entdecken“ erscheinen, durch Kommas getrennt. Leer: alle           |
| Aktualisierungsintervall    | 15 (Standard), 30 oder 60 Minuten                                                                    |
| Sprache der Texte           | Namen der Funktionen (bei ihrer Erstellung) und Sätze der Szenen                                     |

Speichere und klicke dann auf **Verbindung testen**: die Antwort nennt das gelesene Budget und die Anzahl der
offenen Konten und Kategorien. Öffne danach den Tab **Entdecken** und füge die gewünschten Geräte zu Gladys
hinzu. **Nur die hinzugefügten Geräte werden verfolgt**: ihre Zustände, das Widget, die Auslöser und die
Aktionen betreffen nur sie.

## Geräte

| Gerät     | Funktionen                                                                             |
| --------- | -------------------------------------------------------------------------------------- |
| Budget    | Bereit zum Zuweisen (negativ, wenn mehr zugewiesen ist, als du hast), Alter des Geldes |
| Konto     | Kontostand (negativ für eine Kreditkarte oder einen Kredit)                            |
| Kategorie | Verfügbar (negativ, wenn überzogen), diesen Monat ausgegeben, diesen Monat zugewiesen  |

Beträge in Euro, Dollar oder Pfund tragen ihre Einheit; eine andere Währung wird an den Gerätenamen angehängt
(`Lebensmittel (CHF)`). Geschlossene Konten, ausgeblendete Kategorien und die interne Kategorie „Inflow: Ready
to Assign“ werden weggelassen. Zwei gleichnamige Kategorien in zwei Gruppen bekommen ihre Gruppe in den Namen.
Eine Erstattung, die größer ist als die Ausgaben des Monats, macht „Diesen Monat ausgegeben“ negativ. Der Monat
ist der der Zeitzone von Gladys. Bei leerer Budget-Einstellung bleibt das beim ersten Lesen gewählte Budget das
verfolgte, auch wenn du danach ein anderes in YNAB bearbeitest. Die Kategoriegruppen schränken nur ein, was der
Tab „Entdecken“ anbietet: eine bereits hinzugefügte Kategorie bleibt verfolgt.

Um gewarnt zu werden, wenn ein Kontostand unter eine Schwelle fällt, nutze den Standard-Auslöser von Gladys
**„Gerätezustand ändert sich“** auf dem **Kontostand** des Kontos, mit der Bedingung „kleiner“: dafür braucht es
keinen Auslöser der Integration.

## Dashboard-Widget

**YNAB-Übersicht** zeigt „Bereit zum Zuweisen“ (grün, wenn Geld zuzuweisen ist, rot, wenn negativ), die zu
Gladys hinzugefügten Konten mit ihrem Stand (rot, wenn negativ), dann die hinzugefügten Kategorien (höchstens 8) mit dem diesen Monat Ausgegebenen und dem Verfügbaren: rot, wenn überzogen, orange bei null, grün darüber.
Tippe auf eine Kategorie, um das Zugewiesene zu sehen. Die Fußzeile nennt die Zeit der letzten Lesung. Drei
Einstellungen blenden „Bereit zum Zuweisen“, die Konten oder die Kategorien aus. Die Namen sind die in Gladys
vergebenen.

## Szenen-Auslöser

- **YNAB: Kategorie überzogen**: der verfügbare Betrag einer zu Gladys hinzugefügten Kategorie fällt unter null.
  Er löst bei jedem Überziehen einmal aus; wieder gedeckt, kann er erneut auslösen. Variablen: Name der
  Kategorie, Verfügbar, diesen Monat ausgegeben, Währung und ein fertiger Satz.
- **YNAB: Bereit zum Zuweisen negativ**: „Bereit zum Zuweisen“ des Budgets fällt unter null (das Budget-Gerät
  muss hinzugefügt sein). Variablen: Bereit zum Zuweisen, Währung und ein Satz.

Eine Kategorie, die beim ersten Lesen schon überzogen ist, ist der Ausgangspunkt und löst nichts aus. Das
Gesehene wird in den Daten der Integration gespeichert: ein Neustart löst nichts doppelt aus.

## Szenen-Aktionen

- **YNAB: Kontostände lesen**: der Stand jedes hinzugefügten Kontos, in einem Satz. Ausgaben: `text`, `count`,
  `total`.
- **YNAB: Kategorien lesen**: „Bereit zum Zuweisen“, dann Verfügbares und Ausgegebenes jeder hinzugefügten
  Kategorie. Ausgaben: `text`, `count`, `overspent_count`, `ready_to_assign`.

Eine Aktion liest YNAB neu, wenn die letzte Lesung älter als das Aktualisierungsintervall ist. Solange YNAB
nicht antwortet, nennt sie die zuletzt gelesenen Werte.

## Szenen-Beispiele

- **Überzugs-Warnung**: Auslöser „Kategorie überzogen“ auf der Lebensmittel-Kategorie; Aktion: eine Nachricht
  mit `{{triggerEvent.data.text}}` senden.
- **Geld zuzuweisen**: Auslöser „Bereit zum Zuweisen negativ“; Aktion: die Familie über Telegram benachrichtigen.
- **Sonntagabend-Überblick**: jeden Sonntag um 19 Uhr Aktion „Kategorien lesen“, dann `{{output.text}}` vom
  Lautsprecher im Wohnzimmer vorlesen lassen.

## Datenschutz und Daten

- Die Integration liest YNAB und schreibt nie hinein.
- Das Token wird von Gladys wie jede geheime Einstellung gespeichert, nur an `api.ynab.com` gesendet und nie in
  die Protokolle geschrieben.
- Die Protokolle enthalten nie einen Betrag oder Namen von Budget, Konto oder Kategorie, auch nicht im
  Debug-Level: nur Anzahlen und Kennungen.
- Konto- und Kategorienamen werden Gerätenamen, die du umbenennen kannst. Notizen und Buchungen werden nie
  gelesen.
- Das Datenvolumen der Integration speichert nur, welche Kategorien überzogen waren (Kennungen, kein Betrag).
- YNAB erlaubt 200 Anfragen pro Stunde und Token. Eine Lesung kostet zwei Anfragen (Konten, Monat), die Liste
  der Budgets wird alle 6 Stunden gelesen: 8 bis 9 Anfragen pro Stunde bei 15 Minuten. Die Konten werden als
  Delta gelesen: nur, was sich seit der letzten Lesung geändert hat.

## Fehlerbehebung

| Meldung                                      | Was tun                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------- |
| YNAB lehnt das Token ab                      | Das Token wurde widerrufen oder unvollständig kopiert: erstelle ein neues             |
| YNAB verweigert den Zugriff                  | Dein Abo oder deine Testphase ist abgelaufen: verlängere es in YNAB                   |
| Kein YNAB-Budget trägt den angegebenen Namen | Prüfe den Namen des Budgets in YNAB oder lass die Einstellung leer                    |
| YNAB begrenzt die Anfragen dieses Tokens     | Eine andere App nutzt dasselbe Token stark: die Integration wartet und liest dann neu |
| YNAB antwortet nicht                         | Prüfe den Internetzugang von Gladys; die Statusseite von YNAB meldet Störungen        |
| Ein Gerät hat keinen Wert                    | Füge es im Tab „Entdecken“ hinzu: nur die hinzugefügten Geräte werden verfolgt        |

Die Protokolle der Integration (Integrationen → YNAB → Protokolle) zeigen, was passiert ist; setze
`LOG_LEVEL=debug` für mehr Details.

## Grenzen

- Nur lesend: aus Gladys kann keine Buchung angelegt werden.
- Ein Budget zur Zeit (eine Installation der Integration).
- Die Werte folgen dem Aktualisierungsintervall: eine Buchung erscheint bei der nächsten Lesung in Gladys.
- Ohne YNAB-Konto entwickelt: Rückmeldungen willkommen. Der Client folgt der OpenAPI-Spezifikation der YNAB-API
  (Version 1.95), und eine echte Anfrage mit falschem Token wurde gegen `api.ynab.com` geprüft.
