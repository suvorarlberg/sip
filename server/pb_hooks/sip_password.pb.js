/// <reference path="../pb_data/types.d.ts" />

// Setzt jemand anderes (Admin oder Superuser) ein Passwort, ist es nur vorläufig: Mitglieder und
// Strategieführung müssen es bei der nächsten Anmeldung ändern. Das entscheidet der Server.
onRecordCreateRequest((e) => {
  const lib = require(`${__hooks}/sip_password_lib.js`);
  e.record.set("mustChangePassword", lib.mustChangeFor(e.record.getString("role")));
  e.next();
}, "users");

onRecordUpdateRequest((e) => {
  const lib = require(`${__hooks}/sip_password_lib.js`);
  if (e.requestInfo().body.password) {
    e.record.set("mustChangePassword", lib.mustChangeFor(e.record.getString("role")));
  }
  e.next();
}, "users");

// Mit einem vorläufigen Passwort gibt es KEIN Token, sondern nur die Aufforderung, es zu ändern.
onRecordAuthRequest((e) => {
  const lib = require(`${__hooks}/sip_password_lib.js`);
  if (lib.mustChange(e.record)) {
    return e.json(401, { status: 401, message: "Passwort ändern", sipPassword: "change_required" });
  }
  return e.next();
}, "users");

// Vorläufiges Passwort durch ein eigenes ersetzen. Ohne Anmeldung, aber nur mit dem richtigen
// vorläufigen Passwort und nur, solange die Änderung aussteht. Danach meldet man sich normal an.
routerAdd("POST", "/api/sip/password", (e) => {
  const lib = require(`${__hooks}/sip_password_lib.js`);
  const body = e.requestInfo().body;
  const oldPassword = String(body.oldPassword || "");
  const newPassword = String(body.newPassword || "");
  let result = "invalid"; // Dieselbe Antwort, egal was nicht stimmt (Konto, Passwort oder Status)

  e.app.runInTransaction((txApp) => {
    let user = null;
    try {
      user = txApp.findAuthRecordByEmail("users", String(body.identity || ""));
    } catch (_) {
      return;
    }
    const expires = user.getString("expiresAt");
    const expired = expires && new Date(expires.replace(" ", "T")).getTime() < Date.now();
    if (!lib.mustChange(user) || user.getBool("isDisabled") || expired) return;
    if (!user.validatePassword(oldPassword)) return;

    result = lib.checkNewPassword(oldPassword, newPassword);
    if (result !== "ok") return;
    user.setPassword(newPassword); // macht auch alle bisherigen Anmeldungen ungültig
    user.set("mustChangePassword", false);
    txApp.save(user);
  });

  if (result !== "ok") {
    return e.json(400, { status: 400, message: "Passwort", sipPassword: result });
  }
  return e.json(200, { changed: true });
}, $apis.bodyLimit(4096));
