/// <reference path="../pb_data/types.d.ts" />

// Chats anlegen, schreiben und löschen. Wer jemand ist und was er darf, kommt immer aus der
// Anmeldung und aus sip_settings.chatRights. Lesen regeln die API-Regeln der Collections.
// Hilfsfunktionen stehen in sip_chats_lib.js, weil Routen nichts außerhalb sehen.

// Einzelchat mit einer Person öffnen. Gibt es schon einen, wird er zurückgegeben.
routerAdd("POST", "/api/sip/chats/direct", (e) => {
  const ctx = require(`${__hooks}/sip_chats_lib.js`).context(e);
  const targetId = ctx.lib.cleanIds([ctx.lib.body(e).userId], ctx.me.id)[0];
  if (!targetId) return e.json(400, { message: "Ungültige Person.", sipChat: "invalid" });
  const key = ctx.lib.pairKey(ctx.me.id, targetId);
  const existing = e.app.findRecordsByFilter("sip_chats", "pairKey = {:key}", "", 1, 0, { key: key });
  if (existing.length) {
    if (!ctx.rights.chat) return e.json(403, { message: "Keine Chats.", sipChat: "forbidden" });
    return e.json(200, { id: existing[0].id });
  }
  if (!ctx.rights.startDirect) return e.json(403, { message: "Nicht erlaubt.", sipChat: "forbidden" });
  if (!ctx.lib.canBeContacted(ctx.lib.contactInfo(e.app, targetId))) {
    return e.json(400, { message: "Mit dieser Person ist kein Chat möglich.", sipChat: "target" });
  }
  const chat = new Record(e.app.findCollectionByNameOrId("sip_chats"));
  chat.set("isGroup", false);
  chat.set("members", [ctx.me.id, targetId]);
  chat.set("createdBy", ctx.me.id);
  chat.set("pairKey", key);
  e.app.save(chat);
  return e.json(200, { id: chat.id });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

// Gruppe anlegen. Wer sie anlegt, ist immer dabei.
routerAdd("POST", "/api/sip/chats/group", (e) => {
  const ctx = require(`${__hooks}/sip_chats_lib.js`).context(e);
  if (!ctx.rights.createGroup) return e.json(403, { message: "Nicht erlaubt.", sipChat: "forbidden" });
  const body = ctx.lib.body(e);
  const name = ctx.lib.cleanText(body.name, ctx.lib.MAX_NAME);
  const ids = ctx.lib.cleanIds(body.memberIds, ctx.me.id).slice(0, ctx.lib.MAX_MEMBERS - 1);
  if (!name) return e.json(400, { message: "Name fehlt.", sipChat: "name" });
  if (!ids.length) return e.json(400, { message: "Mitglieder fehlen.", sipChat: "members" });
  for (const id of ids) {
    if (!ctx.lib.canBeContacted(ctx.lib.contactInfo(e.app, id))) {
      return e.json(400, { message: "Eine Person kann nicht hinzugefügt werden.", sipChat: "target" });
    }
  }
  const chat = new Record(e.app.findCollectionByNameOrId("sip_chats"));
  chat.set("isGroup", true);
  chat.set("name", name);
  chat.set("members", [ctx.me.id].concat(ids));
  chat.set("createdBy", ctx.me.id);
  e.app.save(chat);
  return e.json(200, { id: chat.id });
}, $apis.requireAuth("users"), $apis.bodyLimit(16384));

// Mitglieder einer Gruppe ändern: nur wer sie angelegt hat. Austreten darf jede Person selbst.
routerAdd("POST", "/api/sip/chats/{id}/members", (e) => {
  const ctx = require(`${__hooks}/sip_chats_lib.js`).context(e);
  const chat = e.app.findRecordById("sip_chats", e.request.pathValue("id"));
  if (!chat.getBool("isGroup") || !ctx.lib.isMember(chat, ctx.me.id)) {
    return e.json(403, { message: "Nicht erlaubt.", sipChat: "forbidden" });
  }
  const body = ctx.lib.body(e);
  const isOwner = chat.getString("createdBy") === ctx.me.id;
  const leaving = body.leave === true;
  if (!leaving && !isOwner) return e.json(403, { message: "Nicht erlaubt.", sipChat: "forbidden" });
  let members = chat.getStringSlice("members");
  if (leaving) {
    members = members.filter((id) => id !== ctx.me.id);
  } else {
    const add = ctx.lib.cleanIds(body.add, ctx.me.id);
    const remove = ctx.lib.cleanIds(body.remove, ctx.me.id);
    for (const id of add) {
      if (!ctx.lib.canBeContacted(ctx.lib.contactInfo(e.app, id))) {
        return e.json(400, { message: "Eine Person kann nicht hinzugefügt werden.", sipChat: "target" });
      }
      if (members.indexOf(id) < 0) members.push(id);
    }
    members = members.filter((id) => remove.indexOf(id) < 0);
  }
  if (members.length > ctx.lib.MAX_MEMBERS) {
    return e.json(400, { message: "Zu viele Mitglieder.", sipChat: "members" });
  }
  if (!members.length) {
    e.app.delete(chat);
    return e.json(200, { deleted: true });
  }
  chat.set("members", members);
  e.app.save(chat);
  return e.json(200, { id: chat.id });
}, $apis.requireAuth("users"), $apis.bodyLimit(16384));

// Chat löschen: wer eine Gruppe angelegt hat, oder wer im Chat ist und das Recht dazu hat.
// Alle Nachrichten darin werden mitgelöscht.
routerAdd("DELETE", "/api/sip/chats/{id}", (e) => {
  const ctx = require(`${__hooks}/sip_chats_lib.js`).context(e);
  const chat = e.app.findRecordById("sip_chats", e.request.pathValue("id"));
  if (!ctx.lib.isMember(chat, ctx.me.id)) return e.json(403, { message: "Nicht erlaubt.", sipChat: "forbidden" });
  const isOwner = chat.getBool("isGroup") && chat.getString("createdBy") === ctx.me.id;
  if (!isOwner && !ctx.rights.deleteChats) {
    return e.json(403, { message: "Nicht erlaubt.", sipChat: "forbidden" });
  }
  e.app.delete(chat);
  return e.json(200, { deleted: true });
}, $apis.requireAuth("users"));

// Nachricht schreiben
routerAdd("POST", "/api/sip/chats/{id}/messages", (e) => {
  const ctx = require(`${__hooks}/sip_chats_lib.js`).context(e);
  if (!ctx.rights.chat) return e.json(403, { message: "Keine Chats.", sipChat: "forbidden" });
  const chat = e.app.findRecordById("sip_chats", e.request.pathValue("id"));
  if (!ctx.lib.isMember(chat, ctx.me.id)) return e.json(403, { message: "Nicht erlaubt.", sipChat: "forbidden" });
  const text = ctx.lib.cleanText(ctx.lib.body(e).text, ctx.lib.MAX_TEXT);
  if (!text) return e.json(400, { message: "Text fehlt.", sipChat: "text" });
  const message = new Record(e.app.findCollectionByNameOrId("sip_chat_messages"));
  message.set("chat", chat.id);
  message.set("author", ctx.me.id);
  message.set("authorName", ctx.me.name);
  message.set("text", text);
  e.app.save(message);
  chat.set("lastMessageAt", new Date().toISOString());
  e.app.save(chat);
  return e.json(200, { id: message.id });
}, $apis.requireAuth("users"), $apis.bodyLimit(16384));

// Eigene Nachricht löschen
routerAdd("DELETE", "/api/sip/chats/messages/{id}", (e) => {
  const ctx = require(`${__hooks}/sip_chats_lib.js`).context(e);
  const message = e.app.findRecordById("sip_chat_messages", e.request.pathValue("id"));
  if (message.getString("author") !== ctx.me.id) {
    return e.json(403, { message: "Nicht erlaubt.", sipChat: "forbidden" });
  }
  e.app.delete(message);
  return e.json(200, { deleted: true });
}, $apis.requireAuth("users"));

// Eigene Rechte, damit die App nur passende Knöpfe zeigt. Die Prüfung macht trotzdem der Server.
routerAdd("GET", "/api/sip/chats/rights", (e) => {
  const ctx = require(`${__hooks}/sip_chats_lib.js`).context(e);
  return e.json(200, ctx.rights);
}, $apis.requireAuth("users"));

// Personen für die Auswahl und Namen aller Personen in den eigenen Chats. Unabhängig von den Regeln
// der Konten, damit auch Mitglieder und Gäste Namen sehen. Gibt nur Kennung, Name und Rolle heraus.
routerAdd("GET", "/api/sip/chats/people", (e) => {
  const ctx = require(`${__hooks}/sip_chats_lib.js`).context(e);
  const people = [];
  const names = {};
  for (const user of e.app.findRecordsByFilter("users", "id != ''", "name", 1000, 0)) {
    const info = {
      role: user.getString("role"),
      isDisabled: user.getBool("isDisabled"),
      expiresAt: user.getString("expiresAt"),
    };
    if (user.id !== ctx.me.id && ctx.lib.canBeContacted(info)) {
      people.push({ id: user.id, name: user.getString("name"), role: info.role });
    }
  }
  const chats = e.app.findRecordsByFilter("sip_chats", "members.id ?= {:me}", "", 500, 0, { me: ctx.me.id });
  const known = {};
  for (const chat of chats) {
    for (const id of chat.getStringSlice("members")) known[id] = true;
  }
  for (const id of Object.keys(known)) {
    try {
      names[id] = e.app.findRecordById("users", id).getString("name");
    } catch (_) {
      names[id] = "Gelöschtes Konto";
    }
  }
  return e.json(200, { people: people, names: names });
}, $apis.requireAuth("users"));
