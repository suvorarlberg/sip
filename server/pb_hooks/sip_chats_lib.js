/// <reference path="../pb_data/types.d.ts" />
// Rechte für Chats, für „Nachricht an alle“ und für „Anträge vorbereiten“ (prepare).
// Reine Funktionen, damit sie getestet werden können.

const RIGHTS = ["chat", "startDirect", "createGroup", "deleteChats", "broadcast", "deleteBroadcast", "prepare"];

// Voreinstellung, solange im Admin-Bereich nichts gespeichert ist
const DEFAULT_RIGHTS = {
  admin: { chat: true, startDirect: true, createGroup: true, deleteChats: true, broadcast: true, deleteBroadcast: true, prepare: true },
  strategie: { chat: true, startDirect: true, createGroup: true, deleteChats: true, broadcast: true, deleteBroadcast: true, prepare: false },
  mitglied: { chat: true, startDirect: true, createGroup: false, deleteChats: false, broadcast: false, deleteBroadcast: false, prepare: false },
  gast: { chat: true, startDirect: false, createGroup: false, deleteChats: false, broadcast: false, deleteBroadcast: false, prepare: false },
};

const MAX_TEXT = 2000;
const MAX_NAME = 80;
const MAX_MEMBERS = 200;

/** Rechte einer Person: Ausnahme für sie, sonst ihre Rolle, sonst die Voreinstellung */
function rightsFor(stored, user) {
  const role = DEFAULT_RIGHTS[user.role] ? user.role : "gast";
  const result = Object.assign({}, DEFAULT_RIGHTS[role]);
  const roles = (stored && stored.roles) || {};
  const users = (stored && stored.users) || {};
  for (const source of [roles[role], users[user.id]]) {
    if (!source || typeof source !== "object") continue;
    for (const right of RIGHTS) {
      if (typeof source[right] === "boolean") result[right] = source[right];
    }
  }
  // Ohne Zugang zu Chats gibt es auch keine Rechte darin
  if (!result.chat) {
    result.startDirect = false;
    result.createGroup = false;
    result.deleteChats = false;
  }
  return result;
}

function cleanText(value, max) {
  return String(value == null ? "" : value).replace(/\r\n/g, "\n").trim().slice(0, max);
}

function pairKey(a, b) {
  return [a, b].sort().join("_");
}

/** Gültige, eindeutige Kennungen ohne die eigene */
function cleanIds(value, ownId) {
  const ids = Array.isArray(value) ? value : [];
  const seen = {};
  const result = [];
  for (const raw of ids) {
    const id = String(raw || "");
    if (!/^[a-z0-9]{15}$/.test(id) || id === ownId || seen[id]) continue;
    seen[id] = true;
    result.push(id);
  }
  return result;
}

/** Wer darf als Gegenüber gewählt werden: aktive Konten, aber keine Admins */
function canBeContacted(target) {
  if (!target) return false;
  if (target.isDisabled || target.role === "admin") return false;
  if (target.expiresAt && new Date(String(target.expiresAt).replace(" ", "T")).getTime() < Date.now()) {
    return false;
  }
  return true;
}

/** Angemeldete Person, ihre Rechte und diese Bibliothek. Gesperrte oder abgelaufene Konten dürfen nichts. */
function context(e) {
  const user = e.app.findRecordById("users", e.auth.id);
  const expires = user.getString("expiresAt");
  const expired = expires && new Date(expires.replace(" ", "T")).getTime() < Date.now();
  if (user.getBool("isDisabled") || expired) throw new ForbiddenError("Kein Zugang.");
  let stored = null;
  try {
    const settings = e.app.findRecordById("sip_settings", "sipsettings0000");
    // JSON-Felder kommen als Rohdaten: als Text lesen
    stored = JSON.parse(settings.getString("chatRights") || "null");
  } catch (_) {
    stored = null;
  }
  const me = { id: user.id, role: user.getString("role"), name: user.getString("name") };
  return { lib: module.exports, me: me, rights: rightsFor(stored, me) };
}

/** Body als reines JSON, damit verschachtelte Werte normale JavaScript-Werte sind */
function body(e) {
  return JSON.parse(JSON.stringify(e.requestInfo().body || {}));
}

function isMember(chat, userId) {
  return chat.getStringSlice("members").indexOf(userId) >= 0;
}

/** Angaben zu einem Konto für canBeContacted, oder null, wenn es das Konto nicht gibt */
function contactInfo(app, id) {
  try {
    const target = app.findRecordById("users", id);
    return {
      role: target.getString("role"),
      isDisabled: target.getBool("isDisabled"),
      expiresAt: target.getString("expiresAt"),
    };
  } catch (_) {
    return null;
  }
}

/**
 * Prüft, ob eine gespeicherte Änderung am Live-Stand Nachrichten an alle betrifft, für die das Recht
 * fehlt. Gibt "broadcast", "deleteBroadcast" oder null (erlaubt) zurück.
 * Neu oder geändert (auch Entwürfe) braucht „broadcast“, entfernt braucht „deleteBroadcast“,
 * nur ausblenden geht mit einem der beiden.
 */
function broadcastViolation(before, after, rights) {
  const list = (p) => (p && Array.isArray(p.directMessages) ? p.directMessages : []);
  const byId = (items) => {
    const map = {};
    items.forEach((m) => {
      if (m && m.id) map[m.id] = JSON.stringify(m);
    });
    return map;
  };
  const oldMap = byId(list(before));
  const newMap = byId(list(after));
  // Ohne Liste im neuen Stand ändert sich nichts an den Nachrichten
  const hasList = after && Array.isArray(after.directMessages);
  if (hasList) {
    for (const id of Object.keys(newMap)) {
      if (oldMap[id] !== newMap[id] && !rights.broadcast) return "broadcast";
    }
    for (const id of Object.keys(oldMap)) {
      if (!(id in newMap) && !rights.deleteBroadcast) return "deleteBroadcast";
    }
  }
  const oldActive = before && before.activeDirectMessage ? before.activeDirectMessage.id : null;
  const newActive = after && after.activeDirectMessage ? after.activeDirectMessage.id : null;
  if (after && "activeDirectMessage" in after && newActive !== oldActive) {
    if (newActive && !rights.broadcast) return "broadcast";
    if (!newActive && !rights.broadcast && !rights.deleteBroadcast) return "broadcast";
  }
  return null;
}

module.exports = {
  broadcastViolation,
  context, body, isMember, contactInfo,
  RIGHTS, DEFAULT_RIGHTS, MAX_TEXT, MAX_NAME, MAX_MEMBERS,
  rightsFor, cleanText, pairKey, cleanIds, canBeContacted,
};
