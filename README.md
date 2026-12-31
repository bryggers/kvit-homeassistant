# Kvit für Home Assistant

[Kvit](https://github.com/bryggers/kvit) erinnert dich an offene Rechnungen und Fristen in Paperless-ngx. Du brauchst Home Assistant OS und Paperless-ngx ab 3.1. Du kannst [Paperless als Community-App auf demselben Gerät installieren](kvit/DOCS.md#paperless-auf-demselben-gerät).

So installierst du das lokale Testpaket:

1. Öffne **Einstellungen › Apps › App installieren**. Installiere **Samba share**, falls die App fehlt. Lege unter **Konfiguration** ein eigenes Passwort fest. Für diesen Schritt genügt unter **Enabled Shares** die Freigabe `local_apps`. Speichere und tippe unter **Info** auf **Starten**.
2. Öffne am Computer im Heimnetz die Freigabe. Unter Windows gib im Explorer `\\homeassistant.local\local_apps` ein. Auf dem Mac wähle im Finder **Gehe zu › Mit Server verbinden** und gib `smb://homeassistant.local/local_apps` ein. Falls der Name nicht funktioniert, ersetze `homeassistant.local` durch die IP-Adresse von Home Assistant. Melde dich mit den Zugangsdaten von Samba share an.
3. Entpacke das Testpaket. Kopiere den Ordner `kvit` in die Freigabe. Die Datei `config.yaml` liegt direkt in diesem Ordner. Wenn du Samba share nur dafür brauchst, kannst du die App jetzt stoppen.
4. Öffne wieder **Einstellungen › Apps › App installieren**. Wähle im Menü **Nach Updates suchen**. Tippe unter **Local apps** auf **Kvit**, dann auf **Installieren**. Home Assistant baut die App auf deinem Gerät. Das kann einige Minuten dauern.

Für die Verbindung brauchst du einen API-Token aus dem Profil eines eigenen Paperless-Kontos für Kvit. Für deine persönliche Anmeldung genügen unter **Benutzer & Gruppen** die Rechte **Anzeigen** bei **Document** und **UISettings**.

Trage unter **Konfiguration** die Adresse von Paperless und den API-Token ein. Lass **Nur lesen** zunächst an. Tippe auf **Speichern**, dann auf **Info › Starten**. Wähle **Benutzeroberfläche öffnen** und melde dich mit deinem Paperless-Konto an.

[Schritt für Schritt von der Einrichtung bis zur ersten Mitteilung](kvit/DOCS.md)

## Lokal testen

Der App-Test braucht Node.js 26, PostgreSQL 18 mit Server und Kommandozeilenprogrammen im Suchpfad sowie den gebauten [Server 0.8.5](https://github.com/bryggers/kvit/tree/v0.8.5/app) mit seinen Abhängigkeiten. Führe `node --test tests/app.mjs` als normaler Benutzer aus. Standardmäßig liegt der Server unter `../kvit/app`. Mit `APP_DIR` kannst du einen anderen absoluten Pfad angeben. Der Test legt eine eigene Datenbank im temporären Verzeichnis an. Paperless spielt ein lokaler Testserver.

## Lizenz

[AGPL-3.0-or-later](LICENSE). Das Symbol stammt aus [Kvit](https://github.com/bryggers/kvit/blob/main/docs/lizenzen.md).
