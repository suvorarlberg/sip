// Gemeinsame 2FA-Funktionen. Wird in jedem Handler per require() geladen, weil PocketBase
// jeden Handler isoliert ausführt. Kein veränderlicher Zustand auf Modulebene!

// Admins ohne eingerichtete 2FA können sich nicht anmelden. Für neue Admins und nach dem Verlust
// aller Geräte erlaubt der Superuser eine neue Einrichtung (admin_2fa → allow_setup, siehe README).
// Dafür muss dieser Schalter nicht ausgeschaltet werden.
const REQUIRE_2FA_FOR_ADMINS = true;

const MAX_DEVICES = 5;
const PENDING_MS = 10 * 60 * 1000;
const SETUP_WINDOW_MS = 15 * 60 * 1000;

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const CODE_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function sha1(bytes) {
  const msg = bytes.slice();
  const bitLen = bytes.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  for (let i = 7; i >= 0; i--) msg.push(Math.floor(bitLen / Math.pow(2, i * 8)) & 0xff);
  let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const rotl = (n, s) => (n << s) | (n >>> (32 - s));
  for (let off = 0; off < msg.length; off += 64) {
    const w = [];
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      w.push((msg[j] << 24) | (msg[j + 1] << 16) | (msg[j + 2] << 8) | msg[j + 3]);
    }
    for (let i = 16; i < 80; i++) w.push(rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1));
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4];
    for (let i = 0; i < 80; i++) {
      let f, k;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const t = (rotl(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = t;
    }
    h = [(h[0] + a) | 0, (h[1] + b) | 0, (h[2] + c) | 0, (h[3] + d) | 0, (h[4] + e) | 0];
  }
  const out = [];
  for (let i = 0; i < 5; i++) {
    out.push((h[i] >>> 24) & 0xff, (h[i] >>> 16) & 0xff, (h[i] >>> 8) & 0xff, h[i] & 0xff);
  }
  return out;
}

function hmacSha1(keyBytes, data) {
  const key = (keyBytes.length > 64 ? sha1(keyBytes) : keyBytes).slice();
  while (key.length < 64) key.push(0);
  const inner = sha1(key.map((b) => b ^ 0x36).concat(data));
  return sha1(key.map((b) => b ^ 0x5c).concat(inner));
}

function base32Decode(text) {
  let bits = 0, value = 0;
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const idx = BASE32.indexOf(text.charAt(i));
    if (idx < 0) continue;
    value = ((value << 5) | idx) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 0xff);
    }
  }
  return out;
}

function totp(secret, step) {
  const data = [];
  for (let i = 7; i >= 0; i--) data.push(Math.floor(step / Math.pow(2, i * 8)) & 0xff);
  const mac = hmacSha1(base32Decode(secret), data);
  const o = mac[19] & 0x0f;
  const num =
    ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return ("000000" + (num % 1000000)).slice(-6);
}

/** Gibt den passenden Zeitschritt zurück oder 0. Bereits benutzte Schritte (<= lastStep) gelten nicht. */
function matchTotp(secret, code, lastStep, now) {
  if (!secret || !/^\d{6}$/.test(code)) return 0;
  const current = Math.floor(now / 30000);
  for (let step = current - 1; step <= current + 1; step++) {
    if (step > lastStep && $security.equal(totp(secret, step), code)) return step;
  }
  return 0;
}

