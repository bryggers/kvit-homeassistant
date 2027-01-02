## 0.9.4

Bei erhöhtem Kontrast im Dunkeln sind die Wischknöpfe in „Neu“ und „Offen“ wieder lesbar.

- Unter **Einstellungen › Konto** kannst du alle Kvit-Sitzungen deines Kontos beenden. Dabei schaltet Kvit auch dessen Mitteilungen aus.
- Hauptknöpfe haben auch im Dunkeln weiße Schrift, beim Warten werden sie grau.
- ⌘F und Strg+F springen auch im Blatt „Absender“ zur Suche.

## 0.9.2

Kvit meldet Fristen für Rechnungen und Antworten getrennt und zeigt den letzten erfolgreichen Abgleich mit Paperless. Gezählt werden nur gemeinsame, nicht vertrauliche Belege ohne Besitzer.

Beim Verbinden kannst du **Summen je Währung teilen** einschalten. Die Freigabe ist anfangs aus und lässt sich später ändern. Auch bei freigegebenen Summen nennt Assist keine Beträge.

## 0.9.1

- Wenn Kvit in Docker läuft, kannst du die Integration ohne Kopieren eines Schlüssels einrichten. Gib die Adresse von Kvit ein und lass das Schlüsselfeld leer. Vergleiche die sechsstellige Zahl in beiden Apps und bestätige den Zugriff innerhalb von fünf Minuten. Nur Paperless-Superuser können den Zugriff erlauben. Summen sind anfangs ausgeschaltet.

## 0.9.0

- Mit der [Kvit-Integration](https://github.com/bryggers/kvit-homeassistant#integration) siehst du gemeinsame offene Rechnungen, Antworten und Fristen als Sensoren und Kalender in Home Assistant.
- Erstelle in Kvit unter **Einstellungen › Verbindungen › Home Assistant** einen Schlüssel. Persönliche und vertrauliche Belege bleiben außen vor. Summen je Währung teilst du nur auf Wunsch.

## 0.8.10

Fehlt Styr unter **Einstellungen › Gefunden**, weil es noch startet? Öffne die Einstellungen erneut, sobald beide Apps laufen. Kvit sucht sofort wieder nach Styr. Du musst keine Minute mehr warten.

## 0.8.9

- Mit Styr liest Kvit Artikel und Mengen direkt aus dem Text von Paperless. Dafür brauchst du keinen KI-Schlüssel.
- Bei einem bezahlten Bon zeigt Kvit den geprüften Endbetrag auch ohne KI an. Fehlende Beträge ergänzt Kvit beim nächsten Abgleich. Der Vorrat bleibt dabei unverändert.
- Wähle in Home Assistant unter **Konfiguration › Kassenbons automatisch erkennen** die Option **Paperless**. Bei neuen Installationen ist sie voreingestellt. Beim Update bleibt auch **Aus** erhalten.

## 0.8.8

- Mit Styr liest Kvit Kassenbons aus dem Text von Paperless. Dafür brauchst du keinen KI-Schlüssel.
- Bei neuen Installationen ist **Paperless** voreingestellt. Beim Update bleibt deine gespeicherte Auswahl erhalten, auch **Aus**. Du kannst sie unter **Konfiguration › Kassenbons automatisch erkennen** ändern.
- Prüfe Mengen und Zuordnungen vor dem Einräumen. Styr merkt sich bestätigte Zuordnungen für denselben Laden und denselben Aufdruck.
- Wählst du einen Bildanbieter, erhält er nur bei unklarem Text Bilder möglicher Kassenbons, ihre Titel und die Lebensmittelnamen aus Styr. Das gilt auch für persönliche Belege und die letzten sieben Tage.

## 0.8.7

- Verbinde Kvit mit Styr und wähle in der App-Konfiguration unter **Kassenbons automatisch erkennen** deinen eigenen Server, Claude oder OpenAI. Nach dem Update bleibt die Erkennung aus, bis du einen Anbieter auswählst.
- Kvit liest neue Bons und die der letzten sieben Tage. Der Anbieter erhält Bilder möglicher Kassenbons, deren Titel und die Lebensmittelnamen aus Styr. Das gilt auch für persönliche Belege. Verwechslungen und Kosten sind möglich.
- Prüfe die Artikel in Kvit und tippe auf **Einräumen**. Bereits erfasste Mengen berücksichtigt Kvit dabei.

## 0.8.6

- Du kannst Kvit direkt aus dem App-Store von Home Assistant installieren, sobald du das Repository hinzugefügt hast. PostgreSQL und die Sicherung der Kvit-Daten sind dabei.
- Kvit erkennt die Paperless-App auf demselben Gerät. Melde dich einmal als Paperless-Administrator an. Kvit richtet ein Lesekonto ein und holt den Token selbst.
- Bisherige Freigaben bleiben erhalten. Neue Dokumente gibt ein Workflow frei. Sind Workflows für Änderungen aktiv, fragt Kvit vorab nach.
- Entziehst du Kvit die Freigabe, verschwindet der Beleg beim nächsten erfolgreichen Abgleich. Bei erneuter Freigabe bleiben die Haken erhalten.
- Über **Original** öffnest du die hochgeladene Datei auch ohne freigegebenen Paperless-Port.
