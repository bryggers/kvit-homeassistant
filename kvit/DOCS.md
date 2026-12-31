# Kvit in Home Assistant OS

Kvit zeigt Dokumente, offene Rechnungen und Fristen aus Paperless-ngx. Du brauchst ein laufendes Paperless-ngx ab Version 3.1. Die Datenbank für Kvit ist dabei.

Über HTTP gehen Passwörter, Token und Dokumente unverschlüsselt durchs Netz. Verwende für Paperless und Home Assistant möglichst HTTPS. Sind fremde Geräte im Netz, richte auch für Kvit vor der Anmeldung [HTTPS](#https-und-mitteilungen) ein.

## Paperless verbinden

1. Öffne in Paperless **Benutzer & Gruppen › Benutzer hinzufügen**. Richte ein eigenes Konto für Kvit ein. Mit **Superuser** kann Kvit auch Dokumente mit Eigentümer lesen. Verwende dieses Konto nur für die Verbindung.
2. Melde dich mit diesem Konto in Paperless an. Öffne oben rechts **Benutzermenü › Mein Profil**. Ist **API-Authentifizierungstoken** leer, tippe auf den runden Pfeil daneben und bestätige mit **Ja**. Kopiere den Token. Wer ihn hat, darf alles, was dieses Konto darf. Erzeuge für einen vorhandenen Token nur dann einen neuen, wenn der alte ungültig werden soll.
3. Prüfe dein persönliches Konto. Öffne in Paperless **Benutzer & Gruppen** und wähle deinen Benutzernamen. Unter **Berechtigungen** brauchst du in der Spalte **Anzeigen** einen Haken bei **Document** und bei **UISettings**. Die Rechte können auch aus einer Gruppe kommen. Für diese Anmeldung brauchst du keine Adminrechte.
4. Öffne in Home Assistant **Einstellungen › Apps › Kvit › Konfiguration**. Trage die Adresse von Paperless ein, etwa `https://papier.example.org`, und füge den Token ein. Nimm eine Adresse, die Home Assistant erreicht. Bei `localhost` würde Kvit sich selbst fragen.
5. Lass **Nur lesen** zum Ausprobieren an. Tippe auf **Speichern** und wechsle zu **Info**. Lass **Beim Systemstart starten** an und tippe auf **Starten**.
6. Tippe auf **Benutzeroberfläche öffnen** und melde dich mit deinem persönlichen Paperless-Konto an. Unter **Ablage** findest du auch ältere Belege. Unter **Neu** erscheinen beim ersten Start nur Dokumente mit einem **Posteingangs-Tag** aus Paperless.

Mit **Nur lesen** kannst du Belege in Kvit abhaken. Paperless bleibt unverändert. Soll Kvit künftig auch dort Daten ändern, schalte **Nur lesen** in Home Assistant aus, speichere und starte die App neu. Frühere Änderungen trägt Kvit nicht nach.

Wenn der Token abläuft oder sich die Adresse ändert, aktualisiere beides in der Konfiguration und starte Kvit neu. Bleib beim selben Archiv. Für ein anderes Archiv brauchst du eine eigene Installation.

## Styr verbinden

Melde dich in Kvit mit einem persönlichen Konto an, das in Paperless **Superuser** ist. Ein normales Konto kann Belege lesen, aber keine Verbindung zu Styr einrichten. Zeigt Kvit unter **Einstellungen › Gefunden** den Eintrag **Styr**, tippe auf **Verbinden**. Öffne Styr. Steht dort dieselbe Zahl, tippe auf **Erlauben**.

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

Wähle unter **Einstellungen › System › Sicherungen** die App **Kvit** mit aus. Die Sicherung enthält die Einstellungen, die Datenbank und die Schlüssel für Mitteilungen. Sichere Paperless samt Originaldokumenten getrennt. Bewahre die Sicherung verschlüsselt auf und lege den Notfallschlüssel getrennt ab.

Stelle die App über dieselbe Seite wieder her. Wenn sie danach noch gestoppt ist, tippe unter **Info** auf **Starten**. Bei einer Sicherung im laufenden Betrieb lädt Kvit zuerst die Datenbank aus der Sicherung. Das kann einige Minuten dauern. Melde dich danach neu an. Prüfe bei einer neuen Adresse auch die Mitteilungen.

## Wenn etwas nicht klappt

- **Die App startet nicht.** Öffne den Reiter **Protokoll**. Prüfe die Angaben unter **Konfiguration**. Ist der Port belegt, wähle unter **Netzwerk** einen freien Port und passe gegebenenfalls das Ziel im Proxy an.
- **Die Seite öffnet sich nicht.** Probiere im Heimnetz die IP-Adresse deines Home-Assistant-Rechners mit Port 3400, etwa `http://192.168.1.20:3400`. Bei einer falschen Weiterleitung leere das Feld **Feste Adresse von Kvit** und starte die App neu.
- **Die Anmeldung scheitert oder die Ablage bleibt leer.** Prüfe zuerst, ob du dich direkt in Paperless anmelden kannst. Prüfe dann den Token und die Rechte des Kvit-Kontos. Eine zusätzliche Anmeldeseite vor Paperless kann die Verbindung blockieren.
- **Die Wiederherstellung bricht ab.** Prüfe den freien Speicher und versuche es erneut. Bei einer beschädigten Sicherung wähle eine ältere.
