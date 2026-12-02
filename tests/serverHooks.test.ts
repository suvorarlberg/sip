import './setup';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';

// Prüft den echten Server-Code mit nachgebauten PocketBase-Funktionen. Das ersetzt keinen Test mit
// einer echten PocketBase, zum Beispiel vor einem Update oder nach Änderungen an den Hooks.
const $security = {
  equal: (a: string, b: string) => a === b,
  hs256: (text: string, key: string) => crypto.createHmac('sha256', key).update(text).digest('hex'),
  randomStringWithAlphabet: (n: number, alphabet: string) =>
    Array.from(crypto.randomBytes(n), (b) => alphabet[b % alphabet.length]).join(''),
};

function loadLib(): any {
  const module = { exports: {} as any };
  new Function('module', '$security', readFileSync('server/pb_hooks/sip_2fa_lib.js', 'utf8'))(
    module,
    $security,
  );
  return module.exports;
}

class FakeRecord {
  constructor(public data: Record<string, any>) {}
  set(key: string, value: any) {
    this.data[key] = value;
  }
  getString(key: string) {
    return String(this.data[key] ?? '');
  }
  getInt(key: string) {
    return Math.trunc(this.data[key] || 0);
  }
  getFloat(key: string) {
    return Number(this.data[key] || 0);
  }
  getBool(key: string) {
    return Boolean(this.data[key]);
  }
}

describe('2FA auf dem Server', () => {
  const lib = loadLib();
  const app = { save() {} };
  const step = () => Math.floor(Date.now() / 30000);
  let record: FakeRecord;
  beforeEach(() => {
    record = new FakeRecord({ secret: lib.newSecret(), enabled: true });
  });

  it('berechnet Codes nach dem TOTP-Standard (RFC 6238)', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    for (const [time, code] of [
      [59, '287082'],
      [1111111109, '081804'],
      [1234567890, '005924'],
    ] as const) {
      assert.equal(lib.totp(secret, Math.floor(time / 30)), code);
    }
  });

  it('nimmt jeden App-Code nur einmal an, danach aber den nächsten', () => {
    const now = step();
    const code = lib.totp(record.data.secret, now);
    assert.equal(lib.consumeCode(app, record, code), 'ok');
    // Verständliche Meldung statt „falsch“, und kein Fehlversuch
    for (let i = 0; i < 6; i++) assert.equal(lib.consumeCode(app, record, code), 'used');
    assert.equal(record.getInt('failed'), 0);
    assert.equal(lib.consumeCode(app, record, lib.totp(record.data.secret, now + 1)), 'ok');
  });

  it('speichert Notfallcodes nur als Hash und nimmt jeden nur einmal an', () => {
    const codes = lib.newBackupCodes(record);
    assert.equal(codes.length, 10);
    assert.equal(record.data.code_hashes.includes(codes[0].replace('-', '')), false);
    assert.equal(lib.consumeCode(app, record, codes[0].toLowerCase()), 'ok');
    assert.equal(lib.consumeCode(app, record, codes[0]), 'invalid');
    assert.equal(lib.readHashes(record).length, 9);
  });

  it('sperrt nach 5 Fehlversuchen auch richtige Codes', () => {
    const codes = lib.newBackupCodes(record);
    for (let i = 0; i < 5; i++) assert.equal(lib.consumeCode(app, record, 'FALSCH22'), 'invalid');
    assert.equal(lib.consumeCode(app, record, codes[0]), 'locked');
    record.data.locked_until = Date.now() - 1;
    assert.equal(lib.consumeCode(app, record, codes[0]), 'ok');
  });
});

