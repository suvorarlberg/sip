/// <reference path="../pb_data/types.d.ts" />
// Gefilterte Daten für Mitglieder und Gäste. Befüllt werden sie nur von pb_hooks/sip_rights.pb.js.
// Die Regeln von `sip_state` ändert diese Migration NICHT. Das passiert erst mit der neuen App.
migrate(
  (app) => {
    const signedIn = '@request.auth.collectionName = "users" && @request.auth.isDisabled = false';
    const dates = () => [
      { name: "created", type: "autodate", onCreate: true },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];
    // Memes bekommen Gäste nicht
    const publicRule =
      signedIn + ' && (id != "sippublicmemes0" || @request.auth.role = "mitglied"' +
      ' || @request.auth.role = "strategie" || @request.auth.role = "admin")';

    const publicData = new Collection({
      type: "base",
      name: "sip_public",
      listRule: publicRule,
      viewRule: publicRule,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [{ name: "payload", type: "json", maxSize: 10000000 }].concat(dates()),
    });
    app.save(publicData);

    const ownRule = signedIn + " && user = @request.auth.id";
    app.save(
      new Collection({
        type: "base",
        name: "sip_personal",
        listRule: ownRule,
        viewRule: ownRule,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: "user", type: "relation", required: true, maxSelect: 1, cascadeDelete: true,
            collectionId: app.findCollectionByNameOrId("users").id,
          },
          { name: "payload", type: "json", maxSize: 5000000 },
        ].concat(dates()),
        indexes: ["CREATE UNIQUE INDEX idx_sip_personal_user ON sip_personal (user)"],
      }),
    );
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("sip_personal"));
    app.delete(app.findCollectionByNameOrId("sip_public"));
  },
);
