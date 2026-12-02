/// <reference path="../pb_data/types.d.ts" />
// Chats zwischen zwei Personen und Gruppen. Lesen dürfen nur die Beteiligten, auch Admins nicht.
// Anlegen, Schreiben und Löschen geht nur über die Routen in pb_hooks/sip_chats.pb.js, die die
// Rechte prüfen. Die Rechte selbst stehen in sip_settings (Feld chatRights).
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");
    const active = '@request.auth.collectionName = "users" && @request.auth.isDisabled = false';
    const dates = () => [
      { name: "created", type: "autodate", onCreate: true },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];

    const memberRule = active + " && members.id ?= @request.auth.id";
    const chats = new Collection({
      type: "base",
      name: "sip_chats",
      listRule: memberRule,
      viewRule: memberRule,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "isGroup", type: "bool" },
        { name: "name", type: "text", max: 80 },
        {
          name: "members", type: "relation", required: true, maxSelect: 200, cascadeDelete: false,
          collectionId: users.id,
        },
        { name: "createdBy", type: "relation", maxSelect: 1, collectionId: users.id },
        // Für Einzelchats: beide Kennungen sortiert, damit es pro Paar nur einen Chat gibt
        { name: "pairKey", type: "text", max: 40 },
        { name: "lastMessageAt", type: "date" },
      ].concat(dates()),
    });
    app.save(chats);
    chats.indexes = [
      "CREATE UNIQUE INDEX idx_sip_chats_pair ON sip_chats (pairKey) WHERE pairKey != ''",
    ];
    app.save(chats);

    const messageRule = active + " && chat.members.id ?= @request.auth.id";
    app.save(
      new Collection({
        type: "base",
        name: "sip_chat_messages",
        listRule: messageRule,
        viewRule: messageRule,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: "chat", type: "relation", required: true, maxSelect: 1, cascadeDelete: true,
            collectionId: chats.id,
          },
          { name: "author", type: "relation", maxSelect: 1, collectionId: users.id },
          { name: "authorName", type: "text", max: 120 },
          { name: "text", type: "text", required: true, max: 2000 },
        ].concat(dates()),
        indexes: ["CREATE INDEX idx_sip_chat_messages_chat ON sip_chat_messages (chat, created)"],
      }),
    );

    const settings = app.findCollectionByNameOrId("sip_settings");
    settings.fields.add(new JSONField({ name: "chatRights", maxSize: 200000 }));
    app.save(settings);
  },
  (app) => {
    const settings = app.findCollectionByNameOrId("sip_settings");
    settings.fields.removeByName("chatRights");
    app.save(settings);
    app.delete(app.findCollectionByNameOrId("sip_chat_messages"));
    app.delete(app.findCollectionByNameOrId("sip_chats"));
  },
);