describe('Mehrere 2FA-Geräte und Wiederherstellung', () => {
  const lib = loadLib();
  const app = { save() {} };
  const code = (secret: string, offset = 0) =>
    lib.totp(secret, Math.floor(Date.now() / 30000) + offset);
  const user = (extra = {}) =>
    Object.assign(new FakeRecord({ role: 'admin', ...extra }), {
      validatePassword: (pw: string) => pw === 'richtig',
    });

  /** Eintrag, wie ihn die vorherige Version gespeichert hat */
  function oldEntry() {
    const secret = lib.newSecret();
    const backup = 'ABCD2345';
    const record = new FakeRecord({
      secret,
      enabled: true,
      last_step: 0,
      code_hashes: JSON.stringify([$security.hs256(backup, secret)]),
    });
    return { record, secret, backup };
  }
  function addDevice(record: FakeRecord, name: string, recovery = false) {
    const secret = lib.startDevice(app, record, name, recovery);
    return { secret, outcome: lib.confirmDevice(app, record, code(secret), recovery) };
  }

  it('übernimmt das bisherige Gerät und lässt beim Hinzufügen alles andere gültig', () => {
    const { record, secret, backup } = oldEntry();
    const tablet = addDevice(record, 'Tablet');
    assert.equal(tablet.outcome.result, 'ok');
    assert.deepEqual(tablet.outcome.codes, []);
    assert.deepEqual(
      lib.listDevices(record).map((d: any) => d.name),
      ['Erstes Gerät', 'Tablet'],
    );
    assert.equal(lib.consumeCode(app, record, code(secret)), 'ok');
    assert.equal(lib.consumeCode(app, record, code(tablet.secret, 1)), 'ok');
    assert.equal(lib.consumeCode(app, record, backup), 'ok');
  });

  it('gibt in der Geräteliste keine Schlüssel heraus', () => {
    const { record } = oldEntry();
    assert.deepEqual(Object.keys(lib.listDevices(record)[0]).sort(), ['created', 'id', 'name']);
  });

  it('entfernt ein Gerät sofort, aber nie das letzte. Alte Notfallcodes bleiben gültig', () => {
    const { record, secret, backup } = oldEntry();
    const tablet = addDevice(record, 'Tablet');
    assert.equal(lib.removeDevice(app, record, 'first'), 'ok');
    assert.equal(lib.consumeCode(app, record, code(secret)), 'invalid');
    assert.equal(lib.consumeCode(app, record, code(tablet.secret, 1)), 'ok');
    assert.equal(lib.consumeCode(app, record, backup), 'ok');
    assert.equal(lib.removeDevice(app, record, lib.listDevices(record)[0].id), 'last_device');
    assert.equal(lib.removeDevice(app, record, 'gibt-es-nicht'), 'not_found');
  });

  it('lässt ein Gerät erst nach der Bestätigung gelten und begrenzt Zeit und Anzahl', () => {
    const { record } = oldEntry();
    const secret = lib.startDevice(app, record, 'Handy', false);
    assert.equal(lib.consumeCode(app, record, code(secret)), 'invalid');
    const pending = JSON.parse(record.data.pending_device);
    record.data.pending_device = JSON.stringify({ ...pending, until: Date.now() - 1 });
    assert.equal(lib.confirmDevice(app, record, code(secret), false).result, 'expired');
    for (let i = 0; i < 4; i++) assert.equal(addDevice(record, `Gerät ${i}`).outcome.result, 'ok');
    assert.equal(addDevice(record, 'zu viel').outcome.result, 'too_many');
  });

  it('erlaubt eine Wiederherstellung nur nach Freigabe, mit Passwort, einmal und 15 Minuten lang', () => {
    const { record, secret, backup } = oldEntry();
    assert.equal(lib.checkRecovery(app, record, user(), 'richtig'), 'not_allowed');
    record.set('allow_setup', true);
    lib.applyAllowSetup(record);
    assert.equal(record.getBool('allow_setup'), false);
    assert.ok(record.getFloat('setup_until') - Date.now() <= 15 * 60 * 1000);
    assert.equal(lib.checkRecovery(app, record, user(), 'falsch'), 'password');
    assert.equal(lib.checkRecovery(app, record, user(), 'richtig'), 'ok');

    // Ohne abgeschlossene Einrichtung gilt weiter nur das alte Gerät
    const recovery = addDevice(record, 'Neues Handy', true);
    assert.equal(recovery.outcome.codes.length, 10);
    assert.equal(lib.listDevices(record).length, 1);
    assert.equal(lib.consumeCode(app, record, code(secret)), 'invalid');
    assert.equal(lib.consumeCode(app, record, backup), 'invalid');
    assert.equal(lib.consumeCode(app, record, recovery.outcome.codes[0]), 'ok');
    assert.equal(lib.checkRecovery(app, record, user(), 'richtig'), 'not_allowed');
  });

  it('lässt abgelaufene Freigaben, gesperrte Konten und Nicht-Admins nicht zu', () => {
    const { record } = oldEntry();
    record.set('setup_until', Date.now() - 1);
    assert.equal(lib.checkRecovery(app, record, user(), 'richtig'), 'not_allowed');
    record.set('setup_until', Date.now() + 60000);
    for (const extra of [
      { role: 'mitglied' },
      { isDisabled: true },
      { expiresAt: '2020-01-01 00:00:00.000Z' },
    ]) {
      assert.equal(lib.checkRecovery(app, record, user(extra), 'richtig'), 'not_allowed');
    }
    assert.equal(lib.checkRecovery(app, null, user(), 'richtig'), 'not_allowed');
  });

  it('sperrt die Wiederherstellung nach 5 falschen Passwörtern', () => {
    const { record } = oldEntry();
    record.set('setup_until', Date.now() + 60000);
    for (let i = 0; i < 5; i++)
      assert.equal(lib.checkRecovery(app, record, user(), 'falsch'), 'password');
    assert.equal(lib.checkRecovery(app, record, user(), 'richtig'), 'locked');
  });

  it('nimmt ein normal vorbereitetes Gerät nicht für eine Wiederherstellung und umgekehrt', () => {
    const { record } = oldEntry();
    record.set('setup_until', Date.now() + 60000);
    const normal = lib.startDevice(app, record, 'A', false);
    assert.equal(lib.confirmDevice(app, record, code(normal), true).result, 'expired');
    const recovery = lib.startDevice(app, record, 'B', true);
    assert.equal(lib.confirmDevice(app, record, code(recovery), false).result, 'expired');
  });
});

