import { fakeToken, requests, useFakeServer } from './setup';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { pb } from '../src/utils/pocketbaseSync';
import {
  authenticateWithPocketBaseUsers,
  changeTemporaryPassword,
  refreshPocketBaseSession,
} from '../src/utils/pocketbaseAuth';
import { generateRandomMemberPassword, getManageableAccounts } from '../src/types';

const record = (extra = {}) => ({
  id: 'u1',
  collectionId: 'users',
  collectionName: 'users',
  email: 'mia@schuelerunion.at',
  name: 'Mia',
  role: 'mitglied',
  isDisabled: false,
  expiresAt: '',
  ...extra,
});
const loginAs = (extra = {}) =>
  useFakeServer(() => ({ status: 200, body: { token: fakeToken('u1'), record: record(extra) } }));

describe('Anmeldung', () => {
  beforeEach(() => {
    pb.authStore.clear();
    useFakeServer(null);
  });

  it('übernimmt die Rolle vom Server und wandelt Kurznamen in E-Mail-Adressen um', async () => {
    loginAs({ role: 'admin' });
    const res = await authenticateWithPocketBaseUsers('Admin', 'geheim123');
    assert.equal(res.account?.role, 'admin');
    assert.equal(requests[0].body.identity, 'admin@schuelerunion.at');
    assert.equal(requests[0].body.password, 'geheim123');
  });

  it('gibt bei fehlender oder unbekannter Rolle nur Mitgliedsrechte, auch beim Admin-Namen', async () => {
    for (const role of ['', 'chef']) {
      loginAs({ role, email: 'admin@schuelerunion.at' });
      const res = await authenticateWithPocketBaseUsers('admin', 'geheim123');
      assert.equal(res.account?.role, 'mitglied');
    }
  });

  it('lässt gesperrte und abgelaufene Konten nicht hinein', async () => {
    for (const blocked of [{ isDisabled: true }, { expiresAt: '2020-01-01 00:00:00.000Z' }]) {
      loginAs(blocked);
      const res = await authenticateWithPocketBaseUsers('mia', 'geheim123');
      assert.equal(res.account, undefined);
      assert.ok(res.errorReason);
      assert.equal(pb.authStore.token, '');
    }
  });

  it('fragt erst nach dem richtigen Passwort nach dem 2FA-Code und speichert davor kein Token', async () => {
    useFakeServer(() => ({ status: 401, body: { status: 401, sip2fa: 'required' } }));
    const res = await authenticateWithPocketBaseUsers('admin', 'geheim123');
    assert.deepEqual(res, { needsCode: true, setupAllowed: false });
    assert.equal(pb.authStore.token, '');
  });

  it('schickt den 2FA-Code mit und zeigt eine Sperre an', async () => {
    useFakeServer(() => ({ status: 401, body: { status: 401, sip2fa: 'locked' } }));
    const res = await authenticateWithPocketBaseUsers('admin', 'geheim123', ' 123456 ');
    assert.equal(requests[0].headers.get('X-SiP-2FA'), '123456');
    assert.match(res.errorReason!, /15 Minuten/);
  });

  it('erklärt einen schon benutzten Code und lässt einen neuen eingeben', async () => {
    useFakeServer(() => ({ status: 401, body: { status: 401, sip2fa: 'used' } }));
    const res = await authenticateWithPocketBaseUsers('admin', 'geheim123', '123456');
    assert.equal(res.needsCode, true);
    assert.match(res.errorReason!, /schon benutzt/);
  });

  it('bietet die neue Einrichtung nur nach der Freigabe an und speichert dabei kein Token', async () => {
    useFakeServer(() => ({ status: 401, body: { sip2fa: 'setup_required', setupAllowed: true } }));
    assert.deepEqual(await authenticateWithPocketBaseUsers('admin', 'geheim123'), {
      setupAllowed: true,
    });
    useFakeServer(() => ({ status: 401, body: { sip2fa: 'setup_required', setupAllowed: false } }));
    const res = await authenticateWithPocketBaseUsers('admin', 'geheim123');
    assert.ok(res.errorReason);
    assert.equal(res.setupAllowed, false);
    assert.equal(pb.authStore.token, '');
  });

  it('verlangt bei einem vorläufigen Passwort zuerst ein eigenes und speichert kein Token', async () => {
    useFakeServer(() => ({ status: 401, body: { status: 401, sipPassword: 'change_required' } }));
    assert.deepEqual(await authenticateWithPocketBaseUsers('mia', 'vorläufig1'), {
      mustChangePassword: true,
    });
    assert.equal(pb.authStore.token, '');
  });

  it('ändert ein vorläufiges Passwort und erklärt Fehler verständlich', async () => {
    useFakeServer(() => ({ status: 200, body: { changed: true } }));
    assert.equal(await changeTemporaryPassword('Mia.Muster', 'alt', 'neues-passwort'), null);
    assert.deepEqual(requests[0].body, {
      identity: 'mia.muster@schuelerunion.at',
      oldPassword: 'alt',
      newPassword: 'neues-passwort',
    });
    useFakeServer(() => ({ status: 400, body: { sipPassword: 'too_short' } }));
    assert.match((await changeTemporaryPassword('mia', 'alt', 'kurz'))!, /mindestens 10/);
    useFakeServer(() => ({ status: 503, body: {} }));
    assert.match((await changeTemporaryPassword('mia', 'alt', 'neu'))!, /später/);
  });

  it('erzeugt lange, unterschiedliche Passwörter ohne verwechselbare Zeichen', () => {
    const passwords = Array.from({ length: 500 }, generateRandomMemberPassword);
    assert.equal(new Set(passwords).size, 500);
    for (const p of passwords) assert.match(p, /^SIP(-[A-HJ-NP-Za-km-z2-9]{4}){3}$/);
  });

  it('unterscheidet ein falsches Passwort von einem Serverfehler', async () => {
    useFakeServer(() => ({ status: 400, body: { status: 400 } }));
    assert.match(
      (await authenticateWithPocketBaseUsers('mia', 'falsch')).errorReason!,
      /Benutzername oder Passwort ist falsch/,
    );
    useFakeServer(() => ({ status: 503, body: {} }));
    assert.match(
      (await authenticateWithPocketBaseUsers('mia', 'geheim123')).errorReason!,
      /nicht erreichbar/,
    );
  });

  it('beendet eine Anmeldung, wenn der Server sie ablehnt, aber nicht bei einem Ausfall', async () => {
    pb.authStore.save(fakeToken('u1'), record() as any);
    useFakeServer(() => ({ status: 503, body: {} }));
    assert.equal((await refreshPocketBaseSession())?.id, 'u1');
    useFakeServer(() => ({ status: 401, body: { status: 401 } }));
    assert.equal(await refreshPocketBaseSession(), null);
    assert.equal(pb.authStore.token, '');
  });
});

describe('Benutzerliste im Admin-Bereich', () => {
  it('enthält nie Admin-Konten', () => {
    const accounts = ['admin', 'strategie', 'mitglied', 'gast', 'admin'].map((role, i) => ({
      id: String(i),
      name: role,
      username: `${role}${i}`,
      role: role as any,
    }));
    assert.deepEqual(
      getManageableAccounts(accounts).map((a) => a.role),
      ['strategie', 'mitglied', 'gast'],
    );
  });
});
