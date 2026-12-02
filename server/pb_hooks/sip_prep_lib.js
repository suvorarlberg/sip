/// <reference path="../pb_data/types.d.ts" />
// „Anträge vorbereiten“: Prüfen und Umwandeln der Einträge. Reine Funktionen, damit sie getestet
// werden können. Die Routen stehen in sip_prep.pb.js.

const KINDS = ["HAUPTANTRAG", "AAA", "EA", "SA", "WM", "DIREKTE_FRAGE", "SONSTIGES"];
const VOTES = ["", "JA", "NEIN", "ENTHALTUNG", "FREI"];
const MAX_ITEMS = 1000;
const MAX_POINTS = 50;
const LIMITS = { title: 300, author: 200, text: 30000, begruendung: 10000, excerpt: 3000, lineOrParagraph: 120, point: 3000 };

function cleanText(value, max) {
  return String(value == null ? "" : value).replace(/\r\n/g, "\n").trim().slice(0, max);
}

function cleanLine(value) {
  const n = Math.floor(Number(value));
  return isFinite(n) && n > 0 && n < 100000 ? n : 0;
}

function isId(value) {
  return typeof value === "string" && /^[a-z0-9]{15}$/.test(value);
}

/**
 * Prüft einen Eintrag aus der App. Gibt { item } oder { error } zurück.
 * `parent` wird hier nur auf die Form geprüft, ob es den Hauptantrag gibt, prüft die Route.
 */
function cleanItem(input) {
  if (!input || typeof input !== "object") return { error: "Eintrag fehlt." };
  const kind = String(input.kind || "");
  if (KINDS.indexOf(kind) < 0) return { error: "Unbekannte Art." };
  const isMain = kind === "HAUPTANTRAG";
  const points = (Array.isArray(input.forderungspunkte) ? input.forderungspunkte : [])
    .map((p) => cleanText(p, LIMITS.point))
    .filter((p) => p)
    .slice(0, MAX_POINTS);
  const item = {
    kind: kind,
    title: cleanText(input.title, LIMITS.title),
    author: cleanText(input.author, LIMITS.author),
    text: cleanText(input.text, LIMITS.text),
    forderungspunkte: isMain ? points : [],
    begruendung: cleanText(input.begruendung, LIMITS.begruendung),
    parent: isMain ? "" : String(input.parent || ""),
    lineFrom: isMain ? 0 : cleanLine(input.lineFrom),
    lineTo: isMain ? 0 : cleanLine(input.lineTo),
    excerpt: isMain ? "" : cleanText(input.excerpt, LIMITS.excerpt),
    lineOrParagraph: cleanText(input.lineOrParagraph, LIMITS.lineOrParagraph),
    claimedBy: isMain ? "" : cleanText(input.claimedBy, 120),
    voteType: VOTES.indexOf(String(input.voteType || "")) >= 0 ? String(input.voteType || "") : "",
    orderIndex: isFinite(Number(input.orderIndex)) ? Number(input.orderIndex) : 0,
  };
  if (item.lineTo < item.lineFrom) item.lineTo = item.lineFrom;
  if (isMain && !item.title) return { error: "Die Überschrift fehlt." };
  if (!isMain && !isId(item.parent)) return { error: "Der Hauptantrag fehlt." };
  if (!isMain && !item.text && !item.title) return { error: "Der Text fehlt." };
  return { item: item };
}

const FIELDS = ["kind", "title", "author", "text", "begruendung", "parent", "excerpt", "lineOrParagraph", "voteType", "claimedBy", "updatedBy"];

/** Datensatz für die App */
function toJson(record) {
  const out = { id: record.id };
  FIELDS.forEach((f) => { out[f] = record.getString(f); });
  let points = [];
  try {
    // JSON-Felder kommen als Rohdaten: als Text lesen
    points = JSON.parse(record.getString("forderungspunkte") || "[]");
  } catch (_) {
    points = [];
  }
  out.forderungspunkte = Array.isArray(points) ? points : [];
  out.lineFrom = record.getInt("lineFrom");
  out.lineTo = record.getInt("lineTo");
  out.orderIndex = record.getFloat("orderIndex");
  out.updated = record.getString("updated");
  return out;
}

function apply(record, item, userName) {
  Object.keys(item).forEach((key) => record.set(key, item[key]));
  record.set("updatedBy", userName);
}

/** Angemeldete Person und diese Bibliothek. Ohne das Recht „prepare“ geht nichts. */
function context(e) {
  const chats = require(`${__hooks}/sip_chats_lib.js`).context(e);
  if (!chats.rights.prepare) throw new ForbiddenError("Kein Zugang zu „Anträge vorbereiten“.");
  return { me: chats.me, body: chats.lib.body, prep: module.exports };
}

module.exports = {
  context, KINDS, VOTES, MAX_ITEMS, cleanItem, cleanText, isId, toJson, apply };
