# Server-Dateien für PocketBase (v0.40.6): 2FA und Speicherprüfung

> Am 1.12.2026 lokal mit PocketBase v0.40.6 (macOS) getestet: 2FA mit vorhandenen Daten (54 Prüfungen),
> vorläufige Passwörter (43 Prüfungen) und der Weg zurück zur vorherigen 2FA-Version. Seit 1.12.2026 laufen
> alle hier beschriebenen Teile auch auf dem echten Server. Vor jedem PocketBase-Update erneut testen.

## Inhalt

- `pb_migrations/1796040000_create_admin_2fa.js` legt `admin_2fa` an (nur für Superuser lesbar). Ist schon installiert.
- `pb_migrations/1796130000_admin_2fa_devices.js` ergänzt Felder für mehrere Geräte und die Wiederherstellung.
  Vorhandene Geräte und Notfallcodes bleiben gültig.
- `pb_hooks/sip_2fa.pb.js` verlangt beim Login einen Code und verwaltet Geräte, Notfallcodes und Wiederherstellung.
- `pb_hooks/sip_2fa_lib.js` prüft Codes (einmalig gültig, Sperre nach 5 Fehlversuchen für 15 Minuten).
- `pb_migrations/1796133600_users_must_change_password.js` ergänzt in `users` das Feld `mustChangePassword`.
  Vorhandene Konten und Passwörter bleiben unverändert.
- `pb_hooks/sip_password.pb.js` und `pb_hooks/sip_password_lib.js`: Setzt ein Admin oder Superuser ein
  Passwort, müssen Mitglieder und Strategieführung es bei der nächsten Anmeldung ändern. Vorher bekommen sie
  keinen Zugriff. Gäste nutzen ihr fertiges Passwort direkt, Admins sind ausgenommen.
- `pb_hooks/sip_save_check.pb.js` verhindert, dass sich Geräte beim gleichzeitigen Speichern überschreiben.
- `pb_migrations/1796140800_sip_maintenance.js` legt `sip_maintenance` an: Wartungsmodus und Text der
  Wartungsseite. Alle dürfen lesen, ändern darf nur der Superuser. Startet eingeschaltet.
- `pb_hooks/sip_maintenance.pb.js`: Admins schalten den Wartungsmodus im Admin-Bereich unter „Wartung“, jedes
  Mal mit dem eigenen Passwort. Falsche Passwörter zählen zur Sperre der 2FA.
- `pb_migrations/1796144400_sip_settings.js` legt `sip_settings` an: sichtbare Bereiche je Rolle für alle
  Geräte. Lesen dürfen angemeldete Konten, ändern nur Admins.
- `pb_migrations/1796148000_sip_chats.js` legt `sip_chats` und `sip_chat_messages` an und ergänzt in
  `sip_settings` das Feld `chatRights`. Lesen dürfen nur die Personen im Chat, auch Admins nicht.
- `pb_hooks/sip_chats.pb.js` und `pb_hooks/sip_chats_lib.js`: Chats anlegen, schreiben und löschen,
  Personen auswählen und die eigenen Rechte abfragen. Prüft die Rechte aus `chatRights`.

Beide Schalter (`REQUIRE_2FA_FOR_ADMINS` und `REQUIRE_BASE`) stehen in den Dateien auf `true`, wie auf dem Server.

## Aktualisieren

1. Wenn keine Sitzung läuft: im PocketBase-Dashboard ein Backup anlegen und herunterladen.
2. `/pb/pb_hooks` auf dem Server vollständig sichern, **außerhalb** von `/pb/pb_hooks`.
3. Die Dateien in einen Zwischenordner kopieren und die Prüfsummen vergleichen.
4. Zuerst die **beiden** neuen Migrationen nach `/pb/pb_migrations` kopieren, dann die Hooks ersetzen. Nur
   `pocketbase` neu starten. `pocketbase-inventur` und `/opt/pb_inventur` nie anfassen.
