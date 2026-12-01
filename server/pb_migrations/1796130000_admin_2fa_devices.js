/// <reference path="../pb_data/types.d.ts" />
// Mehrere Geräte pro Konto und zeitlich begrenzte Wiederherstellung. Ändert keine vorhandenen Werte:
// Der bisherige Schlüssel gilt automatisch als erstes Gerät, die Notfallcodes bleiben gültig.
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId("admin_2fa");
    c.fields.add(new TextField({ name: "devices", hidden: true, max: 5000 }));
    c.fields.add(new TextField({ name: "pending_device", hidden: true, max: 1000 }));
    c.fields.add(new TextField({ name: "code_key", hidden: true, max: 200 }));
    c.fields.add(new NumberField({ name: "setup_until" }));
    // Hier setzt der Superuser das Häkchen, um eine neue Einrichtung zu erlauben
    c.fields.add(new BoolField({ name: "allow_setup" }));
    app.save(c);
  },
  (app) => {
    const c = app.findCollectionByNameOrId("admin_2fa");
    for (const name of ["devices", "pending_device", "code_key", "setup_until", "allow_setup"]) {
      c.fields.removeByName(name);
    }
    app.save(c);
  },
);
