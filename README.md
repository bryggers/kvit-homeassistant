# Kvit für Home Assistant

[Kvit](https://github.com/bryggers/kvit) erinnert dich an offene Rechnungen und Fristen in Paperless-ngx. Die App startet Kvit auf Home Assistant OS. Mit der [Integration](#integration) bekommst du Sensoren, einen Kalender und Antworten über Assist, auch wenn Kvit auf einem eigenen Server läuft.

## Integration

Du brauchst Home Assistant ab 2026.12 und Kvit ab 0.9.0. Für die Kopplung per Bestätigung brauchst du Kvit ab 0.9.1. Nur Paperless-Superuser können die Verbindung erlauben. Läuft Kvit schon in Docker, kannst du die Installation der App überspringen.

<!-- ha-marketplace:exclude-start -->
### Installation

[Öffne Kvit im Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=bryggers&repository=kvit-homeassistant&category=integration) oder wähle in Kvit **Einstellungen › Verbindungen › Home Assistant › Integration einrichten › Im Marketplace öffnen**.

Fragt der Marketplace nach GitHub, verbinde dein Konto und öffne den Kvit-Link erneut.

Falls der Link nicht funktioniert, öffne **Einstellungen › Marketplace › Über Link hinzufügen** und gib `https://github.com/bryggers/kvit-homeassistant` ein.

Installiere **Kvit** und starte Home Assistant neu, falls es dich darum bittet. In HACS kannst du dieselbe Adresse als benutzerdefiniertes Repository der Kategorie **Integration** eintragen.

Von Hand geht es auch. Kopiere den Ordner [custom_components/kvit](custom_components/kvit) nach `config/custom_components/kvit` und starte Home Assistant neu.

<!-- ha-marketplace:exclude-end -->
### Kvit verbinden

1. Öffne in Home Assistant **Einstellungen › Geräte & Dienste › Integration hinzufügen › Kvit**.
2. Gib die direkte Kvit-Adresse ohne Pfad ein, zum Beispiel `https://kvit.example.org`. Lass das Schlüsselfeld leer und tippe auf **Weiter**.
3. Öffne den Link zu Kvit und melde dich als Paperless-Superuser an. Vergleiche die sechsstellige Zahl mit der in Home Assistant. Sie gilt fünf Minuten. Du kannst hier **Summen je Währung teilen** einschalten. Tippe nur bei gleicher Zahl auf **Erlauben**.
4. Tippe in Home Assistant auf **Weiter**. Wartet Kvit noch auf den Abgleich mit Paperless, lass den Dialog offen und tippe nach einer Minute erneut auf **Weiter**.

Die App erreichst du im Heimnetz normalerweise unter der Adresse deines Home-Assistant-Geräts auf Port 3400. Verwende HTTP nur in einem vertrauenswürdigen Netz. Über HTTP gehen Schlüssel und Daten unverschlüsselt durchs Netz.

Hast du schon einen Kvit-Schlüssel, gib ihn in Schritt 2 mit der Adresse ein. Dann entfällt die Bestätigung. Bei älteren Kvit-Versionen ohne Bestätigung erstelle den Schlüssel in Kvit unter **Einstellungen › Verbindungen › Home Assistant**. Kvit zeigt ihn nur einmal.

### Sensoren und Kalender

Home Assistant fragt Kvit jede Minute. Alle Werte beziehen sich auf offene Aufgaben zu gemeinsamen Belegen ohne Besitzer in Paperless. Persönliche und vertrauliche Belege zählen auch dann nicht mit, wenn du sie in Kvit selbst sehen kannst. Titel, Absender, Kontodaten und Dokumente bleiben in Kvit.

| Entität | Was sie anzeigt |
|---|---|
| Offene Aufgaben insgesamt | Alle gemeinsamen Rechnungen und Antworten, auch ohne Frist |
| Offene Rechnungen, Offene Antworten | Was du noch überweisen oder beantworten musst |
| Aufgaben ohne Frist | Offene Aufgaben ohne Fälligkeitsdatum |
| Heute fällig, Morgen fällig | Anzahl für den jeweiligen Kalendertag in Kvits Zeitzone |
| In den nächsten sieben Tagen fällig | Heute und die sechs folgenden Kalendertage |
| Überfällig | Offene Aufgaben mit Frist vor heute |
| Heute fällige Rechnungen, Heute fällige Antworten | Wie viele der heutigen Aufgaben jeweils anstehen |
| Überfällige Rechnungen, Überfällige Antworten | Wie viele Fristen je Art bereits verstrichen sind |
| Nächste Frist | Heute oder das nächste Fälligkeitsdatum |
| Älteste überfällige Frist | Frühestes noch offenes Datum vor heute |
| Heute fällig oder überfällig | An, sobald mindestens eine Aufgabe heute fällig oder überfällig ist |
| Bestätigter Datenstand | An, wenn Kvit die Übersicht beim letzten Abruf bestätigen konnte und sie noch gilt |
| Letzter erfolgreicher Paperless-Abgleich | Zeitpunkt des Abgleichs, auch wenn Kvit danach ausfällt |

Gibt es keine passende Frist, bleibt das Datum unbekannt. Die Aufteilung nach Aufgabenart und die Uhrzeit des letzten Abgleichs brauchen eine Kvit-Version, die diese Daten liefert. Bei älteren Versionen bleiben die getrennten Zähler nicht verfügbar und die Uhrzeit unbekannt.

Der Kalender **Fristen** zeigt pro Tag einen ganztägigen Termin mit der Anzahl offener Fristen. Erledigte Aufgaben verschwinden beim nächsten Abruf. Für eine Erinnerung kannst du etwa morgens um acht prüfen, ob „Heute fällig“ größer als null ist.

**Summen je Währung teilen** ist in Kvit ausgeschaltet. Schaltest du es ein, erscheinen Sensoren für die bekannten offenen Beträge und die Anzahl der Rechnungen ohne Betrag. Kvit addiert Euro und Fremdwährungen getrennt. Auch eine einzelne offene Rechnung kann so ihren Betrag verraten. Nach dem Ausschalten werden die Betragssensoren beim nächsten Abruf nicht verfügbar. Frühere Werte können im Verlauf und in Sicherungen von Home Assistant bleiben.

### Assist

Die integrierte Sprachsteuerung beantwortet Fragen auf Deutsch und Englisch. Sie liest nur Anzahlen und Daten vor. Auch bei freigegebenen Summen nennt sie keine Beträge.

- „Was ist bei Kvit offen?“
- „Was ist heute in Kvit fällig?“
- „Was ist morgen in Kvit fällig?“
- „Was ist in den nächsten sieben Tagen in Kvit fällig?“
- „Was ist in Kvit überfällig?“
- „Wann ist die nächste Frist in Kvit?“
- „Ist Kvit aktuell?“

Bei mehreren Haushalten gib den Einträgen in Home Assistant unterschiedliche Namen. Frage dann zum Beispiel „Was ist bei Kvit offen im Haushalt Ferienhaus?“ oder „What is due today in Kvit for Holiday Home?“. Assist antwortet nur für einen eindeutig benannten Haushalt.

Eigene Sätze können den Intent `KvitStatus` mit `topic` und optional `household` aufrufen. Die Themen heißen `open`, `today`, `tomorrow`, `week`, `overdue`, `next` und `sync`.

### Wenn die Verbindung ausfällt

- Kann Kvit keinen Schlüssel ausstellen, prüfe, ob du in Paperless Superuser bist. Besteht schon eine Freigabe, widerrufe sie in Kvit unter **Einstellungen › Verbindungen › Home Assistant**, bevor du eine neue anforderst. Die bisherige Verbindung verliert dadurch den Zugriff.
- Sind die Sensoren nicht verfügbar, prüfe die Kvit-Adresse und den Abgleich mit Paperless. Ist der letzte erfolgreiche Abgleich fünf Minuten alt oder meldet Paperless einen Fehler, liefert Kvit keine Werte. Bei einem Ausfall geht **Bestätigter Datenstand** aus. Aufgaben, Beträge, Kalender und **Heute fällig oder überfällig** sind dann nicht verfügbar. Verwende für eine Entwarnung nur den ausdrücklichen Zustand „Aus“ bei bestätigtem Datenstand.
- Nach **Schlüssel widerrufen** fordert Home Assistant dich beim nächsten Abruf zur erneuten Anmeldung auf. Lass das Feld leer und bestätige die neue Zahl in Kvit. Bei Bedarf kannst du unter **Mit Schlüssel verbinden › Schlüssel erstellen** einen Schlüssel anlegen und ihn direkt eingeben. Die Entitäten bleiben erhalten.
- Zieht derselbe Kvit-Server um, wähle in Home Assistant bei der Integration **Neu konfigurieren**. Gib die neue Adresse und den Schlüssel ein. Für einen anderen Haushalt füge eine weitere Integration hinzu.

## App auf Home Assistant OS installieren

Für die App brauchst du Home Assistant OS und Paperless-ngx ab 3.1.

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

Für die Integration brauchst du Python ab 3.14.2. Die Tests starten Home Assistant mit einem lokalen HTTP-Server und erfundenen Daten.

```sh
python3.14 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements_test.txt
pytest --cov
ruff check . && ruff format --check . && mypy
```

Der App-Test braucht Node.js 26, PostgreSQL 18 mit Server und Kommandozeilenprogrammen im Suchpfad sowie den gebauten [Kvit-Server](https://github.com/bryggers/kvit) mit seinen Abhängigkeiten. Führe `node --test tests/*.mjs` als normaler Benutzer aus. Standardmäßig liegt der Server unter `../kvit/app`. Mit `APP_DIR` kannst du einen anderen absoluten Pfad angeben. Der Test legt eine eigene Datenbank im temporären Verzeichnis an. Paperless spielt ein lokaler Testserver.

Das Dockerfile nutzt das veröffentlichte Kvit-Image. Mit `node werkzeuge/paket.mjs /tmp/kvit-local 0.9.0-dev.1` erstellst du nach dem Build ein Testpaket aus dem lokalen Server und den Migrationen. Der Zielordner muss neu sein. Kopiere den Ordner `kvit` aus dem Paket über „Samba share“ nach `local_apps` und wähle im App-Store „Nach Updates suchen“. Eine lokale Testinstallation hat eigene Daten und wird durch die Installation aus dem Repository nicht aktualisiert.

## Lizenz

[AGPL-3.0-or-later](LICENSE). Das Symbol stammt aus [Kvit](https://github.com/bryggers/kvit/blob/main/docs/lizenzen.md).