function normalizeCode(code) {
  return String(code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

function newSecret() {
  return $security.randomStringWithAlphabet(32, BASE32);
}

function parse(text, fallback) {
  try {
    return JSON.parse(text || "") || fallback;
  } catch (_) {
    return fallback;
  }
}

/** Alle Geräte des Kontos. Einträge aus der Zeit vor „mehrere Geräte“ haben genau einen Schlüssel. */
function readDevices(record) {
  const devices = parse(record.getString("devices"), []);
  if (devices.length) return devices;
  const secret = record.getString("secret");
  if (!secret) return [];
  return [{ id: "first", name: "Erstes Gerät", secret: secret, lastStep: record.getInt("last_step"), created: "" }];
}

function writeDevices(record, devices) {
  // Notfallcodes hängen bei alten Einträgen am ersten Schlüssel. Er muss dafür erhalten bleiben,
  // auch wenn dieses Gerät später entfernt wird.
  if (!record.getString("code_key")) record.set("code_key", record.getString("secret"));
  record.set("devices", JSON.stringify(devices));
  // Das erste Gerät auch in den alten Feldern speichern, damit die vorherige Version der Hooks
  // im Notfall weiter funktioniert.
  record.set("secret", devices.length ? devices[0].secret : "");
  record.set("last_step", devices.length ? devices[0].lastStep : 0);
}

function listDevices(record) {
  return readDevices(record).map((d) => ({ id: d.id, name: d.name, created: d.created }));
}

function newBackupCodes(record) {
  const codes = [];
  for (let i = 0; i < 10; i++) {
    const raw = $security.randomStringWithAlphabet(8, CODE_CHARS);
    codes.push(raw.slice(0, 4) + "-" + raw.slice(4));
  }
  const key = newSecret();
  record.set("code_key", key);
  record.set("code_hashes", JSON.stringify(codes.map((c) => $security.hs256(normalizeCode(c), key))));
  return codes;
}

function readHashes(record) {
  return parse(record.getString("code_hashes"), []);
}

function find(app, userId) {
  const list = app.findRecordsByFilter("admin_2fa", "user = {:user}", "", 1, 0, { user: userId });
  return list.length ? list[0] : null;
}

function isLocked(record, now) {
  return record.getFloat("locked_until") > now;
}

function registerFailure(app, record, now) {
  const failed = record.getInt("failed") + 1;
  record.set("failed", failed >= MAX_FAILED ? 0 : failed);
  if (failed >= MAX_FAILED) record.set("locked_until", now + LOCK_MS);
  app.save(record);
}

/**
 * Prüft und verbraucht einen Code (App-Code eines beliebigen Geräts oder Notfallcode). Muss in einer
 * Transaktion laufen, damit derselbe Code nicht zweimal gleichzeitig gilt.
 * Ergebnis: "ok", "invalid", "used" (richtiger, aber schon benutzter App-Code) oder "locked".
 */
function consumeCode(txApp, record, input) {
  const now = Date.now();
  if (isLocked(record, now)) return "locked";
  const code = normalizeCode(input);
  const devices = readDevices(record);
  let ok = false;
  let used = false;

  for (let i = 0; i < devices.length && !ok; i++) {
    const step = matchTotp(devices[i].secret, code, devices[i].lastStep, now);
    if (step) {
      devices[i].lastStep = step;
      writeDevices(record, devices);
      ok = true;
    } else if (matchTotp(devices[i].secret, code, 0, now)) {
      used = true;
    }
  }

  if (!ok && code.length === 8) {
    const key = record.getString("code_key") || record.getString("secret");
    const hash = key ? $security.hs256(code, key) : "";
    const hashes = readHashes(record);
    const rest = hashes.filter((h) => !hash || !$security.equal(h, hash));
    if (rest.length < hashes.length) {
      ok = true;
      record.set("code_hashes", JSON.stringify(rest));
    }
  }

  // Zählt nicht als Fehlversuch: Der Code war richtig, gilt aber nur einmal.
  if (!ok && used) return "used";
  if (!ok) {
    registerFailure(txApp, record, now);
    return "invalid";
  }
  record.set("failed", 0);
  record.set("locked_until", 0);
  txApp.save(record);
  return "ok";
}

/** Bereitet ein neues Gerät vor. Es gilt erst, wenn es mit einem App-Code bestätigt wurde. */
function startDevice(txApp, record, name, recovery) {
  const pending = {
    name: String(name || "").trim().slice(0, 40) || "Neues Gerät",
    secret: newSecret(),
    until: Date.now() + PENDING_MS,
    recovery: !!recovery,
  };
  record.set("pending_device", JSON.stringify(pending));
  txApp.save(record);
  return pending.secret;
}

/**
 * Bestätigt das vorbereitete Gerät. Beim ersten Gerät und bei einer Wiederherstellung gibt es neue
 * Notfallcodes. Eine Wiederherstellung ersetzt ALLE bisherigen Geräte und gilt nur einmal.
 * `recovery` muss dazu passen, wie das Gerät vorbereitet wurde.
 */
function confirmDevice(txApp, record, code, recovery) {
  const now = Date.now();
  const pending = parse(record.getString("pending_device"), null);
  if (!pending || pending.until < now || pending.recovery !== !!recovery) return { result: "expired" };
  if (recovery && !isSetupAllowed(record, now)) return { result: "expired" };
  const step = matchTotp(pending.secret, normalizeCode(code), 0, now);
  if (!step) return { result: "invalid" };

  const old = recovery || !record.getBool("enabled") ? [] : readDevices(record);
  if (old.length >= MAX_DEVICES) return { result: "too_many" };
  const isFirst = old.length === 0;
  old.push({
    id: $security.randomStringWithAlphabet(12, CODE_CHARS),
    name: pending.name,
    secret: pending.secret,
    lastStep: step,
    created: new Date(now).toISOString(),
  });
  writeDevices(record, old);
  record.set("pending_device", "");
  record.set("enabled", true);
  record.set("failed", 0);
  record.set("locked_until", 0);
  if (isFirst) record.set("setup_until", 0);
  const codes = isFirst ? newBackupCodes(record) : [];
  txApp.save(record);
  return { result: "ok", codes: codes, isFirst: isFirst };
}

function removeDevice(txApp, record, id) {
  const devices = readDevices(record);
  const rest = devices.filter((d) => d.id !== id);
  if (rest.length === devices.length) return "not_found";
  if (rest.length === 0) return "last_device";
  writeDevices(record, rest);
  record.set("pending_device", "");
  txApp.save(record);
  return "ok";
}

function isSetupAllowed(record, now) {
  return !!record && record.getFloat("setup_until") > now;
}

/** Der Superuser hat das Häkchen gesetzt: 15 Minuten lang eine neue Einrichtung erlauben. */
function applyAllowSetup(record) {
  if (!record.getBool("allow_setup")) return;
  record.set("allow_setup", false);
  record.set("setup_until", Date.now() + SETUP_WINDOW_MS);
  record.set("pending_device", "");
  record.set("failed", 0);
  record.set("locked_until", 0);
}

/**
 * Prüft, ob eine Wiederherstellung erlaubt ist. Ohne Freigabe des Superusers wird das Passwort gar
 * nicht erst geprüft, damit man es hier nicht erraten kann. Gibt sonst "ok", "password" oder "locked" zurück.
 */
function checkRecovery(txApp, record, user, password) {
  const now = Date.now();
  if (!record || !isSetupAllowed(record, now)) return "not_allowed";
  if (user.getString("role") !== "admin" || user.getBool("isDisabled")) return "not_allowed";
  const expires = user.getString("expiresAt");
  if (expires && new Date(expires.replace(" ", "T")).getTime() < now) return "not_allowed";
  if (isLocked(record, now)) return "locked";
  if (!user.validatePassword(String(password || ""))) {
    registerFailure(txApp, record, now);
    return "password";
  }
  return "ok";
}

module.exports = {
  REQUIRE_2FA_FOR_ADMINS, MAX_DEVICES, totp, matchTotp, newSecret, newBackupCodes, readHashes,
  readDevices, listDevices, find, isLocked, registerFailure, consumeCode, startDevice,
  confirmDevice, removeDevice, isSetupAllowed, applyAllowSetup, checkRecovery,
};
