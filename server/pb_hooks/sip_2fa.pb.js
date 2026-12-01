/// <reference path="../pb_data/types.d.ts" />

// Nach richtigem Passwort (oder anderer Anmeldung), aber BEVOR das Token herausgegeben wird.
// Token-Erneuerungen haben kein authMethod und brauchen keinen neuen Code.
onRecordAuthRequest((e) => {
  if (!e.authMethod) return e.next();

  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  const userId = e.record.id;
  // Kopfzeile „X-SiP-2FA“ (e.request gibt es in diesem Hook nicht)
  const code = String(e.requestInfo().headers["x_sip_2fa"] || "");
  let result = "ok";
  let setupAllowed = false;

  // In der Transaktion nie werfen, sonst ginge der Fehlversuchszähler verloren.
  e.app.runInTransaction((txApp) => {
    const entry = lib.find(txApp, userId);
    const isAdmin = e.record.getString("role") === "admin";
    // Nur ein Hinweis für die App. Ein Token gibt es auch bei erlaubter Einrichtung erst mit Code.
    setupAllowed = isAdmin && lib.isSetupAllowed(entry, Date.now());
    if (entry && entry.getBool("enabled")) {
      result = code ? lib.consumeCode(txApp, entry, code) : "required";
    } else if (lib.REQUIRE_2FA_FOR_ADMINS && isAdmin) {
      result = "setup_required";
    }
  });

  if (result !== "ok") {
    return e.json(401, { status: 401, message: "2FA", sip2fa: result, setupAllowed: setupAllowed });
  }
  return e.next();
}, "users");

// Häkchen „allow_setup“ des Superusers in ein Zeitfenster von 15 Minuten umwandeln
onRecordCreate((e) => {
  require(`${__hooks}/sip_2fa_lib.js`).applyAllowSetup(e.record);
  e.next();
}, "admin_2fa");

onRecordUpdate((e) => {
  require(`${__hooks}/sip_2fa_lib.js`).applyAllowSetup(e.record);
  e.next();
}, "admin_2fa");

// Wer neu Admin wird, muss sich neu anmelden. Alte Tokens (ohne 2FA) werden ungültig.
onRecordUpdate((e) => {
  if (e.record.getString("role") === "admin" && e.record.original().getString("role") !== "admin") {
    e.record.refreshTokenKey();
  }
  e.next();
}, "users");

routerAdd("GET", "/api/sip/2fa", (e) => {
  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  const entry = lib.find(e.app, e.auth.id);
  const enabled = !!entry && entry.getBool("enabled");
  return e.json(200, {
    enabled: enabled,
    codesLeft: enabled ? lib.readHashes(entry).length : 0,
    devices: enabled ? lib.listDevices(entry) : [],
  });
}, $apis.requireAuth("users"));

