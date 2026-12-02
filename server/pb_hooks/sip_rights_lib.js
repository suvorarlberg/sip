// Rechte für Mitglieder und Gäste. Admin und Strategieführung arbeiten direkt mit `sip_state`.
//
// Grundsatz: Es wird nur ausgegeben, was hier ausdrücklich erlaubt ist (Positivlisten). Neue Felder
// sind damit automatisch intern, bis sie hier eingetragen werden.
//
// Wird in jedem Handler per require() geladen. Kein veränderlicher Zustand auf Modulebene!

const LEADER_ROLES = ["admin", "strategie"];
const VISIBLE_STATUS = ["approved", "completed"];
const SUB_TYPES = ["AAA", "EA", "SA", "WM", "DIREKTE_FRAGE", "ENDE_DEBATTE", "ENDE_REDNER", "SONSTIGES"];
const MAX_PENDING = 30;
const MAX_IMAGE = 500000;

// NICHT enthalten: rede (der Antragstext steht in content und text), strategyNotes, strategyVoteType, adminNotes, matchConfidence, target…
const MOTION_FIELDS = [
  "id", "type", "title", "content", "text", "begruendung", "orderIndex", "forderungspunkte",
  "lineOrParagraph", "author", "isPreFab", "isEditedByAdmin", "parentAntragId", "createdAt",
];
const PATCH_FIELDS = [
  "status", "claimedBy", "claimedAt", "isActive", "plenumResult", "plenumResultAt", "notCalled",
  "orderIndex", "title", "content", "author", "type", "lineOrParagraph", "isEditedByAdmin",
];
const MESSAGE_FIELDS = [
  "id", "title", "content", "author", "publishedBy", "priority", "status", "createdAt", "updatedAt", "publishedAt",
];

function isLeader(role) {
  return LEADER_ROLES.indexOf(role) >= 0;
}

function pick(source, fields) {
  const out = {};
  for (let i = 0; i < fields.length; i++) {
    if (source[fields[i]] !== undefined) out[fields[i]] = source[fields[i]];
  }
  return out;
}

