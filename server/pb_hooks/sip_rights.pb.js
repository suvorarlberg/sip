/// <reference path="../pb_data/types.d.ts" />

// Jede Minute abgleichen: nach dem Start, nach einem Update der Regeln oder falls eine Aktualisierung
// fehlgeschlagen ist. Gespeichert wird nur, wenn sich wirklich etwas geändert hat.
cronAdd("sip_rights_refresh", "* * * * *", () => {
  try {
    require(`${__hooks}/sip_rights_store.js`).refresh($app);
  } catch (err) {
    $app.logger().error("SiP-Rechte: Abgleich fehlgeschlagen", "error", String(err));
  }
});

// Nach jeder gespeicherten Änderung an der Sitzung. Ein Fehler hier darf das Speichern der Leitung
// nicht verhindern. Mitglieder sehen dann höchstens einen älteren, aber nie einen ungefilterten Stand.
onRecordAfterUpdateSuccess((e) => {
  const store = require(`${__hooks}/sip_rights_store.js`);
  if (e.record.id === store.FULL_ID || e.record.id === store.LIVE_ID) {
    try {
      store.refresh($app);
    } catch (err) {
      $app.logger().error("SiP-Rechte: Aktualisierung fehlgeschlagen", "error", String(err));
    }
  }
  e.next();
}, "sip_state");

// Einzige Möglichkeit für Mitglieder und Gäste, etwas zu ändern. Wer sie sind und was sie dürfen,
// kommt immer aus der Anmeldung. Jede Aktion läuft in einer Transaktion auf dem aktuellen Stand.
routerAdd("POST", "/api/sip/action", (e) => {
  const lib = require(`${__hooks}/sip_rights_lib.js`);
  const store = require(`${__hooks}/sip_rights_store.js`);
  // Als reines JSON lesen, damit verschachtelte Werte normale JavaScript-Objekte sind
  const action = JSON.parse(JSON.stringify(e.requestInfo().body || {}));
  const authId = e.auth.id;
  let outcome = { result: "forbidden" };

  e.app.runInTransaction((txApp) => {
    const user = txApp.findRecordById("users", authId);
    const expires = user.getString("expiresAt");
    const expired = expires && new Date(expires.replace(" ", "T")).getTime() < Date.now();
    if (user.getBool("isDisabled") || expired) return;

    const liveRecord = txApp.findRecordById("sip_state", store.LIVE_ID);
    const live = store.readPayload(liveRecord);
    const full = store.readPayload(txApp.findRecordById("sip_state", store.FULL_ID));
    const me = { id: user.id, name: user.getString("name"), role: user.getString("role") };
    // Rechte für Nachrichten an alle, wie bei den Chats im Admin-Bereich eingestellt
    let stored = null;
    try {
      stored = JSON.parse(txApp.findRecordById("sip_settings", "sipsettings0000").getString("chatRights") || "null");
    } catch (_) {
      stored = null;
    }
    const rights = require(`${__hooks}/sip_chats_lib.js`).rightsFor(stored, me);
    outcome = lib.applyAction(full, live, me, action, () => $security.randomString(15), rights);
    if (outcome.result === "ok" && !outcome.unchanged) {
      liveRecord.set("payload", JSON.stringify(live));
      txApp.save(liveRecord);
    }
  });

  if (outcome.result !== "ok") {
    const status = outcome.result === "forbidden" ? 403 : outcome.result === "taken" ? 409 : 400;
    return e.json(status, { status: status, message: "Aktion", sipAction: outcome.result });
  }
  return e.json(200, { id: outcome.id || "" });
}, $apis.requireAuth("users"), $apis.bodyLimit(700000));