// Gerät hinzufügen, Schritt 1: Braucht das Passwort und, falls 2FA schon aktiv ist, einen Code.
routerAdd("POST", "/api/sip/2fa/devices/start", (e) => {
  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  if (e.auth.getString("role") !== "admin" || e.auth.getBool("isDisabled")) {
    return e.json(403, { status: 403, message: "Nur für Admins." });
  }
  const body = e.requestInfo().body;
  const passwordOk = e.auth.validatePassword(String(body.password || ""));
  const userId = e.auth.id;
  let result = "ok";
  let secret = "";

  e.app.runInTransaction((txApp) => {
    let entry = lib.find(txApp, userId);
    if (!entry) {
      entry = new Record(txApp.findCollectionByNameOrId("admin_2fa"));
      entry.set("user", userId);
    }
    const now = Date.now();
    if (lib.isLocked(entry, now)) {
      result = "locked";
    } else if (!passwordOk) {
      lib.registerFailure(txApp, entry, now);
      result = "password";
    } else if (entry.getBool("enabled")) {
      if (lib.readDevices(entry).length >= lib.MAX_DEVICES) result = "too_many";
      else result = lib.consumeCode(txApp, entry, String(body.code || ""));
    }
    if (result === "ok") secret = lib.startDevice(txApp, entry, body.name, false);
  });

  if (result !== "ok") return e.json(400, { status: 400, message: "2FA", sip2fa: result });
  return e.json(200, { secret: secret });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

// Gerät hinzufügen, Schritt 2: mit dem ersten App-Code des neuen Geräts bestätigen.
routerAdd("POST", "/api/sip/2fa/devices/confirm", (e) => {
  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  if (e.auth.getString("role") !== "admin" || e.auth.getBool("isDisabled")) {
    return e.json(403, { status: 403, message: "Nur für Admins." });
  }
  const code = String(e.requestInfo().body.code || "");
  const userId = e.auth.id;
  let outcome = { result: "expired" };

  e.app.runInTransaction((txApp) => {
    const entry = lib.find(txApp, userId);
    if (!entry) return;
    outcome = lib.confirmDevice(txApp, entry, code, false);
    // Erstes Gerät: alle Anmeldungen beenden, die es noch ohne 2FA gab
    if (outcome.result === "ok" && outcome.isFirst) {
      const user = txApp.findRecordById("users", userId);
      user.refreshTokenKey();
      txApp.save(user);
    }
  });

  if (outcome.result !== "ok") {
    return e.json(400, { status: 400, message: "2FA", sip2fa: outcome.result });
  }
  return e.json(200, { codes: outcome.codes, loggedOut: outcome.isFirst });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

// Gerät entfernen. Danach müssen sich alle Geräte dieses Kontos neu anmelden.
routerAdd("POST", "/api/sip/2fa/devices/remove", (e) => {
  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  const body = e.requestInfo().body;
  const passwordOk = e.auth.validatePassword(String(body.password || ""));
  const userId = e.auth.id;
  let result = "invalid";

  e.app.runInTransaction((txApp) => {
    const entry = lib.find(txApp, userId);
    if (!entry || !entry.getBool("enabled")) return;
    const now = Date.now();
    const devices = lib.readDevices(entry);
    if (lib.isLocked(entry, now)) {
      result = "locked";
    } else if (!passwordOk) {
      lib.registerFailure(txApp, entry, now);
      result = "password";
    } else if (!devices.some((d) => d.id === body.id)) {
      result = "not_found";
    } else if (devices.length === 1) {
      // Vor der Code-Prüfung, damit kein Code umsonst verbraucht wird
      result = "last_device";
    } else {
      result = lib.consumeCode(txApp, entry, String(body.code || ""));
      if (result === "ok") result = lib.removeDevice(txApp, entry, body.id);
      if (result === "ok") {
        const user = txApp.findRecordById("users", userId);
        user.refreshTokenKey();
        txApp.save(user);
      }
    }
  });

  if (result !== "ok") return e.json(400, { status: 400, message: "2FA", sip2fa: result });
  return e.json(200, { loggedOut: true });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

// Neue Notfallcodes. Die alten werden ungültig, die Geräte bleiben.
routerAdd("POST", "/api/sip/2fa/codes", (e) => {
  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  const code = String(e.requestInfo().body.code || "");
  const userId = e.auth.id;
  let result = "invalid";
  let codes = [];

  e.app.runInTransaction((txApp) => {
    const entry = lib.find(txApp, userId);
    if (!entry || !entry.getBool("enabled")) return;
    result = lib.consumeCode(txApp, entry, code);
    if (result === "ok") {
      codes = lib.newBackupCodes(entry);
      txApp.save(entry);
    }
  });

  if (result !== "ok") return e.json(400, { status: 400, message: "2FA", sip2fa: result });
  return e.json(200, { codes: codes });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

// Wiederherstellung oder erste Einrichtung eines neuen Admins. Funktioniert ohne Anmeldung, aber nur
// nach der Freigabe durch den Superuser und mit dem richtigen Passwort. Es gibt dabei KEIN Token:
// Anmelden kann man sich erst danach, mit Passwort und dem neuen Code.
routerAdd("POST", "/api/sip/2fa/recovery/start", (e) => {
  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  const body = e.requestInfo().body;
  let result = "not_allowed";
  let secret = "";

  e.app.runInTransaction((txApp) => {
    let user = null;
    try {
      user = txApp.findAuthRecordByEmail("users", String(body.identity || ""));
    } catch (_) {
      return; // Unbekanntes Konto: dieselbe Antwort wie ohne Freigabe
    }
    const entry = lib.find(txApp, user.id);
    result = lib.checkRecovery(txApp, entry, user, body.password);
    if (result === "ok") secret = lib.startDevice(txApp, entry, body.name, true);
  });

  if (result !== "ok") return e.json(400, { status: 400, message: "2FA", sip2fa: result });
  return e.json(200, { secret: secret });
}, $apis.bodyLimit(4096));

routerAdd("POST", "/api/sip/2fa/recovery/confirm", (e) => {
  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  const body = e.requestInfo().body;
  let outcome = { result: "not_allowed" };

  e.app.runInTransaction((txApp) => {
    let user = null;
    try {
      user = txApp.findAuthRecordByEmail("users", String(body.identity || ""));
    } catch (_) {
      return;
    }
    const entry = lib.find(txApp, user.id);
    outcome = { result: lib.checkRecovery(txApp, entry, user, body.password) };
    if (outcome.result !== "ok") return;
    outcome = lib.confirmDevice(txApp, entry, String(body.code || ""), true);
    if (outcome.result === "ok") {
      user.refreshTokenKey();
      txApp.save(user);
    }
  });

  if (outcome.result !== "ok") {
    return e.json(400, { status: 400, message: "2FA", sip2fa: outcome.result });
  }
  return e.json(200, { codes: outcome.codes });
}, $apis.bodyLimit(4096));
