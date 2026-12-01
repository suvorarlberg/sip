import { MemberAccount } from '../types';

/** Zugangsdaten als Text, zum Weitergeben an genau diese Person */
export function buildCredentialsText(account: MemberAccount, password?: string): string {
  const lines = [
    `SiP-Zugangsdaten für: ${account.name}`,
    `Benutzername: ${account.username}`,
    `Passwort: ${password ?? '(nicht einsehbar, bei Bedarf ein neues setzen)'}`,
    'Adresse: https://sip.schuelerunion-vorarlberg.at/',
  ];
  if (password && (account.role === 'mitglied' || account.role === 'strategie')) {
    lines.push('Bei der ersten Anmeldung legst du ein eigenes Passwort fest.');
  }
  if (account.role === 'strategie') lines.push('Rolle: Strategieführung');
  if (account.expiresAt) {
    const until = new Date(account.expiresAt).toLocaleString('de-AT', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    lines.push(`Gültig bis: ${until} Uhr`);
  }
  return lines.join('\n') + '\n';
}

export function downloadText(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
