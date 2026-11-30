# Server-Dateien für PocketBase (v0.40.6): 2FA und Speicherprüfung

> Am 30.11.2026 lokal mit PocketBase v0.40.6 (macOS) und Testkonten geprüft, aber noch nicht auf dem echten
> Server. Vor jedem PocketBase-Update erneut testen.

## Inhalt

- `pb_migrations/1796040000_create_admin_2fa.js` legt die Collection `admin_2fa` an (nur für Superuser lesbar).
- `pb_hooks/sip_2fa.pb.js` verlangt beim Login einen Code und stellt die Einrichtung bereit.
- `pb_hooks/sip_2fa_lib.js` prüft App- und Notfallcodes (einmalig gültig, Sperre nach 5 Fehlversuchen für 15 Minuten).
- `pb_hooks/sip_save_check.pb.js` verhindert, dass sich Geräte beim gleichzeitigen Speichern überschreiben
  (`sip_state`). Braucht keine neuen Felder. Die App schickt den Stand mit, auf dem ihre Änderung beruht
  (`X-SiP-Base`). Ist der Server schon weiter, lehnt er ab (409). Die App lädt neu, führt zusammen und versucht es erneut.

## Installation

1. Im PocketBase-Dashboard unter *Settings → Backups* ein Backup anlegen und herunterladen.
2. Die API-Regeln von `users` prüfen: Create, Update und Delete dürfen nur Admins.
3. Den Ordner der PocketBase-Datei auf dem Server suchen. `pb_hooks` und `pb_migrations` liegen
   standardmäßig direkt daneben bzw. neben `pb_data`. Der Startbefehl kann mit `--hooksDir` oder
   `--migrationsDir` andere Ordner festlegen (z. B. in der systemd- oder Docker-Konfiguration).
4. Die Dateien in die passenden Ordner kopieren, zuerst die Migration. Vorhandene Dateien nicht überschreiben.
5. PocketBase neu starten und das Log prüfen. Im Dashboard muss `admin_2fa` erscheinen, alle
   Regeln müssen auf „Superusers only“ stehen.
6. Die neue App-Version veröffentlichen. Als Admin unter *Admin & Konten → 2FA & Cloud* die 2FA
   einrichten, Notfallcodes sichern und neu anmelden. Das macht jeder Admin für das eigene Konto.
7. Erst wenn **alle** Admins fertig sind: in `sip_2fa_lib.js` `REQUIRE_2FA_FOR_ADMINS` auf `true`
   setzen. Vorher können sich Admins ohne eingerichtete 2FA nur mit Passwort anmelden. Für neue
   Admins muss der Schalter während der Einrichtung kurz auf `false` stehen.

8. Erst wenn überall die neue App-Version läuft (alte Tabs geschlossen oder neu geladen): in
   `sip_save_check.pb.js` `REQUIRE_BASE` auf `true` setzen. Vorher können alte Versionen noch ohne
   Prüfung speichern und dabei neuere Daten überschreiben.

Die neue App funktioniert auch ohne `sip_save_check.pb.js`, dann aber ohne diesen Schutz. Deshalb zuerst
die Server-Dateien installieren.

## Notfall

- **Handy und Notfallcodes weg:** Als Superuser den Eintrag des Kontos in `admin_2fa` löschen. Ist
  `REQUIRE_2FA_FOR_ADMINS` aktiv, den Schalter vorübergehend auf `false` setzen. Danach 2FA sofort neu einrichten.
- **Hooks machen Probleme:** `sip_2fa.pb.js` aus `pb_hooks` verschieben und PocketBase neu starten.
  Dann gilt **keine 2FA** mehr, nur noch das Passwort.
- **Speichern klappt nicht mehr (Fehler 428):** Dort läuft noch eine alte App-Version. Seite neu laden oder
  `REQUIRE_BASE` vorübergehend auf `false` setzen.
- **Speicherprüfung macht Probleme:** `sip_save_check.pb.js` aus `pb_hooks` verschieben und PocketBase neu
  starten. Die 2FA bleibt aktiv, aber gleichzeitige Änderungen können sich wieder überschreiben.

2FA schützt die Konten in `users`, nicht den Superuser-Zugang. Dafür bietet PocketBase eigene Einstellungen.