describe('Vorläufige Passwörter', () => {
  const module = { exports: {} as any };
  new Function('module', readFileSync('server/pb_hooks/sip_password_lib.js', 'utf8'))(module);
  const lib = module.exports;

  it('verlangt die Änderung nur von Mitgliedern und Strategieführung', () => {
    const roles = ['mitglied', 'strategie', 'gast', 'admin', ''];
    assert.deepEqual(
      roles.filter((r) => lib.mustChangeFor(r)),
      ['mitglied', 'strategie'],
    );
    assert.equal(
      lib.mustChange(new FakeRecord({ role: 'mitglied', mustChangePassword: true })),
      true,
    );
    assert.equal(lib.mustChange(new FakeRecord({ role: 'mitglied' })), false);
    assert.equal(lib.mustChange(new FakeRecord({ role: 'gast', mustChangePassword: true })), false);
  });

  it('prüft das neue Passwort und verlangt dieselbe Mindestlänge wie die App', async () => {
    const { OWN_PASSWORD_MIN_LENGTH: min } = await import('../src/utils/pocketbaseAuth');
    assert.equal(lib.checkNewPassword('alt', 'x'.repeat(min)), 'ok');
    assert.equal(lib.checkNewPassword('alt', 'x'.repeat(min - 1)), 'too_short');
    assert.equal(lib.checkNewPassword('alt', 'ä'.repeat(36)), 'too_long');
    assert.equal(lib.checkNewPassword('gleiches-pw', 'gleiches-pw'), 'same');
    assert.equal(lib.checkNewPassword('alt', ' mit-leerzeichen'), 'spaces');
  });
});

