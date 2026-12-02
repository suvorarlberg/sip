// Nur Anzeige-Helfer. Schlüssel, Codes und deren Prüfung liegen auf dem Server (server/pb_hooks).

export function formatSecretForDisplay(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

export function getTotpUri(
  secret: string,
  accountName: string = 'Admin',
  issuer: string = 'SiP Parlament',
): string {
  const cleanSecret = secret.replace(/\s+/g, '').toUpperCase();
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  return `otpauth://totp/${label}?secret=${cleanSecret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Erstellt eine Textdatei zum Herunterladen der Notfallcodes
 */
export function downloadBackupCodesTxt(codes: string[], clubName: string = 'SiP-Parlament') {
  const content = [
    `======================================================`,
    `NOTFALLCODES / ERSATZCODES FÜR DEN ADMIN-ZUGANG`,
    `${clubName} - Schüler:innenparlament`,
    `Erstellt am: ${new Date().toLocaleString('de-AT')}`,
    `======================================================`,
    ``,
    `ANWEISUNGEN:`,
    `- Jeder dieser 10 Codes kann genau EINMAL verwendet werden,`,
    `  falls du dein Smartphone verlierst oder die Authenticator-App`,
    `  nicht verfügbar ist.`,
    `- Bewahre diese Liste sicher auf (z. B. ausdrucken oder im`,
    `  Passwort-Manager speichern).`,
    ``,
    `DEINE 10 NOTFALLCODES:`,
    ...codes.map((c, i) => `  [${(i + 1).toString().padStart(2, ' ')}]  ${c}`),
    ``,
    `======================================================`,
  ].join('\n');

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `notfallcodes-sip-admin-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
