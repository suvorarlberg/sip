import { MemberAccount, normalizeUsernameForComparison } from '../types';
import { pb } from './pocketbaseSync';
import { isPasswordHashed } from './passwordHash';

export const PB_USERS_COLLECTION = 'users';

/**
 * Versucht die Anmeldung direkt über die native PocketBase Auth-Collection (`users`).
 * Bei Erfolg speichert PocketBase automatisch das signierte JWT-Token im `pb.authStore`,
 * sodass alle nachfolgenden Datenbank-Anfragen (`@request.auth.id != ""`) kryptografisch
 * über den Server authentifiziert sind.
 */
export async function authenticateWithPocketBaseUsers(
  rawUser: string,
  plainPassword: string,
): Promise<{
  authenticated: boolean;
  account?: MemberAccount;
  usedServerAuth: boolean;
  errorReason?: string;
}> {
  const lower = rawUser.trim().toLowerCase();
  let emailCandidate = rawUser.trim();

  if (lower === 'admin' || lower === 'administrator') {
    emailCandidate = 'admin@schuelerunion.at';
  } else if (lower === 'strategie' || lower === 'strategieführung' || lower === 'leitung') {
    emailCandidate = 'strategie@schuelerunion.at';
  } else if (!emailCandidate.includes('@')) {
    emailCandidate = `${normalizeUsernameForComparison(emailCandidate)}@schuelerunion.at`;
  }

  try {
    const authData = await pb
      .collection(PB_USERS_COLLECTION)
      .authWithPassword(emailCandidate, plainPassword, {
        requestKey: null,
      });

    const record: any = authData?.record;
    if (!record) {
      return { authenticated: false, usedServerAuth: false };
    }

    if (record.isDisabled) {
      pb.authStore.clear();
      return {
        authenticated: false,
        usedServerAuth: true,
        errorReason: 'Dieser Account wurde deaktiviert. Bitte wende dich an die Administration.',
      };
    }

    const role =
      record.role === 'admin' ||
      record.role === 'strategie' ||
      record.role === 'gast' ||
      record.role === 'presse'
        ? record.role
        : emailCandidate === 'admin@schuelerunion.at'
          ? 'admin'
          : emailCandidate === 'strategie@schuelerunion.at'
            ? 'strategie'
            : 'mitglied';

    const account: MemberAccount = {
      name: record.name || rawUser,
      username: record.email || emailCandidate,
      password: 'sha256:pb_auth_token_active',
      role,
      isExternal: Boolean(record.isExternal || role === 'gast'),
      expiresAt: record.expiresAt || null,
      isDisabled: Boolean(record.isDisabled),
    };

    return {
      authenticated: true,
      account,
      usedServerAuth: true,
    };
  } catch (_err: any) {
    // Falls der Account noch nicht in der PocketBase `users`-Collection existiert oder offline ist,
    // fällt der Login sauber auf den lokalen SHA-256-Hash-Abgleich zurück.
    return {
      authenticated: false,
      usedServerAuth: false,
    };
  }
}

/**
 * Synchronisiert ein einzelnes Konto (sofern ein Klartext-Passwort mit mindestens 8 Zeichen vorliegt)
 * direkt in die PocketBase `users` Auth-Collection.
 */
export async function upsertPocketBaseAuthUser(account: MemberAccount): Promise<boolean> {
  if (!account.username || !account.password || isPasswordHashed(account.password)) {
    return false;
  }
  // PocketBase verlangt standardmäßig mind. 8 Zeichen für Auth-Passwörter
  const paddedPassword =
    account.password.length >= 8 ? account.password : `${account.password}_sip26`;

  const email = account.username.includes('@')
    ? account.username.trim().toLowerCase()
    : `${normalizeUsernameForComparison(account.username)}@schuelerunion.at`;

  try {
    const existingList = await pb.collection(PB_USERS_COLLECTION).getList(1, 1, {
      filter: `email = "${email}"`,
      requestKey: null,
    });

    const payload: Record<string, any> = {
      email,
      emailVisibility: true,
      name: account.name,
      role: account.role || (account.isExternal ? 'gast' : 'mitglied'),
      isExternal: Boolean(account.isExternal),
      isDisabled: Boolean(account.isDisabled),
      expiresAt: account.expiresAt || null,
    };

    if (existingList.items.length > 0) {
      await pb.collection(PB_USERS_COLLECTION).update(existingList.items[0].id, payload, {
        requestKey: null,
      });
    } else {
      await pb.collection(PB_USERS_COLLECTION).create(
        {
          ...payload,
          password: paddedPassword,
          passwordConfirm: paddedPassword,
        },
        { requestKey: null },
      );
    }
    return true;
  } catch {
    return false;
  }
}

export function clearPocketBaseAuth(): void {
  try {
    pb.authStore.clear();
  } catch {}
}
