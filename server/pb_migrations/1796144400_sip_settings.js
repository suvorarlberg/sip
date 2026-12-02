/// <reference path="../pb_data/types.d.ts" />
// Gemeinsame Einstellungen der App, zurzeit die sichtbaren Bereiche je Rolle. Lesen dürfen alle
// angemeldeten Konten (die App blendet damit Reiter aus), ändern nur Admins. Was eine Rolle wirklich
// an Daten bekommt, entscheiden weiter die Regeln und Hooks von sip_state.
migrate(
  (app) => {
    const signedIn =
      '@request.auth.collectionName = "users" && @request.auth.isDisabled = false';
    const collection = new Collection({
      type: "base",
      name: "sip_settings",
      listRule: signedIn,
      viewRule: signedIn,
      createRule: null,
      updateRule: signedIn + ' && @request.auth.role = "admin"',
      deleteRule: null,
      fields: [
        { name: "roleTabAccess", type: "json", maxSize: 20000 },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
    });
    app.save(collection);

    // Leer bedeutet: die Voreinstellung der App gilt
    const record = new Record(collection);
    record.set("id", "sipsettings0000");
    app.save(record);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("sip_settings"));
  },
);