describe('Speicherprüfung auf dem Server', () => {
  function runHook({ base = '', current = 'v1', superuser = false, requireBase = false }) {
    let hook: any;
    const source = readFileSync('server/pb_hooks/sip_save_check.pb.js', 'utf8').replace(
      /const REQUIRE_BASE = (true|false);/,
      `const REQUIRE_BASE = ${requireBase};`,
    );
    new Function('onRecordUpdateRequest', source)((fn: any, collection: string) => {
      assert.equal(collection, 'sip_state');
      hook = fn;
    });
    let saved = false;
    let savedInTransaction = false;
    let status = 0;
    const txApp = { findRecordById: () => new FakeRecord({ updated: current }) };
    const app = { runInTransaction: (fn: any) => fn(txApp) };
    const event = {
      app: app as any,
      record: { id: 'siplivestate000' },
      hasSuperuserAuth: () => superuser,
      requestInfo: () => ({ headers: base ? { x_sip_base: base } : {} }),
      next() {
        saved = true;
        savedInTransaction = event.app === txApp;
      },
      json(code: number) {
        status = code;
      },
    };
    hook(event);
    assert.equal(event.app, app);
    return { saved, savedInTransaction, status };
  }

  it('speichert nur auf dem aktuellen Stand und in derselben Transaktion', () => {
    assert.deepEqual(runHook({ base: 'v1' }), { saved: true, savedInTransaction: true, status: 0 });
  });

  it('lehnt einen veralteten Stand ab, ohne zu speichern', () => {
    const result = runHook({ base: 'alt' });
    assert.equal(result.saved, false);
    assert.equal(result.status, 409);
  });

  it('lehnt alte App-Versionen ab, wenn der Schalter an ist, aber nicht den Superuser', () => {
    assert.equal(runHook({ requireBase: true }).status, 428);
    assert.equal(runHook({ requireBase: true }).saved, false);
    assert.equal(runHook({ requireBase: true, superuser: true }).saved, true);
  });
});

describe('Schutz der Admin-Konten', () => {
  const handlers: Record<string, (e: any) => void> = {};
  const names = [
    'onRecordCreateRequest',
    'onRecordUpdateRequest',
    'onRecordDeleteRequest',
    'onRecordConfirmPasswordResetRequest',
    'onRecordConfirmEmailChangeRequest',
  ];
  class ForbiddenError extends Error {}
  new Function(
    ...names,
    'ForbiddenError',
    readFileSync('server/pb_hooks/sip_admin_protect.pb.js', 'utf8'),
  )(
    ...names.map((name) => (fn: any, collection: string) => {
      assert.equal(collection, 'users');
      handlers[name] = fn;
    }),
    ForbiddenError,
  );
  function run(name: string, role: string, { before = role, superuser = false } = {}) {
    let saved = false;
    const record: any = new FakeRecord({ role });
    record.original = () => new FakeRecord({ role: before });
    const event = {
      record,
      hasSuperuserAuth: () => superuser,
      next: () => {
        saved = true;
      },
    };
    try {
      handlers[name](event);
    } catch (err) {
      assert.ok(err instanceof ForbiddenError);
    }
    return saved;
  }

  it('erlaubt Anlegen, Ändern und Löschen von Admins nur dem Superuser', () => {
    for (const name of names.slice(0, 3)) {
      assert.equal(run(name, 'admin'), false, name);
      assert.equal(run(name, 'admin', { superuser: true }), true, name);
      for (const role of ['strategie', 'mitglied', 'gast'])
        assert.equal(run(name, role), true, name);
    }
  });

  it('lässt sich nicht über einen Rollenwechsel umgehen', () => {
    assert.equal(run('onRecordUpdateRequest', 'mitglied', { before: 'admin' }), false);
    assert.equal(run('onRecordUpdateRequest', 'admin', { before: 'mitglied' }), false);
  });

  it('erlaubt Admins auch keinen Passwort- oder E-Mail-Wechsel per Link', () => {
    for (const name of names.slice(3)) {
      assert.equal(run(name, 'admin'), false, name);
      assert.equal(run(name, 'mitglied'), true, name);
    }
  });
});

