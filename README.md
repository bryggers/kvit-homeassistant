# Kvit für Home Assistant

[Kvit](https://github.com/bryggers/kvit) erinnert dich an offene Rechnungen und Fristen in Paperless-ngx. Du brauchst Home Assistant OS und Paperless-ngx ab 3.1. Du kannst [Paperless als Community-App auf demselben Gerät installieren](kvit/DOCS.md#paperless-auf-demselben-gerät).

## In Home Assistant installieren

[![Kvit in Home Assistant öffnen](https://my.home-assistant.io/badges/supervisor_addon.svg)](https://my.home-assistant.io/redirect/supervisor_addon/?addon=8a37b347_kvit&repository_url=https%3A%2F%2Fgithub.com%2Fbryggers%2Fkvit-homeassistant)

1. Öffne den Link als Administrator von Home Assistant und bestätige die Adresse deines Geräts.
2. Füge das Repository hinzu und tippe bei **Kvit** auf **Installieren**. Home Assistant baut die App auf deinem Gerät. Das kann einige Minuten dauern.

Falls der Link nicht funktioniert, öffne **Einstellungen › Apps › App installieren**. Wähle im Menü **Repositorys › Hinzufügen** und trage `https://github.com/bryggers/kvit-homeassistant` ein. Suche anschließend nach **Kvit** und tippe auf **Installieren**.

## Paperless verbinden

1. Starte Kvit ohne Eingaben. Öffne in Home Assistant als Administrator **Apps › Kvit › Benutzeroberfläche öffnen**. Kvit erkennt die Paperless-App auf demselben Gerät.
2. Melde dich dort einmal mit deinem Paperless-Administratorkonto an. Bestätige, dass Kvit ein Lesekonto anlegen und ihm vorhandene und neue Belege freigeben darf. Tippe auf **Paperless verbinden**. Falls du einen zweiten Faktor verwendest, gib den aktuellen Code ein.
3. Tippe auf **Kvit öffnen** und melde dich mit deinem persönlichen Paperless-Konto an. Speichere die Adresse als Lesezeichen. „Nur lesen“ ist anfangs an.

Kvit holt den API-Token selbst. Dein Adminpasswort speichert Kvit nicht. Das Konto **kvit-dienst** darf alle Belege lesen, auch persönliche. Es kann keine Belege ändern oder löschen und keine Benutzer verwalten. Kvit ergänzt die Freigaben einmalig. Für neue Dokumente richtet es in Paperless den Workflow **Kvit liest neue Dokumente** ein.

Läuft Paperless separat oder hast du schon einen Token, nutze die [optionalen Einstellungen](kvit/DOCS.md#eigene-adresse-oder-vorhandener-token).

Du kannst Kvit auch vor Paperless starten. Kvit zeigt den Installationslink und wartet auf die App. Ohne freigegebenen Paperless-Port öffnest du den Beleg in Kvit über **Original**. [Dokumente direkt in Paperless bearbeiten](kvit/DOCS.md#ein-dokument-öffnen)

[Schritt für Schritt von der Einrichtung bis zur ersten Mitteilung](kvit/DOCS.md)

## Kassenbons mit Styr

[Verbinde Styr](kvit/DOCS.md#styr-verbinden). Kvit liest Kassenbons standardmäßig aus dem von Paperless erkannten Text, ohne KI. Du prüfst die Artikel und Mengen und tippst auf **Einräumen**. Styr speichert die Artikel, die du zuordnest und bestätigst. In den [Einstellungen zur Bonerkennung](kvit/DOCS.md#kassenbons-automatisch-erkennen) kannst du Bilder bei unvollständigem Text für einen KI-Anbieter freigeben oder die Erkennung abschalten.

## Lokal testen

Der App-Test braucht Node.js 26, PostgreSQL 18 mit Server und Kommandozeilenprogrammen im Suchpfad sowie den gebauten [Kvit-Server](https://github.com/bryggers/kvit) mit seinen Abhängigkeiten. Führe `node --test tests/*.mjs` als normaler Benutzer aus. Standardmäßig liegt der Server unter `../kvit/app`. Mit `APP_DIR` kannst du einen anderen absoluten Pfad angeben. Der Test legt eine eigene Datenbank im temporären Verzeichnis an. Paperless spielt ein lokaler Testserver.

Das Dockerfile nutzt das veröffentlichte Kvit-Image. Mit `node werkzeuge/paket.mjs /tmp/kvit-local 0.8.10-dev.1` erstellst du nach dem Build ein Testpaket aus dem lokalen Server und den Migrationen. Der Zielordner muss neu sein. Kopiere den Ordner `kvit` aus dem Paket über „Samba share“ nach `local_apps` und wähle im App-Store „Nach Updates suchen“. Eine lokale Testinstallation hat eigene Daten und wird durch die Installation aus dem Repository nicht aktualisiert.

## Lizenz

[AGPL-3.0-or-later](LICENSE). Das Symbol stammt aus [Kvit](https://github.com/bryggers/kvit/blob/main/docs/lizenzen.md).
