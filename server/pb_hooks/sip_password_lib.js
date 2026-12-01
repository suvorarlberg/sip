// Regeln für vorläufige Passwörter. Wird in jedem Handler per require() geladen.

const MIN_LENGTH = 10;
const MAX_BYTES = 70; // Längere Passwörter kann PocketBase (bcrypt) nicht vollständig prüfen
const ROLES = ["mitglied", "strategie"]; // Gäste behalten ihr fertiges Passwort, Admins haben 2FA

function mustChangeFor(role) {
  return ROLES.indexOf(role) >= 0;
}

function mustChange(user) {
  return mustChangeFor(user.getString("role")) && user.getBool("mustChangePassword");
}

/** Gibt "ok" zurück oder was am neuen Passwort nicht passt. */
function checkNewPassword(oldPassword, newPassword) {
  if (newPassword !== newPassword.trim()) return "spaces";
  if (newPassword.length < MIN_LENGTH) return "too_short";
  if (unescape(encodeURIComponent(newPassword)).length > MAX_BYTES) return "too_long";
  if (newPassword === oldPassword) return "same";
  return "ok";
}

module.exports = { mustChangeFor, mustChange, checkNewPassword };
