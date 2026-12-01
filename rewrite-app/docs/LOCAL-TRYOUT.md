# Testcenter lokal ausprobieren

Voraussetzung: Node.js 22 und die installierten Projektabhängigkeiten.
Im Verzeichnis `rewrite-app` starten:

```bash
npm ci
npm run start:local
```

Bei bereits installierten Abhängigkeiten genügt `npm run start:local`.
Der Befehl baut die Anwendung, migriert `.data/local.sqlite` und startet
die geschützte API mit Demo-Daten. Sobald der Server bereit ist:

- [Testtakerbereich](http://127.0.0.1:4310/app/)
- [Adminbereich](http://127.0.0.1:4310/app/ops)
- [Öffentlicher Systemcheck](http://127.0.0.1:4310/app/r/check-starter)
- Admin-Zugangsdaten `demo-admin` / `demo-admin-password`

## Kurzer Rundgang

1. Als Administrator anmelden und die Systemverwaltung öffnen. Zugewiesene
   Arbeitsbereiche stehen in der Studienauswahl.
2. Für einen Teilnehmerdurchlauf den Testtakerbereich in einem zweiten Tab
   öffnen und den Anmeldenamen aus einer importierten Original-Testtakers-Datei
   verwenden. Der vorbereitete Login `student-demo` gehört zum API-Demodatensatz.
3. Das zugewiesene Testheft öffnen. Bei einem speichernden Test eine Antwort
   eingeben, den Speichervorgang abwarten und die Seite neu laden.
4. Über das Logo und die Bestätigung zur Testheftauswahl zurückkehren. Die
   passende Karte setzt einen wiederaufnehmbaren Testlauf fort.

Die Parität zusätzlicher Originalpakete wird in [PARITY.md](./PARITY.md)
bewertet.

## Frische Demo neben einer vorhandenen Installation

Ältere lokale Datenbanken können noch ein Demo-Booklet ohne Player enthalten.
Der Bootstrap ersetzt vorhandene aktive Releases nicht. Für eine aktuelle,
separate Demo mit eigener Datenbank und eigenem Port:

```bash
FIRST_SLICE_SQLITE_FILE=./.data/tryout-20260908.sqlite PORT=4311 npm run start:local
```

Dann den Adminbereich unter <http://127.0.0.1:4311/app/ops> öffnen und dieselben
initialen Admin-Zugangsdaten verwenden.
Auch diese Datenbank bleibt bei Neustarts erhalten. Für eine weitere frische
Demo einen neuen Dateinamen und einen freien Port wählen.

## Neustart und Diagnose

Den Server im Terminal mit `Ctrl+C` beenden und mit `npm run start:local`
erneut starten. Vorhandene Konten, Antworten und Roster-Änderungen bleiben
erhalten. Die bekannten Demo-Zugangsdaten gelten für die initial erzeugten
Konten; ein später geändertes Passwort wird beim Neustart nicht zurückgesetzt.

```bash
curl --fail http://127.0.0.1:4310/readyz
curl --fail http://127.0.0.1:4310/manifest
```

`readyz` muss `ready` und den SQLite-Store melden. `manifest` zeigt den
laufenden Build. Wenn Port 4310 belegt ist, den vorhandenen Prozess zuerst
identifizieren; eine zweite Instanz nicht gegen dieselbe lokale Datenbank starten.

Nach dem Build prüft dieser Chrome-Test die verbleibenden Einstiegspfade und
den Offline-Start in einer eigenen Testdatenbank:

```bash
UI_SMOKE_BROWSER_CHANNEL=chrome npm run smoke:ui:offline-shell:built
```

Nur wenn alle lokalen Demo-Daten ausdrücklich verworfen werden sollen:
Server beenden, `npm run reset:local` ausführen und erneut starten. Das löscht
die lokale Demo-Datenbank einschließlich ihrer Antworten und Änderungen.
