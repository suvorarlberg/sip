/// <reference path="../pb_data/types.d.ts" />

// „Anträge vorbereiten“. Alles nur mit dem Recht „prepare“ (sip_settings.chatRights, Voreinstellung:
// nur Admins). Die Collection sip_prep ist für alle anderen Wege gesperrt.
// Hilfsfunktionen stehen in sip_prep_lib.js, weil Routen nichts außerhalb sehen.

// Alle Einträge
routerAdd("GET", "/api/sip/prep", (e) => {
  const ctx = require(`${__hooks}/sip_prep_lib.js`).context(e);
  const records = e.app.findRecordsByFilter("sip_prep", "id != ''", "orderIndex,created", ctx.prep.MAX_ITEMS, 0);
  return e.json(200, { items: records.map((r) => ctx.prep.toJson(r)) });
}, $apis.requireAuth("users"));

// Neu anlegen (ohne id) oder ändern (mit id)
routerAdd("POST", "/api/sip/prep/save", (e) => {
  const ctx = require(`${__hooks}/sip_prep_lib.js`).context(e);
  const body = ctx.body(e);
  const checked = ctx.prep.cleanItem(body.item);
  if (checked.error) return e.json(400, { message: checked.error, sipPrep: "invalid" });
  const item = checked.item;
  if (item.parent) {
    let parent = null;
    try {
      parent = e.app.findRecordById("sip_prep", item.parent);
    } catch (_) {
      parent = null;
    }
    if (!parent || parent.getString("kind") !== "HAUPTANTRAG") {
      return e.json(400, { message: "Den Hauptantrag gibt es nicht mehr.", sipPrep: "parent" });
    }
  }
  const id = body.item && body.item.id;
  let record;
  if (id) {
    if (!ctx.prep.isId(id)) return e.json(400, { message: "Ungültiger Eintrag.", sipPrep: "invalid" });
    try {
      record = e.app.findRecordById("sip_prep", id);
    } catch (_) {
      return e.json(404, { message: "Den Eintrag gibt es nicht mehr.", sipPrep: "missing" });
    }
    // Ein Hauptantrag mit Nebenanträgen bleibt ein Hauptantrag
    if (record.getString("kind") === "HAUPTANTRAG" && item.kind !== "HAUPTANTRAG") {
      return e.json(400, { message: "Die Art eines Hauptantrags kann nicht geändert werden.", sipPrep: "kind" });
    }
  } else {
    if (e.app.countRecords("sip_prep") >= ctx.prep.MAX_ITEMS) {
      return e.json(400, { message: "Es sind schon zu viele Einträge.", sipPrep: "full" });
    }
    record = new Record(e.app.findCollectionByNameOrId("sip_prep"));
  }
  ctx.prep.apply(record, item, ctx.me.name);
  e.app.save(record);
  return e.json(200, { item: ctx.prep.toJson(record) });
}, $apis.requireAuth("users"), $apis.bodyLimit(200000));

// Löschen. Bei einem Hauptantrag auch alles, was dazugehört.
routerAdd("POST", "/api/sip/prep/delete", (e) => {
  const ctx = require(`${__hooks}/sip_prep_lib.js`).context(e);
  const id = ctx.body(e).id;
  if (!ctx.prep.isId(id)) return e.json(400, { message: "Ungültiger Eintrag.", sipPrep: "invalid" });
  e.app.runInTransaction((txApp) => {
    let record = null;
    try {
      record = txApp.findRecordById("sip_prep", id);
    } catch (_) {
      return;
    }
    for (const child of txApp.findRecordsByFilter("sip_prep", "parent = {:id}", "", 1000, 0, { id: id })) {
      txApp.delete(child);
    }
    txApp.delete(record);
  });
  return e.json(200, { deleted: true });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

// Viele auf einmal, zum Beispiel aus der Antragsmappe. Nebenanträge verweisen mit parentKey auf den
// key ihres Hauptantrags in derselben Liste. Mit replace wird vorher alles gelöscht.
routerAdd("POST", "/api/sip/prep/import", (e) => {
  const ctx = require(`${__hooks}/sip_prep_lib.js`).context(e);
  const body = ctx.body(e);
  const input = Array.isArray(body.items) ? body.items : [];
  if (!input.length) return e.json(400, { message: "Keine Anträge.", sipPrep: "empty" });
  if (input.length > ctx.prep.MAX_ITEMS) return e.json(400, { message: "Zu viele Anträge.", sipPrep: "full" });
  const mains = input.filter((i) => i && i.kind === "HAUPTANTRAG");
  const subs = input.filter((i) => i && i.kind !== "HAUPTANTRAG");
  let count = 0;
  e.app.runInTransaction((txApp) => {
    const collection = txApp.findCollectionByNameOrId("sip_prep");
    if (body.replace === true) {
      for (const old of txApp.findRecordsByFilter("sip_prep", "id != ''", "", 1000, 0)) txApp.delete(old);
    }
    if (txApp.countRecords("sip_prep") + input.length > ctx.prep.MAX_ITEMS) {
      throw new BadRequestError("Es wären zu viele Einträge.");
    }
    const ids = {};
    for (const raw of mains) {
      const checked = ctx.prep.cleanItem(raw);
      if (checked.error) throw new BadRequestError(checked.error + " (" + String(raw.title || "") + ")");
      const record = new Record(collection);
      ctx.prep.apply(record, checked.item, ctx.me.name);
      txApp.save(record);
      if (raw.key) ids[String(raw.key)] = record.id;
      count++;
    }
    for (const raw of subs) {
      const parent = raw.parentKey ? ids[String(raw.parentKey)] : null;
      // Ohne passenden Hauptantrag geht ein Nebenantrag verloren: lieber übergehen als abbrechen
      if (!parent) continue;
      const checked = ctx.prep.cleanItem(Object.assign({}, raw, { parent: parent }));
      if (checked.error) continue;
      const record = new Record(collection);
      ctx.prep.apply(record, checked.item, ctx.me.name);
      txApp.save(record);
      count++;
    }
  });
  return e.json(200, { imported: count });
}, $apis.requireAuth("users"), $apis.bodyLimit(5000000));

// Alles löschen, zum Beispiel nach der Sitzung
routerAdd("POST", "/api/sip/prep/clear", (e) => {
  require(`${__hooks}/sip_prep_lib.js`).context(e);
  e.app.runInTransaction((txApp) => {
    for (const old of txApp.findRecordsByFilter("sip_prep", "id != ''", "", 1000, 0)) txApp.delete(old);
  });
  return e.json(200, { cleared: true });
}, $apis.requireAuth("users"), $apis.bodyLimit(1024));
