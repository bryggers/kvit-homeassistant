## Unveröffentlicht

- Das automatische Dienstkonto kann Belege in Paperless nur lesen. Kvit ergänzt bestehende Freigaben und richtet für neue Belege einen Workflow ein. Beim Wechsel vom früheren Testpaket bestätigst du die Umstellung einmal in Home Assistant.
- Entziehst du Kvit die Freigabe, verschwindet der Beleg beim nächsten erfolgreichen Abgleich. Bei erneuter Freigabe bleiben die Haken erhalten. Für Schreibzugriff brauchst du einen eigenen Token.
- Kvit erkennt Paperless-ngx auf demselben Gerät und wartet, bis es bereit ist. Nach deiner Zustimmung legt Kvit ein eigenes Konto an und holt den Token selbst. Eine eigene Adresse bleibt erhalten.
- Fehlt Paperless, zeigt Kvit den Installationslink. Belege lassen sich auch ohne eigenen Paperless-Port im Original öffnen.
- Beim Neustart wartet Kvit auf den laufenden Abgleich. Bei der Einrichtung startet es nach dem Speichern des Tokens sofort neu.
- Kvit erkennt den ersten Posteingang auch, wenn du ihn nach dem Start einrichtest. Abgehakte Briefe bleiben abgehakt.
- „Nur lesen“ schützt das Posteingangs-Tag auch nach dem Wechsel auf Schreibzugriff.
- Die Anleitung erklärt, wie du Paperless und Kvit auf demselben Gerät einrichtest und die Originaldokumente mitsicherst.
- Die Einrichtung ist über Home Assistant für Administratoren erreichbar. Du kannst einen vorhandenen Token weiterverwenden.
- Kvit startet nach dem Zurückspielen einer Sicherung in Home Assistant OS wieder. Datenbank und Schlüssel bleiben privat.
- Kvit startet auch mit einem privaten Datenordner. Die App gibt ihre interne Adresse beim Verbinden an.

## 0.8.5

- Kvit läuft als eigene App in Home Assistant OS. Die Datenbank und die Schlüssel für Mitteilungen sind in der Sicherung der App enthalten.