function has(list, value) {
  return list.indexOf(value) >= 0;
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

/** Alle nicht gelöschten Anträge mit ihrem aktuellen Status (auch die, die nicht freigegeben sind) */
function collectMotions(full, live) {
  const deleted = list(live.deletedAntragIds);
  const patches = live.motionPatches || {};
  const custom = list(live.customAntraege);
  const customIds = custom.map((m) => m && m.id);
  // Selbst eingereichte Anträge gelten nur, wie sie im Live-Stand stehen. In der großen Sitzung kann
  // noch eine ältere Fassung liegen.
  const imported = list(full.antraege).filter(
    (m) => m && !has(customIds, m.id) && String(m.id).indexOf("antrag_custom_") !== 0,
  );
  return custom
    .concat(imported)
    .filter((m) => m && m.id && !has(deleted, m.id))
    .map((m) => ({
      motion: m,
      custom: has(customIds, m.id),
      status: (patches[m.id] && patches[m.id].status) || m.status || "pending_approval",
    }));
}

/**
 * Berechnet, was Mitglieder und Gäste sehen dürfen:
 * - content: freigegebene Anträge aus dem Import (ändert sich selten, dafür groß)
 * - live: laufender Stand (klein)
 * - memes: nur für Mitglieder, nicht für Gäste
 * - personal: je Konto die eigenen, noch nicht freigegebenen oder abgelehnten Anträge
 */
function project(full, live) {
  // Passen die beiden Teile nicht zusammen (z. B. mitten in einem Sitzungswechsel), lieber keine
  // Anträge zeigen als die einer anderen Sitzung.
  const sameSession = !live.sessionId || live.sessionId === full.id;
  const motions = sameSession ? collectMotions(full, live) : collectMotions({}, live);
  const visible = motions.filter((m) => has(VISIBLE_STATUS, m.status));
  const visibleIds = {};
  visible.forEach((m) => { visibleIds[m.motion.id] = true; });

  const patches = {};
  const source = live.motionPatches || {};
  Object.keys(source).forEach((id) => {
    if (visibleIds[id]) patches[id] = pick(source[id], PATCH_FIELDS);
  });

  const clean = (m) => {
    const out = pick(m.motion, MOTION_FIELDS);
    out.status = m.status;
    return out;
  };
  const vote = live.voteRecommendation || {};
  const published = list(live.directMessages).filter((m) => m && m.status === "published");
  const active = live.activeDirectMessage;

  const personal = {};
  motions.forEach((m) => {
    // Nur über die Konto-ID, die der Server beim Einreichen einträgt. Namen können doppelt sein.
    const owner = m.motion.authorId;
    if (!m.custom || !owner || has(VISIBLE_STATUS, m.status)) return;
    if (!personal[owner]) personal[owner] = { sessionId: live.sessionId || full.id || "", motions: [] };
    personal[owner].motions.push(clean(m));
  });

  return {
    content: {
      sessionId: full.id || "",
      antraege: visible.filter((m) => !m.custom).map(clean),
    },
    live: {
      sessionId: live.sessionId || full.id || "",
      title: live.title || "",
      activeAntragId: visibleIds[live.activeAntragId] ? live.activeAntragId : null,
      voteRecommendation: vote.isPublished
        ? pick(vote, ["type", "note", "updatedAt", "updatedBy", "isPublished"])
        : { type: "KEINE", note: "", updatedAt: "", updatedBy: "", isPublished: false },
      motionPatches: patches,
      customAntraege: visible.filter((m) => m.custom).map(clean),
      directMessages: published.map((m) => pick(m, MESSAGE_FIELDS)),
      activeDirectMessage:
        active && active.status === "published" ? pick(active, MESSAGE_FIELDS) : null,
      updatedAt: live.updatedAt || "",
    },
    memes: { sessionId: live.sessionId || full.id || "", memes: list(live.memes) },
    personal: personal,
  };
}

function cleanText(value, max) {
  return String(value === undefined || value === null ? "" : value).trim().slice(0, max);
}

/** Immer neuer als der bisherige Stand, damit alle Geräte die Änderung übernehmen */
function nextTimestamp(live) {
  const previous = new Date(live.updatedAt || 0).getTime() || 0;
  return new Date(Math.max(Date.now(), previous + 1)).toISOString();
}

function addLog(live, entry, now, id) {
  entry.id = "act_" + id;
  entry.timestamp = now;
  live.activityLog = [entry].concat(list(live.activityLog)).slice(0, 30);
}

/**
 * Führt eine Aktion eines Mitglieds oder Gasts aus und ändert `live` nur, wenn sie erlaubt ist.
 * `user` ({ id, name, role }) kommt immer aus der Anmeldung, nie aus der Anfrage.
 * `newId` liefert eine zufällige Kennung. `rights` sind die Rechte aus sip_chats_lib.rightsFor.
 */
function applyAction(full, live, user, action, newId, rights) {
  if (!has(["mitglied", "gast"], user.role)) return { result: "forbidden" };
  if (!user.name) return { result: "forbidden" };
  const type = String((action && action.type) || "");
  const now = nextTimestamp(live);

  if (type === "claim" || type === "unclaim") {
    const sameSession = !live.sessionId || live.sessionId === full.id;
    const found = collectMotions(sameSession ? full : {}, live).filter(
      (m) => m.motion.id === action.antragId && has(VISIBLE_STATUS, m.status),
    )[0];
    if (!found) return { result: "not_found" };
    const id = found.motion.id;
    const old = Object.prototype.hasOwnProperty.call(live.motionPatches || {}, id)
      ? live.motionPatches[id]
      : null;
    const claimedBy = old ? old.claimedBy || null : null;
    if (type === "claim") {
      // Hauptanträge gehören niemandem. Verteilt werden nur Nebenanträge und Wortmeldungen.
      if (found.motion.type === "HAUPTANTRAG") return { result: "forbidden" };
      if (claimedBy === user.name) return { result: "ok", unchanged: true };
      if (claimedBy) return { result: "taken" };
      if (old && (old.plenumResult || old.notCalled)) return { result: "closed" };
    } else {
      if (!claimedBy) return { result: "ok", unchanged: true };
      if (claimedBy !== user.name) return { result: "not_yours" };
    }
    const patch = Object.assign(
      { isActive: live.activeAntragId === id, plenumResult: null, plenumResultAt: null },
      old || {},
      { status: found.status },
    );
    patch.claimedBy = type === "claim" ? user.name : null;
    patch.claimedAt = type === "claim" ? now : null;
    live.motionPatches = Object.assign({}, live.motionPatches || {});
    live.motionPatches[id] = patch;
    addLog(live, {
      action: type === "claim" ? "ANTRAG_CLAIMED" : "ANTRAG_UNCLAIMED",
      antragId: id,
      antragTitle: found.motion.title,
      performedBy: user.name,
      details: user.name + (type === "claim" ? " hat geclaimed: " : " hat den Claim abgegeben: ") + found.motion.title,
    }, now, newId());
  } else if (type === "submit") {
    const input = action.antrag || {};
    const kind = String(input.type || "");
    const allowed = has(SUB_TYPES, kind) || (kind === "HAUPTANTRAG" && user.role === "mitglied");
    if (!allowed) return { result: "forbidden" };
    const title = cleanText(input.title, 300);
    if (!title) return { result: "invalid" };
    const motions = collectMotions(full, live);
    const pending = motions.filter(
      (m) => m.custom && m.motion.authorId === user.id && m.status === "pending_approval",
    );
    if (pending.length >= MAX_PENDING) return { result: "too_many" };
    // Nur einem sichtbaren Hauptantrag zuordnen
    const parent = motions.filter(
      (m) => m.motion.id === input.parentAntragId && m.motion.type === "HAUPTANTRAG" && has(VISIBLE_STATUS, m.status),
    )[0];
    const id = "antrag_custom_" + newId();
    const isMain = kind === "HAUPTANTRAG";
    const motion = {
      id: id,
      type: kind,
      title: title,
      content: cleanText(input.content, 20000),
      lineOrParagraph: cleanText(input.lineOrParagraph, 200),
      author: user.name,
      authorId: user.id,
      isPreFab: false,
      status: "pending_approval",
      claimedBy: isMain ? null : user.name,
      claimedAt: isMain ? null : now,
      createdAt: now,
    };
    if (parent && !isMain) motion.parentAntragId = parent.motion.id;
    live.customAntraege = [motion].concat(list(live.customAntraege));
    live.motionPatches = Object.assign({}, live.motionPatches || {});
    live.motionPatches[id] = {
      status: "pending_approval", claimedBy: motion.claimedBy, claimedAt: motion.claimedAt,
      isActive: false, plenumResult: null, plenumResultAt: null,
    };
    addLog(live, {
      action: "ANTRAG_SUBMITTED",
      antragId: id,
      antragTitle: title,
      performedBy: user.name,
      details: user.name + " hat eingereicht: " + title,
    }, now, newId());
    live.updatedAt = now;
    return { result: "ok", id: id };
  } else if (type === "meme" || type === "reaction") {
    if (user.role !== "mitglied") return { result: "forbidden" };
    if (type === "meme") {
      const image = String(action.imageUrl || "").trim();
      const ok = /^https:\/\/[^\s"'<>]+$/.test(image) ||
        /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(image);
      if (!ok) return { result: "invalid" };
      if (image.length > MAX_IMAGE) return { result: "too_large" };
      live.memes = [{
        id: "meme_" + newId(), author: user.name, authorId: user.id, imageUrl: image,
        caption: cleanText(action.caption, 300), createdAt: now, reactions: {},
      }].concat(list(live.memes));
      addLog(live, { action: "MEME_ADDED", performedBy: user.name, details: user.name + " hat ein Meme hochgeladen" }, now, newId());
    } else {
      const emoji = String(action.emoji || "");
      if (!emoji || emoji.length > 16 || /[<>"'\\\s\w]/.test(emoji)) return { result: "invalid" };
      if (!list(live.memes).some((m) => m.id === action.memeId)) return { result: "not_found" };
      live.memes = list(live.memes).map((m) => {
        if (m.id !== action.memeId) return m;
        const reactions = Object.assign({}, m.reactions || {});
        const users = list(reactions[emoji]);
        const next = has(users, user.name) ? users.filter((u) => u !== user.name) : users.concat([user.name]);
        if (next.length) reactions[emoji] = next;
        else delete reactions[emoji];
        return Object.assign({}, m, { reactions: reactions });
      });
    }
  } else if (type === "broadcast") {
    // Nachricht an alle: erscheint sofort auf allen Geräten
    if (!rights || !rights.broadcast) return { result: "forbidden" };
    const content = cleanText(action.content, 2000);
    if (!content) return { result: "invalid" };
    const priority = has(["info", "important", "urgent"], action.priority) ? action.priority : "important";
    const message = {
      id: "dm_" + newId(), title: cleanText(action.title, 120) || "Mitteilung", content: content,
      author: user.name, createdBy: user.name, publishedBy: user.name, priority: priority,
      status: "published", createdAt: now, updatedAt: now, publishedAt: now,
    };
    live.directMessages = [message].concat(list(live.directMessages));
    live.activeDirectMessage = message;
    addLog(live, {
      action: "DIRECT_MESSAGE_SENT", performedBy: user.name,
      details: user.name + " hat eine Nachricht an alle gesendet: " + message.title,
    }, now, newId());
    live.updatedAt = now;
    return { result: "ok", id: message.id };
  } else if (type === "deleteBroadcast") {
    if (!rights || !rights.deleteBroadcast) return { result: "forbidden" };
    const before = list(live.directMessages);
    live.directMessages = before.filter((m) => m && m.id !== action.messageId);
    if (live.directMessages.length === before.length) return { result: "not_found" };
    if (live.activeDirectMessage && live.activeDirectMessage.id === action.messageId) {
      live.activeDirectMessage = null;
    }
  } else if (type === "clearBroadcast") {
    // Die gerade angezeigte Nachricht für alle ausblenden
    if (!rights || !(rights.broadcast || rights.deleteBroadcast)) return { result: "forbidden" };
    live.activeDirectMessage = null;
  } else {
    return { result: "invalid" };
  }

  live.updatedAt = now;
  return { result: "ok" };
}

module.exports = { isLeader, project, applyAction, MOTION_FIELDS, PATCH_FIELDS };
