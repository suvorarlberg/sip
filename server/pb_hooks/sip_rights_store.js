// Schreibt die gefilterten Daten. Wird per require() geladen. Regeln: sip_rights_lib.js

const FULL_ID = "currentsession0";
const LIVE_ID = "siplivestate000";
const PUBLIC_IDS = { content: "sippubliccont00", live: "sippubliclive00", memes: "sippublicmemes0" };

function readPayload(record) {
  return JSON.parse(record.getString("payload") || "{}") || {};
}

function findOrNull(app, collection, id) {
  try {
    return app.findRecordById(collection, id);
  } catch (_) {
    return null;
  }
}

/** Nur bei echten Änderungen speichern, sonst laden alle Geräte umsonst neu. */
function saveIfChanged(app, record, payload) {
  const next = JSON.stringify(payload);
  if (record.getString("payload") === next) return false;
  record.set("payload", next);
  app.save(record);
  return true;
}

/**
 * Berechnet alles neu, immer aus dem aktuellen Datenbankstand. Dank der Transaktion kann ein
 * älterer Durchlauf keinen neueren überschreiben.
 */
function refresh(app) {
  const lib = require(`${__hooks}/sip_rights_lib.js`);
  app.runInTransaction((txApp) => {
    const full = findOrNull(txApp, "sip_state", FULL_ID);
    const live = findOrNull(txApp, "sip_state", LIVE_ID);
    if (!full || !live) return;
    const result = lib.project(readPayload(full), readPayload(live));

    const collection = txApp.findCollectionByNameOrId("sip_public");
    Object.keys(PUBLIC_IDS).forEach((key) => {
      let record = findOrNull(txApp, "sip_public", PUBLIC_IDS[key]);
      if (!record) {
        record = new Record(collection);
        record.set("id", PUBLIC_IDS[key]);
      }
      saveIfChanged(txApp, record, result[key]);
    });

    const remaining = Object.assign({}, result.personal);
    txApp.findAllRecords("sip_personal").forEach((record) => {
      const userId = record.getString("user");
      if (remaining[userId]) saveIfChanged(txApp, record, remaining[userId]);
      else txApp.delete(record);
      delete remaining[userId];
    });
    const personal = txApp.findCollectionByNameOrId("sip_personal");
    Object.keys(remaining).forEach((userId) => {
      if (!findOrNull(txApp, "users", userId)) return; // Konto wurde gelöscht
      const record = new Record(personal);
      record.set("user", userId);
      saveIfChanged(txApp, record, remaining[userId]);
    });
  });
}

module.exports = { FULL_ID, LIVE_ID, readPayload, refresh };
