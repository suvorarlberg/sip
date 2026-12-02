/// <reference path="../pb_data/types.d.ts" />

// Wartungsmodus ein- oder ausschalten und den Text ändern. Nur Admins, und jedes Mal mit dem eigenen
// Passwort. Falsche Passwörter zählen wie bei der 2FA und sperren nach mehreren Versuchen.
routerAdd("POST", "/api/sip/maintenance", (e) => {
  const twoFactor = require(`${__hooks}/sip_2fa_lib.js`);
  if (e.auth.getString("role") !== "admin" || e.auth.getBool("isDisabled")) {
    return e.json(403, { status: 403, message: "Nur für Admins." });
  }
  const body = e.requestInfo().body;
  const passwordOk = e.auth.validatePassword(String(body.password || ""));
  const userId = e.auth.id;
  const userName = e.auth.getString("name");
  let result = "ok";
  let saved = null;

  e.app.runInTransaction((txApp) => {
    const entry = twoFactor.find(txApp, userId);
    const now = Date.now();
    if (entry && twoFactor.isLocked(entry, now)) {
      result = "locked";
      return;
    }
    if (!passwordOk) {
      if (entry) twoFactor.registerFailure(txApp, entry, now);
      result = "password";
      return;
    }
    const record = txApp.findRecordById("sip_maintenance", "sipwartung00000");
    if (typeof body.active === "boolean") record.set("active", body.active);
    if (typeof body.message === "string") {
      record.set("message", body.message.replace(/\s+/g, " ").trim().slice(0, 200));
    }
    txApp.save(record);
    saved = { active: record.getBool("active"), message: record.getString("message") };
  });

  if (result !== "ok") {
    return e.json(400, { status: 400, message: "Wartung", sipMaintenance: result });
  }
  e.app.logger().info("Wartungsmodus geändert", "by", userName, "active", saved.active);
  return e.json(200, saved);
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));
