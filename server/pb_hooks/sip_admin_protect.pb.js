/// <reference path="../pb_data/types.d.ts" />

// Admin-Konten (Passwort, Rolle, Name, Sperre …) kann nur der Superuser im PocketBase-Dashboard
// anlegen, ändern oder löschen. Auch andere Admins und der Admin selbst können es über die App und
// die API nicht. Eine gestohlene Admin-Anmeldung reicht damit nicht, um ein Admin-Konto zu übernehmen.
// Geräte und Notfallcodes der 2FA liegen in `admin_2fa` und sind davon nicht betroffen.
onRecordCreateRequest((e) => {
  if (!e.hasSuperuserAuth() && e.record.getString("role") === "admin") {
    throw new ForbiddenError("Admin-Konten können nur im PocketBase-Dashboard angelegt werden.");
  }
  e.next();
}, "users");

onRecordUpdateRequest((e) => {
  // Auch die bisherige Rolle prüfen, damit man sie nicht zuerst herabstufen kann
  const isAdmin =
    e.record.original().getString("role") === "admin" || e.record.getString("role") === "admin";
  if (!e.hasSuperuserAuth() && isAdmin) {
    throw new ForbiddenError("Admin-Konten können nur im PocketBase-Dashboard geändert werden.");
  }
  e.next();
}, "users");

onRecordDeleteRequest((e) => {
  if (!e.hasSuperuserAuth() && e.record.getString("role") === "admin") {
    throw new ForbiddenError("Admin-Konten können nur im PocketBase-Dashboard gelöscht werden.");
  }
  e.next();
}, "users");

// Auch nicht über einen Link per E-Mail. Sonst würde der Zugriff auf das Postfach reichen.
onRecordConfirmPasswordResetRequest((e) => {
  if (e.record.getString("role") === "admin") {
    throw new ForbiddenError("Admin-Passwörter können nur im PocketBase-Dashboard geändert werden.");
  }
  e.next();
}, "users");

onRecordConfirmEmailChangeRequest((e) => {
  if (e.record.getString("role") === "admin") {
    throw new ForbiddenError("Admin-Konten können nur im PocketBase-Dashboard geändert werden.");
  }
  e.next();
}, "users");
