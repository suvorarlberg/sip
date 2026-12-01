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
  new Function('module', '$security', readFileSync('server/pb_hooks/sip_2fa_lib.js', 'utf8'))(module, $security);
  return module.exports;
}

class FakeRecord {
  constructor(public data: Record<string, any>) {}
  set(key: string, value: any) { this.data[key] = value; }
  getString(key: string) { return String(this.data[key] ?? ''); }
  getInt(key: string) { return Math.trunc(this.data[key] || 0); }
  getFloat(key: string) { return Number(this.data[key] || 0); }
  getBool(key: string) { return Boolean(this.data[key]); }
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
    for (const [time, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924']] as const) {
      assert.equal(lib.totp(secret, Math.floor(time / 30)), code);
    }
  });

  it('nimmt jeden App-Code nur einmal an, danach aber den nächsten', () => {
    const now = step();
    const code = lib.totp(record.data.secret, now);
    assert.equal(lib.consumeCode(app, record, code), 'ok');
    assert.equal(lib.consumeCode(app, record, code), 'invalid');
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
      next() { saved = true; savedInTransaction = event.app === txApp; },
      json(code: number) { status = code; },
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
