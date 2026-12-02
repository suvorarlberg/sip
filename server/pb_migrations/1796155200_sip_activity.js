/// <reference path="../pb_data/types.d.ts" />
// Ablauf einer Sitzung: Wer hat wann was gemacht. Die Sitzung selbst behält nur die letzten
// Einträge, hier bleibt jeder Eintrag bis zum Archivieren. Geschrieben wird nur von
// pb_hooks/sip_activity.pb.js, gelesen über /api/sip/activity. Deshalb sind alle API-Regeln gesperrt.
migrate(
  (app) => {
    app.save(
      new Collection({
        type: "base",
        name: "sip_activity",
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          // id des Eintrags in der Sitzung, damit nichts doppelt gespeichert wird
          { name: "entryId", type: "text", required: true, max: 80 },
          { name: "sessionId", type: "text", required: true, max: 80 },
          // Zeitpunkt aus der Sitzung (ISO), nicht der Zeitpunkt des Speicherns
          { name: "at", type: "text", max: 40 },
          { name: "performedBy", type: "text", max: 200 },
          { name: "action", type: "text", max: 40 },
          { name: "antragId", type: "text", max: 80 },
          { name: "antragTitle", type: "text", max: 400 },
          { name: "details", type: "text", max: 2000 },
          { name: "created", type: "autodate", onCreate: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_sip_activity_entry ON sip_activity (entryId)",
          "CREATE INDEX idx_sip_activity_session ON sip_activity (sessionId, at)",
        ],
      }),
    );
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("sip_activity"));
  },
);
