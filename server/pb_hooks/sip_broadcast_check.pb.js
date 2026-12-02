/// <reference path="../pb_data/types.d.ts" />

// Auch Admin und Strategieführung brauchen für Nachrichten an alle die Rechte aus dem Admin-Bereich.
// Sie speichern den Live-Stand direkt. Deshalb vergleicht der Server hier alten und neuen Stand.
onRecordUpdateRequest((e) => {
  if (e.hasSuperuserAuth() || e.record.id !== "siplivestate000") return e.next();
  const lib = require(`${__hooks}/sip_chats_lib.js`);
  const ctx = lib.context(e);
  const parse = (record) => {
    try {
      return JSON.parse(record.getString("payload") || "null");
    } catch (_) {
      return null;
    }
  };
  const violation = lib.broadcastViolation(parse(e.record.original()), parse(e.record), ctx.rights);
  if (violation) {
    return e.json(403, {
      status: 403,
      message: "Für Nachrichten an alle fehlt das Recht.",
      sipSave: "broadcast_forbidden",
      right: violation,
    });
  }
  return e.next();
}, "sip_state");
