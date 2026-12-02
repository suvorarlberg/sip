/// <reference path="../pb_data/types.d.ts" />
// Wartungsmodus und Text für die Wiederverfügbarkeit. Alle dürfen ihn lesen, auch ohne Anmeldung,
// weil die Wartungsseite vor der Anmeldung erscheint. Ändern geht nur über /api/sip/maintenance
// (Admin mit Passwort) oder als Superuser im Dashboard.
migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "sip_maintenance",
      listRule: "",
      viewRule: "",
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "active", type: "bool" },
        { name: "message", type: "text", max: 200 },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
    });
    app.save(collection);

    // Startet eingeschaltet, so wie die App bisher
    const record = new Record(collection);
    record.set("id", "sipwartung00000");
    record.set("active", true);
    record.set("message", "Bevor Jerry heiratet");
    app.save(record);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("sip_maintenance"));
  },
);
