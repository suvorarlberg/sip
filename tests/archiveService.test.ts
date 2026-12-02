import { requests, useFakeServer } from './setup';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { archiveCurrentSession } from '../src/sip/utils/archiveService';

const session: any = { id: 's1', title: 'Test', antraege: [], activityLog: [] };

describe('Archiv', () => {
  it('verliert bei einem Konflikt keinen Eintrag eines anderen Geräts', async () => {
    let record = {
      id: 'siparchives0000',
      updated: 'v1',
      payload: { archives: [{ id: 'alt' }] as any[] },
    };
    let firstSave = true;
    useFakeServer((req) => {
      if (req.method === 'GET') return { status: 200, body: record };
      if (firstSave) {
        // Ein anderes Gerät war schneller
        firstSave = false;
        record = {
          ...record,
          updated: 'v2',
          payload: { archives: [{ id: 'anderes' }, { id: 'alt' }] },
        };
      }
      if (req.headers.get('X-SiP-Base') !== record.updated)
        return { status: 409, body: { status: 409 } };
      record = { ...record, updated: 'v3', payload: req.body.payload };
      return { status: 200, body: record };
    });
    const archives = await archiveCurrentSession(session, 'Test');
    assert.equal(archives.length, 3);
    assert.deepEqual(
      record.payload.archives.slice(1).map((a) => a.id),
      ['anderes', 'alt'],
    );
  });

  it('meldet einen Fehler und speichert nichts, wenn das Archiv nicht geladen werden kann', async () => {
    localStorage.setItem('sip_archived_sessions_v1', JSON.stringify([{ id: 'veraltet' }]));
    useFakeServer(() => ({ status: 403, body: { status: 403 } }));
    await assert.rejects(archiveCurrentSession(session, 'Test'), /nicht vom Server geladen/);
    assert.equal(
      requests.some((r) => r.method !== 'GET'),
      false,
    );
  });
});
