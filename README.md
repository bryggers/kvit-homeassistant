# Kvit für Home Assistant

[Kvit](https://github.com/bryggers/kvit) erinnert dich an offene Rechnungen und Fristen in Paperless-ngx. Du brauchst Home Assistant OS und ein laufendes Paperless-ngx ab 3.1.

[![Kvit in Home Assistant installieren](https://my.home-assistant.io/badges/supervisor_addon.svg)](https://my.home-assistant.io/redirect/supervisor_addon/?addon=8a37b347_kvit&repository_url=https%3A%2F%2Fgithub.com%2Fbryggers%2Fkvit-homeassistant)

Öffne alternativ **Einstellungen › Apps › App-Store**. Wähle im Menü **Repositorys**, füge `https://github.com/bryggers/kvit-homeassistant` hinzu und installiere **Kvit**. Home Assistant baut die App auf deinem Gerät. Das kann einige Minuten dauern.

Trage vor dem Start unter **Konfiguration** die Adresse von Paperless und den API-Token ein. Lass **Nur lesen** zunächst an. Starte Kvit, tippe auf **Weboberfläche öffnen** und melde dich mit deinem Paperless-Konto an.

[Schritt für Schritt von der Einrichtung bis zur ersten Mitteilung](kvit/DOCS.md)

## Lokal testen

Der App-Test braucht Node.js 26, PostgreSQL 18 mit Server und Kommandozeilenprogrammen im Suchpfad sowie den gebauten [Server 0.8.5](https://github.com/bryggers/kvit/tree/v0.8.5/app) mit seinen Abhängigkeiten. Führe `node --test tests/app.mjs` als normaler Benutzer aus. Standardmäßig liegt der Server unter `../kvit/app`. Mit `APP_DIR` kannst du einen anderen absoluten Pfad angeben. Der Test legt eine eigene Datenbank im temporären Verzeichnis an. Paperless spielt ein lokaler Testserver.

## Lizenz

[AGPL-3.0-or-later](LICENSE). Das Symbol stammt aus [Kvit](https://github.com/bryggers/kvit/blob/main/docs/lizenzen.md).
