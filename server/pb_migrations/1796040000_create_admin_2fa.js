/// <reference path="../pb_data/types.d.ts" />
// Geheime 2FA-Daten. Alle API-Regeln sind null: Nur Superuser und pb_hooks haben Zugriff.
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    app.save(
      new Collection({
        type: "base",
        name: "admin_2fa",
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: "user", type: "relation", required: true, maxSelect: 1, cascadeDelete: true, collectionId: users.id },
          { name: "enabled", type: "bool" },
          { name: "secret", type: "text", hidden: true },
          { name: "pending_secret", type: "text", hidden: true },
          { name: "code_hashes", type: "text", hidden: true, max: 5000 },
          { name: "last_step", type: "number" },
          { name: "failed", type: "number" },
          { name: "locked_until", type: "number" },
        ],
        indexes: ["CREATE UNIQUE INDEX idx_admin_2fa_user ON admin_2fa (user)"],
      }),
    );
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("admin_2fa"));
  },
);
