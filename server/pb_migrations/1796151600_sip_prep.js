/// <reference path="../pb_data/types.d.ts" />
// „Anträge vorbereiten“: Hauptanträge, Nebenanträge und Wortmeldungen für die nächste Sitzung.
// Getrennt von der laufenden Sitzung. Lesen und Schreiben nur über pb_hooks/sip_prep.pb.js, das das
// Recht „prepare“ aus sip_settings.chatRights prüft. Deshalb sind alle API-Regeln gesperrt.
migrate(
  (app) => {
    app.save(
      new Collection({
        type: "base",
        name: "sip_prep",
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: "kind", type: "text", required: true, max: 20 },
          { name: "title", type: "text", max: 300 },
          { name: "author", type: "text", max: 200 },
          { name: "text", type: "text", max: 30000 },
          { name: "forderungspunkte", type: "json", maxSize: 30000 },
          { name: "begruendung", type: "text", max: 10000 },
          // Hauptantrag, zu dem ein Nebenantrag oder eine Wortmeldung gehört
          { name: "parent", type: "text", max: 15 },
          // Markierte Zeilen im Hauptantrag (0 = nichts markiert) und der markierte Text
          { name: "lineFrom", type: "number", onlyInt: true },
          { name: "lineTo", type: "number", onlyInt: true },
          { name: "excerpt", type: "text", max: 3000 },
          { name: "lineOrParagraph", type: "text", max: 120 },
          { name: "voteType", type: "text", max: 20 },
          // Wer einen Nebenantrag oder eine Wortmeldung in der Sitzung stellt (Name wie beim Claimen)
          { name: "claimedBy", type: "text", max: 120 },
          { name: "orderIndex", type: "number" },
          { name: "updatedBy", type: "text", max: 120 },
          { name: "created", type: "autodate", onCreate: true },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: ["CREATE INDEX idx_sip_prep_parent ON sip_prep (parent)"],
      }),
    );
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("sip_prep"));
  },
);
