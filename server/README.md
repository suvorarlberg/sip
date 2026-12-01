# Server-Dateien für PocketBase (v0.40.6): 2FA und Speicherprüfung

> **Die Geräteverwaltung (Migration `1796130000…` und die neuen Hooks) ist noch nicht mit einer echten
> PocketBase getestet. Bis dahin nicht installieren.** Die vorherige Version wurde am 30.11.2026 mit
> PocketBase v0.40.6 getestet und auf dem Server installiert. Vor jedem PocketBase-Update erneut testen.

## Inhalt

- `pb_migrations/1796040000_create_admin_2fa.js` legt `admin_2fa` an (nur für Superuser lesbar). Ist schon installiert.
- `pb_migrations/1796130000_admin_2fa_devices.js` ergänzt Felder für mehrere Geräte und die Wiederherstellung.
  Vorhandene Geräte und Notfallcodes bleiben gültig.
- `pb_hooks/sip_2fa.pb.js` verlangt beim Login einen Code und verwaltet Geräte, Notfallcodes und Wiederherstellung.
- `pb_hooks/sip_2fa_lib.js` prüft Codes (einmalig gültig, Sperre nach 5 Fehlversuchen für 15 Minuten).
- `pb_hooks/sip_save_check.pb.js` verhindert, dass sich Geräte beim gleichzeitigen Speichern überschreiben.

Beide Schalter (`REQUIRE_2FA_FOR_ADMINS` und `REQUIRE_BASE`) stehen in den Dateien auf `true`, wie auf dem Server.

## Aktualisieren

1. Wenn keine Sitzung läuft: im PocketBase-Dashboard ein Backup anlegen und herunterladen.
2. `/pb/pb_hooks` auf dem Server vollständig sichern, **außerhalb** von `/pb/pb_hooks`.
3. Die Dateien in einen Zwischenordner kopieren und die Prüfsummen vergleichen.
4. Zuerst die neue Migration nach `/pb/pb_migrations` kopieren, dann die Hooks ersetzen. Nur `pocketbase`
   neu starten. `pocketbase-inventur` und `/opt/pb_inventur` nie anfassen.
5. Prüfen: PocketBase läuft, `admin_2fa` hat die neuen Felder, alle Regeln stehen auf „Superusers only“,
   und die Anmeldung mit dem bisherigen Gerät klappt. Danach die neue App veröffentlichen.

Bis die neue App online ist, klappt die Anmeldung wie bisher, aber „Neues Handy einrichten“ noch nicht.

## Handy und Notfallcodes weg

1. Prüfen, ob die Anfrage wirklich von der Person kommt, am besten persönlich.
2. Als Superuser in `admin_2fa` den Eintrag des Kontos öffnen, bei **`allow_setup`** das Häkchen setzen und
   speichern. Die anderen Felder nicht ändern und den Eintrag **nicht löschen**. Das Häkchen verschwindet von
   selbst. Die Einrichtung ist jetzt 15 Minuten lang und nur einmal möglich.
3. Die Person meldet sich mit Benutzername und Passwort an und wählt „2FA neu einrichten“. Zugriff hat sie
   erst nach der Einrichtung und einer neuen Anmeldung mit Code. Danach gelten die alten Geräte und
   Notfallcodes nicht mehr.

Wird die Einrichtung nicht abgeschlossen, bleibt alles wie vorher. Kennt die Person ihr Passwort nicht,
muss es zuerst geändert werden.

## Neuer Admin

1. In `users` die Rolle auf `admin` setzen. Die Person wird dadurch abgemeldet.
2. In `admin_2fa` einen neuen Eintrag anlegen: bei `user` das Konto auswählen, bei `allow_setup` das Häkchen
   setzen und speichern. Alle anderen Felder bleiben leer. Gibt es schon einen Eintrag, stattdessen dort das
   Häkchen setzen.
3. Die Person meldet sich innerhalb von 15 Minuten an und richtet 2FA ein.

## Wenn etwas nicht klappt

- **Neue Hooks machen Probleme:** die gesicherten Hooks zurückkopieren und `pocketbase` neu starten. Die neuen
  Felder können bleiben. Es gilt dann nur das erste Gerät in der Liste. Wurden seit dem Update neue
  Notfallcodes erstellt, gelten sie erst wieder mit den neuen Hooks. Nicht `pb_hooks` entfernen, denn dann
  gibt es **keine 2FA** und keine Speicherprüfung mehr.
- **Speichern klappt nicht mehr (Fehler 428):** Dort läuft noch eine alte App-Version. Seite neu laden.

2FA schützt die Konten in `users`, nicht den Superuser-Zugang. Dafür bietet PocketBase eigene Einstellungen.
