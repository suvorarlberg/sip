/// <reference path="../pb_data/types.d.ts" />
// Vorhandene Konten bleiben unverändert (Häkchen aus). Nur Admins dürfen das Feld laut Regeln ändern.
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.add(new BoolField({ name: "mustChangePassword" }));
    app.save(users);
  },
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    users.fields.removeByName("mustChangePassword");
    app.save(users);
  },
);
