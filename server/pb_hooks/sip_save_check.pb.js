/// <reference path="../pb_data/types.d.ts" />

// Verhindert, dass zwei Geräte sich beim fast gleichzeitigen Speichern überschreiben.
// Die App schickt in „X-SiP-Base“ mit, auf welchem Stand (Feld `updated`) ihre Änderung beruht.
// Hat inzwischen ein anderes Gerät gespeichert, antwortet der Server mit 409 und ändert nichts.
// Die App lädt dann neu, führt beide Änderungen zusammen und versucht es noch einmal.
onRecordUpdateRequest((e) => {
  // Erst auf true setzen, wenn überall die neue App-Version läuft. Danach werden Speicherversuche
  // alter Versionen (ohne X-SiP-Base) abgelehnt (428).
  const REQUIRE_BASE = false;

  // Änderungen im Dashboard bleiben möglich
  if (e.hasSuperuserAuth()) return e.next();

  const base = String(e.requestInfo().headers["x_sip_base"] || "");
  if (!base) {
    if (!REQUIRE_BASE) return e.next();
    return e.json(428, { status: 428, message: "Bitte die App neu laden.", sipSave: "outdated_app" });
  }

  // Vergleich und Speichern in EINER Transaktion: Dazwischen kann niemand anderes schreiben.
  const originalApp = e.app;
  let conflict = false;
  try {
    originalApp.runInTransaction((txApp) => {
      const current = txApp.findRecordById("sip_state", e.record.id);
      if (current.getString("updated") !== base) {
        conflict = true;
        return;
      }
      e.app = txApp;
      e.next();
    });
  } finally {
    e.app = originalApp;
  }

  if (conflict) return e.json(409, { status: 409, message: "Neuerer Stand auf dem Server.", sipSave: "conflict" });
}, "sip_state");
