/// <reference path="../pb_data/types.d.ts" />
// Ablauf der Sitzung dauerhaft speichern und beim Archivieren aufräumen. Die Routen und Hooks
// stehen in sip_activity.pb.js, weil Routen nichts außerhalb dieser Datei sehen.

const FULL_ID = "currentsession0";
const LIVE_ID = "siplivestate000";
const MAX_PER_SAVE = 600;
const MAX_LIST = 5000;

function text(value, max) {
  return String(value == null ? "" : value).slice(0, max);
}

/** Einträge aus einem gespeicherten Stand der Sitzung, nur gültige */
function entriesOf(payload) {
  const sessionId = text(payload && (payload.sessionId || payload.id), 80);
  const log = payload && Array.isArray(payload.activityLog) ? payload.activityLog : [];
  if (!sessionId) return { sessionId: "", entries: [] };
  const entries = log
    .slice(0, MAX_PER_SAVE)
    .filter((e) => e && typeof e.id === "string" && e.id && typeof e.timestamp === "string")
    .map((e) => ({
      entryId: text(e.id, 80),
      at: text(e.timestamp, 40),
      performedBy: text(e.performedBy, 200),
      action: text(e.action, 40),
      antragId: text(e.antragId, 80),
      antragTitle: text(e.antragTitle, 400),
      details: text(e.details, 2000),
    }));
  return { sessionId: sessionId, entries: entries };
}

/** Speichert neue Einträge. Was schon da ist (gleiche entryId), bleibt unverändert. */
function collect(app, record) {
  if (record.id !== FULL_ID && record.id !== LIVE_ID) return 0;
  let payload = null;
  try {
    payload = JSON.parse(record.getString("payload") || "null");
  } catch (_) {
    return 0;
  }
  const found = entriesOf(payload);
  if (!found.entries.length) return 0;
  const ids = found.entries.map((e) => e.entryId);
  const known = {};
  // In Gruppen nachschauen, was es schon gibt
  for (let i = 0; i < ids.length; i += 100) {
    const params = {};
    const parts = ids.slice(i, i + 100).map((id, n) => {
      params["e" + n] = id;
      return "entryId = {:e" + n + "}";
    });
    app.findRecordsByFilter("sip_activity", parts.join(" || "), "", 100, 0, params).forEach((r) => {
      known[r.getString("entryId")] = true;
    });
  }
  const collection = app.findCollectionByNameOrId("sip_activity");
  let added = 0;
  found.entries.forEach((entry) => {
    if (known[entry.entryId]) return;
    known[entry.entryId] = true;
    const r = new Record(collection);
    r.set("sessionId", found.sessionId);
    Object.keys(entry).forEach((key) => r.set(key, entry[key]));
    app.save(r);
    added++;
  });
  return added;
}

/** Nur die Leitung (admin und strategie), nicht gesperrt und nicht abgelaufen */
function requireLeader(e) {
  const user = e.app.findRecordById("users", e.auth.id);
  const expires = user.getString("expiresAt");
  const expired = expires && new Date(expires.replace(" ", "T")).getTime() < Date.now();
  const role = user.getString("role");
  if (user.getBool("isDisabled") || expired || (role !== "admin" && role !== "strategie")) {
    throw new ForbiddenError("Das darf nur die Strategieführung.");
  }
  return user;
}

function isSessionId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
}

function list(app, sessionId) {
  return app
    .findRecordsByFilter("sip_activity", "sessionId = {:s}", "at", MAX_LIST, 0, { s: sessionId })
    .map((r) => ({
      id: r.getString("entryId"),
      timestamp: r.getString("at"),
      performedBy: r.getString("performedBy"),
      action: r.getString("action"),
      antragId: r.getString("antragId") || undefined,
      antragTitle: r.getString("antragTitle") || undefined,
      details: r.getString("details"),
    }));
}

/**
 * Nach dem Archivieren: Dateien und Ablauf der alten Sitzung löschen. Die neueste Geschäftsordnung
 * zieht in die neue Sitzung um, wenn diese noch keine hat. Mit `goOnly` wird nur sie umgezogen.
 */
function cleanup(app, sessionId, keepGoFor, goOnly) {
  const result = { documents: 0, entries: 0, goMoved: false };
  app.runInTransaction((txApp) => {
    const docs = txApp.findRecordsByFilter("sip_documents", "session_id = {:s}", "-@rowid", 1000, 0, { s: sessionId });
    let moveGo = null;
    if (keepGoFor && keepGoFor !== sessionId) {
      const newHasGo = txApp.findRecordsByFilter(
        "sip_documents", "session_id = {:n} && doc_type = 'go'", "", 1, 0, { n: keepGoFor }).length > 0;
      if (!newHasGo) moveGo = docs.find((d) => d.getString("doc_type") === "go") || null;
    }
    docs.forEach((doc) => {
      if (moveGo && doc.id === moveGo.id) {
        doc.set("session_id", keepGoFor);
        txApp.save(doc);
        result.goMoved = true;
        return;
      }
      if (goOnly) return;
      txApp.delete(doc);
      result.documents++;
    });
    if (goOnly) return;
    txApp.findRecordsByFilter("sip_activity", "sessionId = {:s}", "", MAX_LIST, 0, { s: sessionId }).forEach((r) => {
      txApp.delete(r);
      result.entries++;
    });
  });
  return result;
}

module.exports = { FULL_ID, LIVE_ID, entriesOf, collect, requireLeader, isSessionId, list, cleanup };
