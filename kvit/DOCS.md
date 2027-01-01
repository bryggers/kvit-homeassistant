# Kvit in Home Assistant OS

Kvit zeigt Dokumente, offene Rechnungen und Fristen aus Paperless-ngx. Du brauchst ein laufendes Paperless-ngx ab Version 3.1. Die Datenbank für Kvit ist dabei.

Über HTTP gehen Passwörter, Token und Dokumente unverschlüsselt durchs Netz. Verwende für Paperless und Home Assistant möglichst HTTPS. Sind fremde Geräte im Netz, richte auch für Kvit vor der Anmeldung [HTTPS](#https-und-mitteilungen) ein.

## Paperless auf demselben Gerät

Wenn du Paperless schon separat betreibst, gehe direkt zu [Paperless verbinden](#paperless-verbinden).

1. Öffne [Paperless-ngx von Benoit Anastay in Home Assistant](https://my.home-assistant.io/redirect/supervisor_addon/?addon=ca5234a0_paperless-ngx&repository_url=https%3A%2F%2Fgithub.com%2FBenoitAnastay%2Fhome-assistant-addons-repository). Alternativ wähle unter **Einstellungen › Apps › App installieren** im Menü **Repositorys › Hinzufügen**. Gib `https://github.com/BenoitAnastay/home-assistant-addons-repository` ein.
2. Installiere **Paperless-ngx**. Trage unter **Konfiguration › Main Language** für deutsche und englische Scans `deu+eng` ein. Speichere die Einstellung.
3. Starte Paperless und tippe auf **Benutzeroberfläche öffnen**. Lege das erste Konto an. Es hat Adminrechte. Landest du danach auf der Übersicht von Home Assistant, öffne Paperless erneut.

Lass den Netzwerkport von Paperless ausgeschaltet. Kvit erkennt die App auf demselben Gerät. Du kannst Kvit auch zuerst starten. Fehlt Paperless, zeigt Kvit den Installationslink. Während Paperless startet, wartet Kvit und geht von selbst weiter.

## Paperless verbinden

1. Öffne in Home Assistant als Administrator **Einstellungen › Apps › Kvit › Info**. Lass **Beim Systemstart starten** an und tippe auf **Starten**. Die Paperless-App auf demselben Gerät erkennt Kvit von selbst.
2. Tippe auf **Benutzeroberfläche öffnen**. Melde dich mit dem ersten Paperless-Konto oder einem anderen Konto mit **Superuser** an. Verwende dafür die Zugangsdaten von Paperless. Kvit speichert dein Adminpasswort nicht.
3. Bestätige, dass Kvit ein Lesekonto anlegen und ihm alle Belege freigeben darf. Tippe auf **Paperless verbinden**. Falls du einen zweiten Faktor verwendest, gib den aktuellen Code aus der Authenticator-App ein und bestätige erneut.
4. Tippe auf **Kvit öffnen**. Melde dich mit deinem persönlichen Paperless-Konto an. Speichere diese Adresse als Lesezeichen. So öffnest du Kvit beim nächsten Mal direkt.

Kvit legt **kvit-dienst** an und holt den API-Token selbst. Nur für die Einrichtung braucht Kvit eine Anmeldung als Administrator. Den Token des Dienstkontos speichert Kvit im privaten App-Ordner. Schütze die Sicherungen. Mit diesem Token kann man auch persönliche Dokumente lesen.

Das Dienstkonto hat in Paperless nur Leserechte. Kvit ergänzt bei allen vorhandenen Dokumenten das Recht **Anzeigen** für dieses Konto. Eigentümer und bisherige Freigaben bleiben erhalten. Für neue Dokumente legt Kvit den Workflow **Kvit liest neue Dokumente** an. Das Konto darf weder Dokumente ändern oder löschen noch andere Benutzer verwalten.

Bei der Freigabe setzt Paperless das Änderungsdatum jedes betroffenen Dokuments neu. Sind Workflows für Änderungen aktiv, fragt Kvit vorab nach. Prüfe unter **Workflows**, ob dadurch zum Beispiel E-Mails verschickt würden. Pausiere solche Workflows vor dem Verbinden und aktiviere sie erst wieder, wenn Paperless die Freigaben verarbeitet hat.

**Bei einer lokalen Testinstallation** führt Home Assistant die App aus dem Repository als zweite Installation mit eigenen Daten. Sichere die lokale App und Paperless vor dem Wechsel. Starte beide Installationen nicht gleichzeitig. Ein Wechsel der Quelle überträgt weder die Haken noch den gespeicherten Token.

**Wenn du ein lokales Testpaket mit automatischem Vollzugriff am selben Ort aktualisierst**, öffne Kvit nach dem Update über Home Assistant. Melde dich einmal als Paperless-Administrator an und bestätige den Wechsel. Bis dahin behält das bisherige Konto seine Rechte in Paperless. Kvit wartet mit dem Abgleich. Nach der Zustimmung beschränkt es dasselbe Konto auf Leserechte. Manuell eingetragene Konten bleiben unverändert.

**Nur lesen** ist anfangs eingeschaltet. Was du abhakst, bleibt in Kvit. Soll Kvit Belege ändern, trage zuerst unter **Konfiguration** den Token eines eigenen Kontos mit den nötigen Schreibrechten ein. Schalte dann **Nur lesen** aus, speichere und starte Kvit neu. Das automatische Konto behält seine Leserechte. Frühere Änderungen trägt Kvit nicht nach.

Für den Alltag genügt ein persönliches Konto mit Leserechten. Prüfe in Paperless unter **Benutzer & Gruppen › Berechtigungen** die Spalte **Anzeigen** bei **Document** und **UISettings**. Die Rechte können auch aus einer Gruppe kommen. Unter **Ablage** findest du ältere Belege. Unter **Neu** erscheinen beim ersten Start nur Dokumente mit einem **Posteingangs-Tag** aus Paperless.

## Eigene Adresse oder vorhandener Token

Öffne in Home Assistant **Einstellungen › Apps › Kvit › Konfiguration** und blende die ungenutzten optionalen Einstellungen ein.

- Läuft Paperless separat oder verlangt die App HTTPS, trage unter **Adresse von Paperless** die erreichbare Adresse ein, etwa `https://papier.example.org`. Bei `localhost` würde Kvit sich selbst fragen. Mit HTTPS kannst du das Konto wie oben einrichten. Für eine externe HTTP-Adresse verlangt Kvit einen Token.
- Hast du schon ein Dienstkonto, trage dessen **API-Token von Paperless** ein. Dann legt Kvit kein Konto an. Auch bei Anmeldung nur über einen externen Anbieter kannst du diesen Weg nutzen.
- Den Token findest du in Paperless mit dem Dienstkonto unter **Benutzermenü › Mein Profil › API-Authentifizierungstoken**. Ist das Feld leer, tippe auf den runden Pfeil und bestätige mit **Ja**. Ein neu erzeugter Token ersetzt den bisherigen.

Speichere und starte Kvit neu. Manuell eingetragene Werte haben Vorrang. Den automatisch gespeicherten Token nutzt Kvit nur für die ursprüngliche Adresse. Beim Umzug auf eine neue Adresse trage dort auch den zugehörigen Token ein. Bleib beim selben Archiv. Für ein anderes Archiv brauchst du eine eigene Installation.

## Ein Dokument öffnen

Ohne freigegebenen Paperless-Port öffnet **Original** die hochgeladene Datei über deine Kvit-Anmeldung. Bei einem Scan kann sie sich von der durchsuchbaren Vorschau unterscheiden. Kvit erstellt keinen öffentlichen Freigabelink.

Zum Bearbeiten in Paperless brauchst du eine Adresse, die dein Browser erreicht. Hast du schon eine, kannst du sie in Kvit als Administrator unter **Einstellungen › Verbindungen › Paperless › Im Browser** eintragen. Kopiere dafür keine Adresse aus der Seitenleiste von Home Assistant. Sie führt zur Startseite von Paperless.

Im vertrauten Heimnetz kannst du dafür auch in Home Assistant **Apps › Paperless-ngx › Konfiguration › Netzwerk › Deaktivierte Ports einblenden** wählen. Trage bei **80/tcp** einen freien Port ein, etwa `8000`. Speichere und bestätige den Neustart. **Gib den Port nicht im Router frei.** Bei HTTP läuft auch die Paperless-Anmeldung unverschlüsselt durchs Netz.

Öffne Kvit über die lokale IP-Adresse oder einen Namen wie `homeassistant.local`. Nach etwa einer Minute öffnet **Paperless** am Beleg direkt die passende Dokumentansicht. Melde dich dort bei Bedarf mit deinem persönlichen Konto an. Hinter einem Proxy bleibt es ohne eigene Browseradresse bei **Original**.

## Sensoren und Kalender in Home Assistant

Die [Kvit-Integration](https://github.com/bryggers/kvit-homeassistant#integration) zeigt offene Rechnungen, Antworten und Fristen gemeinsamer Belege. Der Paperless-Token bleibt bei Kvit. [Installiere Kvit im Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=bryggers&repository=kvit-homeassistant&category=integration).

1. Öffne in Home Assistant **Einstellungen › Geräte & Dienste › Integration hinzufügen › Kvit**. Gib die direkte Adresse von Kvit ein, lass das Schlüsselfeld leer und tippe auf **Weiter**.
2. Öffne den Link und melde dich in Kvit als Paperless-Superuser an. Vergleiche die sechsstellige Zahl mit der in Home Assistant. Sie gilt fünf Minuten. Tippe nur bei gleicher Zahl auf **Erlauben**.
3. Gehe zurück zu Home Assistant und tippe auf **Weiter**. Wartet Kvit auf Paperless, versuche es nach einer Minute im selben Dialog erneut.

Hast du schon einen Kvit-Schlüssel, kannst du ihn direkt mit der Adresse eingeben. Unter **Einstellungen › Verbindungen › Home Assistant** in Kvit kannst du die Freigabe widerrufen oder unter **Mit Schlüssel verbinden** einen Schlüssel erstellen. Beim Bestätigen und später in den Einstellungen kannst du **Summen je Währung teilen** einschalten. Anfangs ist der Schalter aus. Bei nur einer Rechnung ist deren Betrag erkennbar. Home Assistant kann frühere Werte im Verlauf behalten.

Die Sensoren zeigen, was heute, morgen oder in den nächsten sieben Tagen fällig ist. Die sieben Tage beginnen heute. Für heute und für überfällige Aufgaben gibt es getrennte Zähler für Rechnungen und Antworten. Frag Assist zum Beispiel „Was ist bei Kvit offen?“ oder „Wann ist die nächste Frist in Kvit?“.

Bei einer Störung geht **Bestätigter Datenstand** aus. Der letzte erfolgreiche Abgleich bleibt ablesbar. Die Aufgabenzähler sind dann nicht verfügbar. Nach einem Widerruf kannst du in Home Assistant bei der erneuten Anmeldung das Schlüsselfeld leer lassen und die neue Zahl bestätigen.

## Styr verbinden

Melde dich in Kvit mit einem persönlichen Konto an, das in Paperless **Superuser** ist. Ein normales Konto kann Belege lesen, aber keine Verbindung zu Styr einrichten. Zeigt Kvit unter **Einstellungen › Gefunden** den Eintrag **Styr**, tippe auf **Verbinden**. Öffne Styr. Steht dort dieselbe Zahl, tippe auf **Erlauben**.

Fehlt Styr unter **Gefunden**, öffne die Einstellungen in Kvit erneut, sobald beide Apps laufen.

## Kassenbons automatisch erkennen

[Verbinde Styr](#styr-verbinden). In der Voreinstellung **Paperless** liest Kvit den von Paperless erkannten Text lokal und ohne KI. Beim Update bleibt deine bisherige Auswahl erhalten, auch **Aus**.

Lade den Bon wie gewohnt in Paperless hoch. Warte den nächsten Abgleich ab und öffne den Bon in Kvit. Prüfe unter **Für den Vorrat** Mengen und Zuordnung. Tippe auf **Einräumen**. Styr merkt sich deine Zuordnung für denselben Laden und denselben Aufdruck. Schon erfasste Mengen berücksichtigt es beim Einräumen. Mit **Einräumen zurücknehmen** machst du die Buchung rückgängig. Das Einräumen funktioniert auch im Modus **Nur lesen**.

Kvit prüft automatisch einseitige Scans ohne Dokumenttyp oder mit einem Belegtyp wie **Kassenbon** oder **Quittung**. Kvit vergleicht die Summe der Preise mit dem Endbetrag. Fehlen die Artikel, prüfe den Text in Paperless und berichtige ihn bei Bedarf. Öffne den Bon in Kvit und tippe auf **Artikel lesen**. Prüfe vor einer Bildfreigabe alle Seiten. Hat Paperless dem Bon einen anderen Typ wie **Rechnung** gegeben, ändere ihn dort auf **Kassenbon** und warte den Abgleich ab.

### Bilder bei unklarem Text freigeben

Kvit prüft auch mit KI zuerst den Paperless-Text. Mit der Auswahl eines KI-Anbieters erlaubst du Kvit, bei unklarem Text Bilder möglicher Kassenbons, ihre Titel und die Lebensmittelnamen aus Styr an diesen Anbieter zu senden. Das gilt für neue Belege und die letzten sieben Tage, auch für persönliche Belege. Kvit kann einen Beleg verwechseln. Je nach Anbieter können Kosten entstehen.

1. Öffne in Home Assistant **Einstellungen › Apps › Kvit › Konfiguration**. Wähle unter **Kassenbons automatisch erkennen** deinen Anbieter und blende die ungenutzten optionalen Einstellungen ein.
   - **Eigener Server** hält die Bilder im Haus, wenn du ihn dort betreibst. Trage unter **Adresse für Kassenbons** die vom Gerät erreichbare Adresse einer OpenAI-kompatiblen Chat-Completions-Schnittstelle ein, etwa `http://ollama:11434/v1`. Verwende HTTP nur im vertrauenswürdigen Heimnetz. Trage den Namen des installierten Bildmodells ein, falls er von `qwen3-vl:8b` abweicht. Den eigenen API-Schlüssel brauchst du nur, wenn der Server ihn verlangt.
   - Für **Claude** oder **OpenAI** trägst du den API-Schlüssel des gewählten Anbieters ein. Ein Chat-Abo allein genügt nicht. Lass **Modell für Kassenbons** für die Voreinstellung leer. Leere das Feld auch, wenn du den Anbieter wechselst.
2. Speichere und starte Kvit neu. Fehlt eine nötige Angabe oder stimmt das Format nicht, liest Kvit nur den Paperless-Text. Im Reiter **Protokoll** steht, welche Angabe du prüfen musst. Lehnt ein Anbieter den Schlüssel ab, siehst du die Störung in Kvit unter **Einstellungen**.

Wähle **Paperless**, wenn Kvit nur Text lesen soll, oder **Aus**, wenn du die Erkennung abschalten willst. Speichere und starte Kvit neu. Gespeicherte Schlüssel kannst du in der Konfiguration löschen.

## HTTPS und Mitteilungen

Der Knopf öffnet Kvit im Heimnetz in einem eigenen Tab. Verwendest du Home Assistant von unterwegs, funktioniert die lokale Adresse dort nur über eine Verbindung ins Heimnetz. **Gib Port 3400 nicht im Router frei.**

Für Mitteilungen braucht dein Handy eine eigene HTTPS-Adresse für Kvit. Die HTTPS-Adresse von Home Assistant gilt nur für Home Assistant.

1. Richte auf deinem Reverse-Proxy einen Namen mit gültigem Zertifikat ein, etwa `kvit.example.org`. Der Name muss im Heimnetz auf den Proxy zeigen. Für ein Zertifikat ohne offenen Router-Port eignet sich die [DNS-Prüfung mit Caddy](https://caddyserver.com/docs/automatic-https#dns-challenge).
2. Leite den Namen an den Rechner mit Home Assistant weiter. Ersetze in diesem Beispiel für Caddy die Adresse und den Namen durch deine eigenen.

   ```
   kvit.example.org {
       reverse_proxy 192.168.1.20:3400
   }
   ```

3. Der Proxy muss den Hostnamen erhalten und `X-Forwarded-Proto` und `X-Forwarded-For` setzen. Caddy macht das selbst. Beschränke den Port im Netz möglichst auf den Proxy. Lass für Fotos und PDFs Uploads bis 64 MB zu. Öffne in der App-Konfiguration die ungenutzten optionalen Einstellungen. Trage unter **Feste Adresse von Kvit** die Adresse ein, etwa `https://kvit.example.org`. Speichere und starte die App neu.
4. Öffne die HTTPS-Adresse am Handy. Auf dem iPhone wähle in Safari **Teilen › Zum Home-Bildschirm** und öffne Kvit über das neue Symbol. Schalte in den Einstellungen von Kvit **Mitteilungen** ein und tippe auf **Probe senden**.

## Sicherung und Wiederherstellung

Wähle unter **Einstellungen › System › Backups** die App **Kvit** mit aus. Das Backup enthält ihre Einstellungen, den Paperless-Zugang, die Datenbank und die Schlüssel für Mitteilungen.

- Läuft auch Paperless auf diesem Gerät, wähle **Paperless-ngx** und **Share-Ordner** mit aus. Ohne den Share-Ordner fehlen die Originaldokumente. Stelle beide Apps und den Ordner aus demselben Backup wieder her. Dabei setzt Home Assistant auch andere Dateien im Share-Ordner auf diesen Stand zurück.
- Läuft Paperless separat, sichere dort die Datenbank und die Dokumente.

Bewahre das Backup verschlüsselt auf und lege den Notfallschlüssel getrennt ab.

Wenn eine App nach der Wiederherstellung gestoppt ist, tippe unter **Info** auf **Starten**. Bei einer Sicherung im laufenden Betrieb lädt Kvit zuerst die Datenbank aus der Sicherung. Das kann einige Minuten dauern. Melde dich danach neu an. Prüfe bei einer neuen Adresse auch die Mitteilungen.

## Wenn etwas nicht klappt

- **„kvit-dienst“ gibt es schon.** Kvit übernimmt kein fremdes Konto mit diesem Namen. Prüfe unter **Benutzer & Gruppen**, wem das Konto gehört. Gehört es zu deinem Archiv, kannst du den [vorhandenen Token eintragen](#eigene-adresse-oder-vorhandener-token).
- **Die Verbindung wurde unterbrochen.** Öffne Kvit erneut über Home Assistant und melde dich zur Einrichtung noch einmal an. Hat Paperless das Konto schon bestätigt, setzt Kvit die Einrichtung fort. Bis zur Prüfung des Tokens liegt das zufällig erzeugte Dienstpasswort im privaten App-Ordner. Dann ersetzt der Token das Passwort.
- **Das Einrichtungsformular fehlt.** Öffne die App als Administrator über Home Assistant. Am normalen Kvit-Port ist das Formular gesperrt. Ist Kvit schon verbunden, erscheint **Kvit öffnen**.
- **Die App startet nicht.** Öffne den Reiter **Protokoll**. Prüfe die Angaben unter **Konfiguration**. Ist der Port belegt, wähle unter **Netzwerk** einen freien Port und passe gegebenenfalls das Ziel im Proxy an.
- **Die Seite öffnet sich nicht.** Probiere im Heimnetz die IP-Adresse deines Home-Assistant-Rechners mit Port 3400, etwa `http://192.168.1.20:3400`. Bei einer falschen Weiterleitung leere das Feld **Feste Adresse von Kvit** und starte die App neu.
- **Die Anmeldung scheitert oder die Ablage bleibt leer.** Prüfe zuerst, ob du dich direkt in Paperless anmelden kannst. Prüfe dann, ob das Dienstkonto noch aktiv ist und die nötigen Rechte hat. Wurde der Token ersetzt, trage den neuen Token in der Konfiguration ein. Eine zusätzliche Anmeldeseite vor Paperless kann die Verbindung blockieren.
- **„Paperless antwortet nicht“ nach dem Start.** Paperless kann länger brauchen als Kvit. Warte etwa eine Minute. Kvit verbindet sich von selbst. Bleibt die Meldung, öffne Paperless direkt und prüfe das Protokoll der App. Nutzt du eine andere Paperless-App oder HTTPS, trage die erreichbare Adresse in Kvit ein.
- **Neue Belege fehlen.** Prüfe in Paperless unter **Workflows**, ob **Kvit liest neue Dokumente** aktiv ist. Der Workflow gibt beim Hinzufügen dem Benutzer **kvit-dienst** das Recht **Anzeigen**. Für bereits vorhandene Belege kannst du die Freigabe am Dokument unter **Berechtigungen** ergänzen.
- **Ein Beleg fehlt.** Öffne in Paperless beim Dokument **Berechtigungen** und prüfe den Eigentümer. Kvit zeigt dir eigene Dokumente und solche ohne Eigentümer. Eine Freigabe über **Anzeigen** bei einem fremden Dokument genügt in Kvit nicht. Dokumente ohne Eigentümer sehen alle. Warte nach einer Änderung etwa eine Minute.
- **Die Wiederherstellung bricht ab.** Prüfe den freien Speicher und versuche es erneut. Bei einer beschädigten Sicherung wähle eine ältere.

## Freigaben entziehen

Bei einem Beleg mit Eigentümer kannst du in Paperless unter **Berechtigungen** das Recht **Anzeigen** für **kvit-dienst** entfernen. Sind auch keine weiteren Freigaben für dieses Konto wirksam, blendet Kvit den Beleg beim nächsten erfolgreichen Abgleich aus. Gibst du ihn wieder frei, bleiben die Haken erhalten. Bearbeitest du den Beleg, setzt der Workflow die Freigabe nicht erneut. Dokumente ohne Eigentümer kann jedes Konto mit dem allgemeinen Leserecht für Dokumente sehen.

Willst du den Zugriff auf das ganze Archiv beenden, deaktiviere in Paperless das Konto **kvit-dienst** und den Workflow **Kvit liest neue Dokumente**. Das gilt auch, wenn du Kvit deinstallierst.