describe('Rechte für Chats', () => {
  const module = { exports: {} as any };
  new Function('module', readFileSync('server/pb_hooks/sip_chats_lib.js', 'utf8'))(module);
  const lib = module.exports;

  it('nimmt die Voreinstellung der Rolle', () => {
    assert.equal(lib.rightsFor(null, { id: 'a', role: 'gast' }).startDirect, false);
    assert.equal(lib.rightsFor(null, { id: 'a', role: 'mitglied' }).startDirect, true);
    assert.equal(lib.rightsFor(null, { id: 'a', role: 'strategie' }).createGroup, true);
    assert.equal(lib.rightsFor(null, { id: 'a', role: 'unbekannt' }).startDirect, false);
  });

  it('Ausnahmen für Personen gehen vor die Rolle', () => {
    const stored = {
      roles: { mitglied: { createGroup: true } },
      users: { b: { createGroup: false } },
    };
    assert.equal(lib.rightsFor(stored, { id: 'a', role: 'mitglied' }).createGroup, true);
    assert.equal(lib.rightsFor(stored, { id: 'b', role: 'mitglied' }).createGroup, false);
  });

  it('ohne Zugang zu Chats gibt es keine Rechte darin', () => {
    const r = lib.rightsFor({ users: { a: { chat: false } } }, { id: 'a', role: 'strategie' });
    assert.deepEqual(
      [r.chat, r.startDirect, r.createGroup, r.deleteChats],
      [false, false, false, false],
    );
    assert.equal(r.broadcast, true);
  });

  it('prüft Kennungen und Gegenüber', () => {
    assert.deepEqual(
      lib.cleanIds(
        ['abcdefghijklmno', 'abcdefghijklmno', 'x', 'meinekennung123'],
        'meinekennung123',
      ),
      ['abcdefghijklmno'],
    );
    assert.equal(lib.canBeContacted({ role: 'admin' }), false);
    assert.equal(
      lib.canBeContacted({ role: 'gast', expiresAt: '2000-01-01 00:00:00.000Z' }),
      false,
    );
    assert.equal(lib.canBeContacted({ role: 'mitglied' }), true);
    assert.equal(lib.pairKey('b', 'a'), 'a_b');
  });
});

describe('Nachrichten an alle: Prüfung beim Speichern der Leitung', () => {
  const module = { exports: {} as any };
  new Function('module', readFileSync('server/pb_hooks/sip_chats_lib.js', 'utf8'))(module);
  const check = module.exports.broadcastViolation;
  const m = (id: string, extra = {}) => ({ id, title: id, content: 'x', status: 'published', ...extra });
  const all = { broadcast: true, deleteBroadcast: true };
  const none = { broadcast: false, deleteBroadcast: false };

  it('lässt andere Änderungen immer zu', () => {
    const before = { directMessages: [m('a')], activeDirectMessage: m('a'), memes: [] };
    const after = { ...before, memes: [{ id: 'neu' }] };
    assert.equal(check(before, after, none), null);
    assert.equal(check(before, { memes: [] }, none), null);
  });

  it('braucht für neue, geänderte und angezeigte Nachrichten das Recht', () => {
    const before = { directMessages: [m('a')], activeDirectMessage: null };
    assert.equal(check(before, { directMessages: [m('a'), m('b')], activeDirectMessage: null }, none), 'broadcast');
    assert.equal(check(before, { directMessages: [m('a', { content: 'neu' })] }, none), 'broadcast');
    assert.equal(check(before, { directMessages: [m('a')], activeDirectMessage: m('a') }, none), 'broadcast');
    assert.equal(check(before, { directMessages: [m('a'), m('b')], activeDirectMessage: m('b') }, all), null);
  });

  it('braucht zum Löschen das eigene Recht, zum Ausblenden eines von beiden', () => {
    const before = { directMessages: [m('a')], activeDirectMessage: m('a') };
    assert.equal(check(before, { directMessages: [], activeDirectMessage: null }, { broadcast: true, deleteBroadcast: false }), 'deleteBroadcast');
    assert.equal(check(before, { directMessages: [m('a')], activeDirectMessage: null }, { broadcast: false, deleteBroadcast: true }), null);
    assert.equal(check(before, { directMessages: [m('a')], activeDirectMessage: null }, none), 'broadcast');
  });
});
