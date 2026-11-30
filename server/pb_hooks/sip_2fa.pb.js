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

  // In der Transaktion nie werfen, sonst ginge der Fehlversuchszähler verloren.
  e.app.runInTransaction((txApp) => {
    const entry = lib.find(txApp, userId);
    if (entry && entry.getBool("enabled")) {
      result = code ? lib.consumeCode(txApp, entry, code) : "required";
    } else if (lib.REQUIRE_2FA_FOR_ADMINS && e.record.getString("role") === "admin") {
      result = "setup_required";
    }
  });

  if (result !== "ok") return e.json(401, { status: 401, message: "2FA", sip2fa: result });
  return e.next();
}, "users");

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
  return e.json(200, { enabled: enabled, codesLeft: enabled ? lib.readHashes(entry).length : 0 });
}, $apis.requireAuth("users"));

// Schritt 1: neuen Schlüssel vorbereiten. Braucht das Passwort und, falls 2FA schon aktiv ist, einen Code.
routerAdd("POST", "/api/sip/2fa/setup", (e) => {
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
      result = lib.consumeCode(txApp, entry, body.code);
    }
    if (result === "ok") {
      secret = lib.newSecret();
      entry.set("pending_secret", secret);
      txApp.save(entry);
    }
  });

  if (result !== "ok") return e.json(400, { status: 400, message: "2FA", sip2fa: result });
  return e.json(200, { secret: secret });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

// Schritt 2: mit einem App-Code bestätigen. Erst jetzt gilt der neue Schlüssel.
routerAdd("POST", "/api/sip/2fa/confirm", (e) => {
  const lib = require(`${__hooks}/sip_2fa_lib.js`);
  if (e.auth.getString("role") !== "admin" || e.auth.getBool("isDisabled")) {
    return e.json(403, { status: 403, message: "Nur für Admins." });
  }
  const code = String(e.requestInfo().body.code || "");
  const userId = e.auth.id;
  let codes = null;

  e.app.runInTransaction((txApp) => {
    const entry = lib.find(txApp, userId);
    const pending = entry ? entry.getString("pending_secret") : "";
    const step = lib.matchTotp(pending, code, 0, Date.now());
    if (!step) return;
    entry.set("secret", pending);
    entry.set("pending_secret", "");
    entry.set("enabled", true);
    entry.set("last_step", step);
    entry.set("failed", 0);
    entry.set("locked_until", 0);
    const fresh = lib.newBackupCodes(entry);
    txApp.save(entry);
    // Alle bisherigen Anmeldungen dieses Kontos beenden
    const user = txApp.findRecordById("users", userId);
    user.refreshTokenKey();
    txApp.save(user);
    codes = fresh;
  });

  if (!codes) return e.json(400, { status: 400, message: "2FA", sip2fa: "invalid" });
  return e.json(200, { codes: codes });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

// Neue Notfallcodes. Die alten werden ungültig.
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
