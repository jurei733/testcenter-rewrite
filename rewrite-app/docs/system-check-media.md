# Kamera und Mikrofon im nativen Systemcheck

Mit `FIRST_SLICE_SYSTEM_CHECK_MEDIA` kann eine Installation die Verona-Stufe
eines nativen Systemchecks für Kamera und Mikrofon freigeben. Der Standard ist
der opake Player. Die Browser-Einwilligung gilt weiterhin.

## Bereitstellung

1. Zwei HTTPS-Hosts auf **verschiedenen registrierbaren ICANN-Domains**
   bereitstellen. `https://app.example.com` und `https://player.example.net`
   illustrieren die Trennung. Die Startvalidierung verwendet den ICANN-Teil
   der Public Suffix List. Andere Ports, Geschwister-Subdomains und getrennte
   Mandanten unter derselben privaten Plattform-Domain reichen dafür nicht aus.
   Einen frischen Medien-Host exklusiv für diesen Dienst reservieren. Die
   Testcenter-API und deren Sitzungsdaten bleiben auf dem App-Host. [tldts und die Public Suffix List](https://github.com/remusao/tldts/blob/master/packages/tldts/README.md)
2. Einen selbständigen Verona-Player und eine Unit-Definition für diesen
   Systemcheck prüfen. Relative oder externe Ressourcen sind in diesem Modus
   gesperrt. Audio, Video und Bilder können eingebettet oder lokal erzeugt
   werden. Der Player startet bei einem HTML-Doctype, optional mit UTF-8-BOM.
3. Den identischen Player im Workspace hochladen und eine schreibgeschützte
   Kopie auf dem Medien-Host ablegen. Die Prüfsummen beziehen sich auf den
   Player und die **aufgelöste** UTF-8-Definition. Bei einer externen
   UTF-8-Definitionsdatei entsprechen sie den Dateibytes. Bei einer
   Inline-Definition gilt der Inhalt des Feldes `def` aus
   `GET /workspace/<Nummer>/sys-check/<ID>/unit-and-player`, einschließlich
   Leerzeichen und Zeilenumbrüchen. Die ID muss der im Starter angezeigten
   Check-ID entsprechen.
4. Für den Media-Dienst ein vertrauenswürdiges TLS-Zertifikat mit genau einem
   DNS-SAN für den Medien-Host ausstellen. DNS und den exklusiven privaten
   Schlüssel im eigenen Betrieb kontrollieren. Den SHA-256-Wert des
   öffentlichen Schlüssels als Hexwert aus dem Bereitstellungszertifikat
   ermitteln.

   ```sh
   openssl x509 -in media-cert.pem -pubkey -noout \
     | openssl pkey -pubin -outform DER | openssl dgst -sha256
   ```

   Den folgenden JSON-Wert als einzeilige Umgebungsvariable
   `FIRST_SLICE_SYSTEM_CHECK_MEDIA` für die API und den Medienprozess setzen.
   Beide Origins ohne abschließenden Schrägstrich angeben.

   ```json
   {
     "appOrigin": "https://app.example.com",
     "mediaOrigin": "https://player.example.net",
     "workspaceNumber": "1",
     "checkId": "MEDIEN.CHECK",
     "playerSha256": "<64 Kleinbuchstaben oder Ziffern in Hex>",
     "definitionSha256": "<64 Kleinbuchstaben oder Ziffern in Hex>",
     "mediaTlsSpkiSha256": "<64 Kleinbuchstaben oder Ziffern in Hex>"
   }
   ```

5. Im gebauten `rewrite-app` zunächst den getrennten Medienprozess starten.
   `SYSTEM_CHECK_MEDIA_PLAYER_FILE` zeigt auf die geprüfte Kopie.
   `SYSTEM_CHECK_MEDIA_TLS_CERT_FILE` enthält das Zertifikat mit der nötigen
   Zertifikatskette und `SYSTEM_CHECK_MEDIA_TLS_KEY_FILE` den privaten Schlüssel.
   `SYSTEM_CHECK_MEDIA_BIND` und `SYSTEM_CHECK_MEDIA_PORT` bestimmen den
   Listener, standardmäßig `127.0.0.1:4311`.

   ```sh
   node scripts/serve-system-check-media.mjs
   ```

   Alle öffentlichen A- und AAAA-Adressen des Medien-Hosts führen direkt oder
   per TCP-/SNI-Passthrough zu diesem Listener. Der Prozess terminiert TLS
   selbst und stellt den einzigen HTTP-Handler dieses VHosts. Dedizierte
   Netzwerkadresse oder TCP-Passthrough sind erforderlich. Ein HTTP-Proxy,
   CDN, anderer TLS-Terminator, Webroot, Redirect-Dienst oder Service Worker
   gehört nicht vor bzw. auf diesen Origin. Den unveränderten öffentlichen
   App-`Host` sowie Fetch Metadata an die App-API weitergeben. App-HTML samt
   CSP und Permissions Policy über die App-API ausliefern. Der Medienprozess
   benötigt weder App-Secrets noch eine Verbindung zur App-Datenbank.

6. Die API erst starten, wenn die Domain aus dem API-Netz und aus dem
   Client-Netz auf den vorbereiteten Dienst zeigt. Die API verweigert bei
   aktivierter Medienkonfiguration den Start, wenn eine aus ihrem
   Resolver sichtbare Adresse die Prüfung nicht besteht. Nach Änderungen an
   DNS, Zertifikat, Routing oder Player aus den relevanten Client-Netzen
   dieselbe Prüfung wiederholen.

   ```sh
   node scripts/serve-system-check-media.mjs --verify-ingress
   ```

## Vertrauensgrenze

Die Browserfreigabe gilt für den Medien-Origin. Die Bindung der Antwortbytes
an den geprüften Player beruht auf dem HTTPS-Routing zum dedizierten Prozess
mit exklusivem TLS-Schlüssel. Der Browser prüft Zertifikatskette und Hostname.
Die Startprüfung der API prüft zusätzlich den TLS-SPKI-Pin, den einzigen
Zertifikatsnamen, Status und Sicherheitsheader sowie den gesamten
Player-Antwortkörper. Die Bytes müssen der geprüften Player-Datei mit genau
dem erwarteten Verona-Guard entsprechen. Der Guard wird nach dem Doctype
eingefügt und bei der Verifikation bytegenau geprüft. Der Prozess hält diese
Antwort nach erfolgreicher Artefaktprüfung im Speicher und akzeptiert nur den
exakten Hash-Pfad mit Cross-Site-Iframe-Fetch-Metadata. Er beantwortet andere
HTTP-Pfade ohne Weiterleitung und weist Requests mit Cookies oder
Authentifizierungsheadern ab. Er liefert keine `Set-Cookie`-Header. TLS-SNI
und HTTP-`Host` müssen zum Medien-Host gehören.

Die Startprüfung ist eine Momentaufnahme aus Sicht des API-Resolvers. Der
Browser hat für Iframe-Navigationen keinen SPKI- oder Dokument-Hash-Pin aus
der App-Konfiguration. Die routbare Exklusivität des Schlüssels, die
unveränderte DNS-Zuordnung und ein Host ohne früheren fremden Service Worker
bleiben Betriebsanforderungen. Ein Wechsel des privaten Schlüssels erfordert
einen neuen Pin in der Konfiguration und eine erneute Freigabeprüfung.

Die CSP des Medien-Players bindet dessen Einbettung an den konfigurierten
App-Origin und sperrt Fetch-Anfragen, externe Subressourcen, Worker und
Unterframes. Die App weist bei aktivierter Medienkonfiguration
Frame-Navigationen auf App-Seiten vor der Routenausführung ab. App-Antworten
tragen `frame-ancestors 'none'`. Bereits capability-autorisierte
Teilnehmerressourcen können weiterhin im opaken Frame laden und bleiben
durch die Antwort-CSP opak. Der App-Service-Worker verwendet den Offline-Shell
ausschließlich für Top-Level-Navigationen. Bei einem älteren aktiven
App-Service-Worker bleibt der Systemcheck bis zur Aktualisierung opak.
Die Verona-Steuerung prüft Frame und Origin beim Empfangen und adressiert
den exakten Origin beim Senden.

Die App-Richtlinie nennt den eigenen und den Medien-Origin, weil Chromium
die Funktion auch im obersten Dokument erlauben muss, damit es sie delegieren
kann. Die erweiterte Richtlinie gilt ausschließlich für
`/app/check/<Workspace>/<Check-ID>/u` des konfigurierten Checks. Der Browser
lädt dieses Dokument beim Schrittwechsel aus dem Netz. Der übrige
Systemcheck verwendet die reguläre App-Richtlinie. Der Check übernimmt
beim Dokumentwechsel den Entwurf mit den bestätigten Messwerten im selben
Tab und prüft die Sitzung und die Artefakt-Prüfsummen erneut. Der Medien-Player erhält pro Frame eine
neue Verona-Sitzungskennung. Der Host übernimmt dessen Statusmeldungen
nach dem Start mit dieser Kennung und gültigen Nutzdaten.
Zum Abschalten die Variable entfernen und den Medienprozess stoppen.

## Übergabe an den Bericht

Ein freigegebener Mediencheck benötigt im geprüften Player oder in der
geprüften Unit den Adapter für die Zustandsübergabe. Beim Klick auf „Weiter“
sendet der Host `{type: "tcSystemCheckGetState", sessionId, requestId}` an
den Medien-Frame. Der Adapter prüft Eltern-Frame und Sitzung und antwortet
mit dem aktuellen vollständigen Zustand an den App-Origin. Das Antwortformat
lautet `{type: "tcSystemCheckState", sessionId, requestId, dataParts, unitStateDataType}`.
`dataParts` enthält die bereits serialisierten Verona-Datenteile.
Der Host prüft Frame, Origin, Sitzung und Anfrage-ID und übernimmt diese
Momentaufnahme in den Bericht. Ein Adapter kann auch einen Zustand ohne
Messwerte bestätigen.

[augmentation.htm](../test-fixtures/system-check-media/augmentation.htm)
zeigt den Adapter für Simple Player 6.0.5. Seine regulären Verona-Meldungen
werden zeitversetzt gebündelt. Für bestehende Medienchecks den Adapter zur
geprüften Unit hinzufügen und `definitionSha256` anhand der aktualisierten
aufgelösten Definition neu setzen. Liegt der Adapter im Player, die neue
Player-Prüfsumme und die dazu passende statische Kopie bereitstellen.

Nach vier Sekunden ohne gültige Antwort bleibt die Messseite geöffnet und
„Weiter“ kann erneut gewählt werden. „Zurück“ und das Verlassen des Checks
brechen die laufende Übergabe ab. Der Berichtsschritt setzt eine bestätigte
Momentaufnahme voraus.

Die bestätigten Messwerte gelten für die geladene Version des Checks, der
Unit-Definition und des Players. Der Server prüft diese Zuordnung beim
Speichern. Nach dem Austausch einer Datei oder dem Entfernen der
Medienkonfiguration verwirft die App die bisherigen Medienmesswerte und zeigt
den nächsten Schritt für eine erneute Prüfung an.

## Lokaler Browsertest

Den Core und das Web-Frontend bauen, den Original-XML-Schema-Cache lokal
bereitstellen und die folgenden Befehle im Verzeichnis `rewrite-app`
ausführen. Der Smoke-Test benötigt Google Chrome und OpenSSL. Er startet
das echte App-Backend und den dedizierten Medienprozess an getrennten
HTTPS-Origins mit separaten Testschlüsseln. Chrome löst die beiden
reservierten Test-Domains auf Loopback auf. Player, Workspace, Konten,
Zertifikate und Mediengeräte sind synthetisch.

```sh
node --test scripts/system-check-media.test.mjs
SYSTEM_CHECK_MEDIA_SMOKE_RESULT=/tmp/system-check-media-ingress.json node scripts/smoke-system-check-media-ingress.mjs
SYSTEM_CHECK_MEDIA_SMOKE_RESULT=/tmp/system-check-media-report.json node scripts/smoke-system-check-media.mjs
```
