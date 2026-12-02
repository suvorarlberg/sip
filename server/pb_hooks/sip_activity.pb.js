/// <reference path="../pb_data/types.d.ts" />

// Ablauf der Sitzung: Jeder Eintrag im gespeicherten Stand kommt zusätzlich in sip_activity.
// Die Sitzung selbst behält nur die letzten 30. Ein Fehler hier darf das Speichern nie verhindern.
onRecordAfterUpdateSuccess((e) => {
  try {
    require(`${__hooks}/sip_activity_lib.js`).collect($app, e.record);
  } catch (err) {
    $app.logger().error("SiP-Ablauf: Speichern fehlgeschlagen", "error", String(err));
  }
  e.next();
}, "sip_state");
onRecordAfterCreateSuccess((e) => {
  try {
    require(`${__hooks}/sip_activity_lib.js`).collect($app, e.record);
  } catch (err) {
    $app.logger().error("SiP-Ablauf: Speichern fehlgeschlagen", "error", String(err));
  }
  e.next();
}, "sip_state");

// Ganzer Ablauf einer Sitzung, für das Protokoll. Nur für die Strategieführung.
routerAdd("GET", "/api/sip/activity", (e) => {
  const lib = require(`${__hooks}/sip_activity_lib.js`);
  lib.requireLeader(e);
  const sessionId = e.request.url.query().get("session");
  if (!lib.isSessionId(sessionId)) return e.json(400, { message: "Sitzung fehlt." });
  return e.json(200, { items: lib.list(e.app, sessionId) });
}, $apis.requireAuth("users"));

// Nach dem Archivieren: Dateien und Ablauf der alten Sitzung vom Server löschen.
// Mit goOnly: nur die Geschäftsordnung in die laufende Sitzung übernehmen, nichts löschen.
routerAdd("POST", "/api/sip/session/cleanup", (e) => {
  const lib = require(`${__hooks}/sip_activity_lib.js`);
  lib.requireLeader(e);
  const body = JSON.parse(JSON.stringify(e.requestInfo().body || {}));
  if (!lib.isSessionId(body.sessionId)) return e.json(400, { message: "Sitzung fehlt." });
  // Die laufende Sitzung wird nie aufgeräumt. Maßgeblich ist der Live-Stand: Die App speichert ihn
  // sofort, die ganze Sitzung (currentsession0) erst kurz danach.
  const sessionOf = (id, key) => {
    try {
      return JSON.parse(e.app.findRecordById("sip_state", id).getString("payload") || "{}")[key] || "";
    } catch (_) {
      return "";
    }
  };
  const current = sessionOf(lib.LIVE_ID, "sessionId") || sessionOf(lib.FULL_ID, "id");
  if (body.sessionId === current) return e.json(400, { message: "Die laufende Sitzung kann nicht aufgeräumt werden." });
  const keep = lib.isSessionId(body.keepGoFor) ? body.keepGoFor : current;
  return e.json(200, lib.cleanup(e.app, body.sessionId, keep, body.goOnly === true));
}, $apis.requireAuth("users"));
