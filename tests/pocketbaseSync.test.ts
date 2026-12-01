import { fakeToken, requests, useFakeServer } from './setup';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { pb, querySipRow, upsertSipRow } from '../src/utils/pocketbaseSync';

const row = (extra = {}) => ({ id: 'siplivestate000', payload: { a: 1 }, ...extra });

describe('Speichern auf dem Server', () => {
  beforeEach(() => {
    pb.authStore.clear();
    useFakeServer(null);
  });

  it('schickt Anmeldung und Ausgangsstand mit', async () => {
    pb.authStore.save(fakeToken('u1'), { id: 'u1', collectionName: 'users' } as any);
    useFakeServer(() => ({ status: 200, body: { id: 'siplivestate000', updated: 'neu' } }));
    const res = await upsertSipRow(row({ baseUpdated: 'alt' }));
    assert.equal(res.success, true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].headers.get('X-SiP-Base'), 'alt');
    assert.equal(requests[0].headers.get('Authorization'), fakeToken('u1'));
  });

  it('meldet einen Konflikt und versucht nicht, ihn zu umgehen', async () => {
    useFakeServer(() => ({ status: 409, body: { status: 409 } }));
    const res = await upsertSipRow(row({ baseUpdated: 'alt' }));
    assert.equal(res.success, false);
    assert.equal(res.conflict, true);
    assert.equal(requests.length, 1);
  });

  it('erkennt Konflikte auch bei großen Daten und schickt dabei den Ausgangsstand mit', async () => {
    useFakeServer(() => ({ status: 409, body: { status: 409 } }));
    const res = await upsertSipRow(row({ payload: { t: 'x'.repeat(70000) }, baseUpdated: 'alt' }));
    assert.equal(res.conflict, true);
    assert.equal(requests[0].headers.get('X-SiP-Base'), 'alt');
  });

  it('gibt einen Fehler zurück, wenn das Laden nicht klappt', async () => {
    useFakeServer(() => ({ status: 403, body: { status: 403, message: 'nein' } }));
    const res = await querySipRow('siparchives0000');
    assert.equal(res.data, null);
    assert.ok(res.error);
  });
});