5. Prüfen: PocketBase läuft, `admin_2fa` und `users` haben die neuen Felder,
   alle Regeln von `admin_2fa` stehen auf „Superusers only“,
   und die Anmeldung mit dem bisherigen Gerät klappt. Danach die neue App veröffentlichen.

Bis die neue App online ist, klappt die Anmeldung mit den vorhandenen Passwörtern wie bisher. „Neues Handy
einrichten“ klappt noch nicht. **Bis dahin keine Passwörter für Mitglieder oder Strategieführung setzen und
keine Konten für sie anlegen:** Die alte App kann den Passwortwechsel nicht anzeigen, und sie kämen nicht hinein.

## Rechte für Mitglieder und Gäste (seit 1.12.2026 eingebaut)

Gehört zu `sip_rights.pb.js`, `sip_rights_lib.js`, `sip_rights_store.js` und `1796137200_sip_rights.js`.
Admin und Strategieführung arbeiten mit `sip_state`. Mitglieder und Gäste lesen nur die gefilterten Daten in
`sip_public` (Memes nur Mitglieder) und ihre eigenen Anträge in `sip_personal`. Ändern können sie nur über
`/api/sip/action`. Claims werden nach Namen gespeichert, deshalb braucht jedes Konto einen **eindeutigen Namen**.

**Nur in dieser Reihenfolge**, nie während einer Sitzung:

1. Backup machen. Prüfen, dass kein Konto in `users` die Rolle `presse` hat und kein Name doppelt vorkommt.
2. `pocketbase` stoppen, Migration und Hooks kopieren, wieder starten. Die alte App funktioniert weiter. Nach
   spätestens einer Minute müssen die drei Einträge in `sip_public` gefüllt sein.
3. Die neue App veröffentlichen und mit allen Rollen testen.
4. Erst dann in `sip_state` die Regeln **List**, **View** und **Update** auf diesen Wert setzen. **Create** und
   **Delete** bleiben auf „Superusers only“:

   ```
   @request.auth.collectionName = "users" && @request.auth.isDisabled = false && (@request.auth.role = "admin" || @request.auth.role = "strategie")
   ```

   Vor diesem Schritt sind die Rechte **noch nicht geschützt**. Vorher die bisherigen Regeln notieren. Danach
   müssen Mitglieder und Gäste, die noch die alte App offen haben, die Seite neu laden.

**Zurück:** zuerst die notierten Regeln von `sip_state` wiederherstellen, dann die alte App veröffentlichen und
zuletzt die drei `sip_rights`-Hooks entfernen und neu starten. `sip_public` und `sip_personal` können bleiben.
Mitglieder und Gäste können dann wieder alle Sitzungsdaten lesen und ändern. Der Wartungsmodus muss an bleiben.

## Admin-Konten sind geschützt

`sip_admin_protect.pb.js` sorgt dafür, dass nur der Superuser Admin-Konten anlegen, ändern oder löschen kann.
Über die App, die API und Links per E-Mail geht das nicht, auch nicht für Admins selbst. Passwort ändern: im
PocketBase-Dashboard in `users` das Konto öffnen, ein neues Passwort setzen und speichern. Alle Anmeldungen
dieses Kontos enden dadurch, die 2FA bleibt aktiv. Der Superuser-Zugang braucht deshalb ein eigenes, starkes
Passwort. Zurück: nur diese eine Datei aus `pb_hooks` verschieben und `pocketbase` neu starten. Dann können
angemeldete Admins Admin-Passwörter wieder über die API ändern.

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
- **Der Passwortwechsel macht Probleme:** `sip_password.pb.js` aus `pb_hooks` verschieben und `pocketbase` neu
  starten. Vorläufige Passwörter gelten dann wie normale. Bei einzelnen Konten kann der Superuser stattdessen in
  `users` das Häkchen bei `mustChangePassword` entfernen. Das Passwort dabei nicht ändern.
- **Speichern klappt nicht mehr (Fehler 428):** Dort läuft noch eine alte App-Version. Seite neu laden.

2FA schützt die Konten in `users`, nicht den Superuser-Zugang. Dafür bietet PocketBase eigene Einstellungen.
