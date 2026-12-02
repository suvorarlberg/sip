import { fakeToken, useFakeServer, wait } from './setup';
import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { pb } from '../src/utils/pocketbaseSync';
import { sipRealtime } from '../src/sip/sipRealtime';
import { DEFAULT_SIP_SESSION } from '../src/sip/types';

const LIVE = 'siplivestate000';
const PENDING = 'sip_pending_session_sync_v1';
const START = '2026-01-01T00:00:00.000Z';
const vote = { type: 'KEINE', note: '', updatedAt: START, updatedBy: 'x', isPublished: false };
const motion = (id: string, extra = {}) => ({
  id,
  type: 'HAUPTANTRAG',
  title: id,
  content: '',
  author: 'x',
  isPreFab: false,
  status: 'approved',
  createdAt: START,
  ...extra,
});

let rows: Record<string, any>;
let version = 0;
let delay = 0;
let failSaves = 0;
let saveCount: Record<string, number> = {};
let noBroadcast = false;
const nextUpdated = () => `2026-01-01 00:00:${String(++version).padStart(2, '0')}.000Z`;

function startServer() {
  useFakeServer(async (req) => {
    await wait(delay);
    // Wie auf dem echten Server: Neue Datensätze darf nur der Superuser anlegen
    if (req.method === 'POST') return { status: 403, body: { status: 403 } };
    const id = req.path.split('/records/')[1];
    if (!id)
      return {
        status: 200,
        body: { items: Object.values(rows).map((r) => ({ id: r.id, updated: r.updated })) },
      };
    if (!rows[id]) return { status: 404, body: { status: 404 } };
    if (req.method === 'PATCH') {
      if (failSaves > 0) {
        failSaves--;
        return { status: 500, body: { status: 500 } };
      }
      const base = req.headers.get('X-SiP-Base');
      if (!base) return { status: 428, body: { status: 428 } };
      if (base !== rows[id].updated) return { status: 409, body: { status: 409 } };
      if (noBroadcast && id === LIVE && req.body.payload.directMessages?.length) {
        return { status: 403, body: { status: 403, sipSave: 'broadcast_forbidden' } };
      }
      saveCount[id] = (saveCount[id] || 0) + 1;
      rows[id] = { ...rows[id], payload: req.body.payload, updated: nextUpdated() };
    }
    return { status: 200, body: structuredClone(rows[id]) };
  });
}

const service = sipRealtime as any;
const live = () => rows[LIVE].payload;

describe('Live-Synchronisation', () => {
  beforeEach(() => {
    localStorage.clear();
    delay = 0;
    failSaves = 0;
    saveCount = {};
    noBroadcast = false;
    const antraege = [
      motion('a1'),
      motion('a2'),
      motion('n1', { type: 'AAA', parentAntragId: 'a1' }),
    ];
    const session = {
      id: 's1',
      title: 'Test',
      strategyNotes: '',
      driveFolderUrl: '',
      activeAntragId: 'a1',
      voteRecommendation: vote,
      antraege,
      memes: [],
      directMessages: [],
      activeDirectMessage: null,
      activityLog: [],
      uploadedDocuments: [],
      updatedAt: START,
    };
    rows = {
      currentsession0: { id: 'currentsession0', payload: session, updated: nextUpdated() },
      [LIVE]: {
        id: LIVE,
        updated: nextUpdated(),
        payload: {
          sessionId: 's1',
          title: 'Test',
          activeAntragId: 'a1',
          voteRecommendation: vote,
          motionPatches: {},
          customAntraege: [],
          deletedAntragIds: [],
          memes: [],
          directMessages: [],
          activityLog: [],
          updatedAt: START,
        },
      },
    };
    pb.authStore.save(fakeToken('u1'), { id: 'u1', collectionName: 'users' } as any);
    // Gerät auf den Serverstand setzen
    clearTimeout(service.fullSessionSyncTimer);
    Object.assign(service, {
      currentSession: structuredClone(session),
      fullSessionSyncTimer: null,
      lastLocalMutationAt: 0,
      lastKnownLiveServerUpdated: rows[LIVE].updated,
      lastKnownSessionServerUpdated: rows.currentsession0.updated,
      syncedBaseOverlay: structuredClone(live()),
      latestLiveOverlay: structuredClone(live()),
      pendingLiveOverlay: null,
      isSyncingLiveOverlay: false,
      isSavingSession: false,
      liveSyncFailures: 0,
      nextLiveSyncRetryAt: 0,
      fullChangeCount: 0,
      savedFullChangeCount: 0,
    });
    service.deletedAntragIds.clear();
    localStorage.setItem('sip_data_owner_v1', 'v2:u1:strategie');
    service.user = { id: 'u1', role: 'strategie' };
    service.access = 'leader';
    startServer();
  });

  after(() => clearTimeout(service.fullSessionSyncTimer));

  it('verliert keine zweite Änderung während eines langsamen Speicherns', async () => {
    delay = 40;
    const first = sipRealtime.decideAntrag('a1', 'ANGENOMMEN');
    await wait(10);
    await sipRealtime.undoDecision('a1', 'Test');
    await first;
    assert.equal(live().motionPatches.a1?.plenumResult ?? null, null);
    assert.equal(localStorage.getItem(PENDING), null);
  });

  it('führt bei einem Konflikt beide Änderungen zusammen', async () => {
    delay = 30;
    const save = sipRealtime.claimAntrag('n1', 'Mia');
    await wait(45);
    // Ein anderes Gerät speichert zwischen Laden und Speichern
    rows[LIVE] = {
      ...rows[LIVE],
      updated: nextUpdated(),
      payload: { ...live(), activeAntragId: 'a2', updatedAt: '2026-01-01T00:00:01.000Z' },
    };
    await save;
    assert.equal(live().motionPatches.n1.claimedBy, 'Mia');
    assert.equal(live().activeAntragId, 'a2');
    assert.equal(sipRealtime.getSession().activeAntragId, 'a2');
  });

  it('merkt sich fehlgeschlagene Änderungen und holt sie nach', async () => {
    failSaves = 2; // direkter Versuch und Ersatzversuch
    await sipRealtime.claimAntrag('n1', 'Mia');
    assert.equal(live().motionPatches.n1, undefined);
    assert.ok(localStorage.getItem(PENDING));
    Object.assign(service, { nextLiveSyncRetryAt: 0, lastLocalMutationAt: 0 });
    await service.pollCloudChanges();
    assert.equal(live().motionPatches.n1.claimedBy, 'Mia');
    assert.equal(localStorage.getItem(PENDING), null);
  });

  it('überschreibt die laufende Sitzung nie mit dem leeren Startzustand', async () => {
    Object.assign(service, {
      currentSession: {
        ...service.currentSession,
        id: 'currentsession0',
        activeAntragId: null,
        antraege: [motion('zu-frueh')],
      },
      syncedBaseOverlay: null,
      lastKnownLiveServerUpdated: '',
      lastKnownSessionServerUpdated: '',
    });
    await sipRealtime.claimAntrag('zu-frueh', 'Mia');
    await wait(400);
    assert.equal(live().sessionId, 's1');
    assert.equal(live().activeAntragId, 'a1');
    assert.equal(rows.currentsession0.payload.id, 's1');
    assert.equal(rows.currentsession0.payload.antraege.length, 3);
  });

  it('behält beim Bearbeiten und Freigeben, wer einen Antrag eingereicht hat', async () => {
    const own = motion('antrag_custom_x', {
      type: 'AAA',
      status: 'pending_approval',
      authorId: 'mia',
    });
    rows[LIVE].payload.customAntraege = [own];
    service.currentSession.antraege.push(structuredClone(own));
    service.syncedBaseOverlay = structuredClone(live());
    await sipRealtime.updateOrApproveAntrag(own.id, {
      title: 'Neu',
      author: 'Anderer Name',
      status: 'approved',
    });
    const saved = live().customAntraege.find((m: any) => m.id === own.id);
    assert.equal(saved.title, 'Neu');
    assert.equal(saved.authorId, 'mia');
  });

  describe('Gerät ohne gespeicherte Sitzungsdaten', () => {
    const claim = (claimedBy: string) => ({
      status: 'approved',
      claimedBy,
      claimedAt: START,
      isActive: false,
      plenumResult: null,
      plenumResultAt: null,
    });
    const find = (id: string) => sipRealtime.getSession().antraege.find((m) => m.id === id);

    beforeEach(() => {
      rows[LIVE].payload.motionPatches = {
        n1: claim('Mia'),
        a2: { ...claim(''), claimedBy: null, plenumResult: 'ANGENOMMEN', plenumResultAt: START },
      };
      Object.assign(service, {
        currentSession: DEFAULT_SIP_SESSION,
        latestLiveOverlay: null,
        syncedBaseOverlay: null,
        lastKnownLiveServerUpdated: '',
        lastKnownSessionServerUpdated: '',
        hasLoadedCloudSession: false,
      });
    });

    it('zeigt nach dem Laden alle Claims und Ergebnisse', async () => {
      await sipRealtime.fetchFromPocketBase();
      assert.equal(find('n1')?.claimedBy, 'Mia');
      assert.equal(find('a2')?.plenumResult, 'ANGENOMMEN');
    });

    it('löscht sie auch mit der ersten eigenen Änderung nicht', async () => {
      await sipRealtime.fetchFromPocketBase();
      await sipRealtime.decideAntrag('a1', 'ABGELEHNT');
      assert.equal(live().motionPatches.a1.plenumResult, 'ABGELEHNT');
      assert.equal(live().motionPatches.n1.claimedBy, 'Mia');
      assert.equal(live().motionPatches.a2.plenumResult, 'ANGENOMMEN');
    });

    it('löscht sie nicht, wenn man etwas ändert, bevor die Anträge geladen sind', async () => {
      service.applyLiveOverlay(structuredClone(live()), rows[LIVE].updated, true);
      assert.equal(sipRealtime.getSession().antraege.length, 0);
      await sipRealtime.setVoteRecommendation({
        type: 'JA',
        note: 'x',
        isPublished: true,
        updatedBy: 'x',
      } as any);
      assert.equal(live().voteRecommendation.type, 'JA');
      assert.equal(live().motionPatches.n1.claimedBy, 'Mia');
      assert.equal(live().motionPatches.a2.plenumResult, 'ANGENOMMEN');
    });
  });

  it('behält Claims zu Anträgen, die ein anderes Gerät gerade erst importiert hat', async () => {
    rows[LIVE].payload.motionPatches.neu = {
      status: 'approved',
      claimedBy: 'Max',
      claimedAt: START,
      isActive: false,
    };
    rows[LIVE].updated = nextUpdated();
    service.applyLiveOverlay(structuredClone(live()), rows[LIVE].updated, true);
    await sipRealtime.claimAntrag('n1', 'Mia');
    assert.equal(live().motionPatches.neu.claimedBy, 'Max');
    assert.equal(live().motionPatches.n1.claimedBy, 'Mia');
  });

  it('entfernt gelöschte Anträge und ersetzt bei einem eigenen Import alle alten Einträge', async () => {
    await sipRealtime.claimAntrag('n1', 'Mia');
    await sipRealtime.deleteAntrag('n1');
    assert.equal(live().motionPatches.n1, undefined);
    await sipRealtime.claimAntrag('a2', 'Max');
    await sipRealtime.importCombinedAntraegeAndStrategy([motion('b1'), motion('b2')] as any);
    assert.equal(live().motionPatches.a2, undefined);
    assert.deepEqual(
      sipRealtime.getSession().antraege.map((m) => m.id),
      ['b1', 'b2'],
    );
  });

  it('überträgt bei normalen Änderungen nur den kleinen Live-Stand', async () => {
    await sipRealtime.updateOrApproveAntrag('a2', { adminNotes: 'Notiz' });
    await sipRealtime.claimAntrag('n1', 'Mia');
    await sipRealtime.decideAntrag('a1', 'ANGENOMMEN');
    await wait(400);
    assert.equal(saveCount.currentsession0 ?? 0, 0);
    assert.equal(live().motionPatches.a2.adminNotes, 'Notiz');

    // Ein anderes Gerät lädt neu und sieht die Anmerkung trotzdem
    Object.assign(service, {
      currentSession: DEFAULT_SIP_SESSION,
      latestLiveOverlay: null,
      syncedBaseOverlay: null,
      lastKnownLiveServerUpdated: '',
      lastKnownSessionServerUpdated: '',
      hasLoadedCloudSession: false,
      lastLocalMutationAt: 0,
    });
    await sipRealtime.fetchFromPocketBase();
    const a2 = sipRealtime.getSession().antraege.find((m) => m.id === 'a2');
    assert.equal(a2?.adminNotes, 'Notiz');
  });

  it('verwirft eine Nachricht an alle ohne Recht und speichert den Rest', async () => {
    noBroadcast = true;
    await sipRealtime.publishDirectMessage({
      title: 'T',
      content: 'Hallo',
      author: 'Test',
      priority: 'info',
    } as any);
    await sipRealtime.claimAntrag('n1', 'Mia');
    assert.equal(live().motionPatches.n1.claimedBy, 'Mia');
    assert.equal(live().directMessages.length, 0);
    assert.equal(sipRealtime.getSession().directMessages?.length ?? 0, 0);
    assert.equal(localStorage.getItem(PENDING), null);
  });

  it('schließt automatisch nur den erwarteten Antrag', async () => {
    await sipRealtime.clearActiveAntrag(undefined, 'a2');
    assert.equal(sipRealtime.getSession().activeAntragId, 'a1');
    await sipRealtime.clearActiveAntrag(undefined, 'a1');
    assert.equal(live().activeAntragId, null);
  });

  // Hält das Ergebnis vieler Aktionen fest, damit beim Umbau von sipRealtime nichts verloren geht.
  // Neu aufnehmen (nur wenn sich das Verhalten absichtlich ändert): SIP_UPDATE_SNAPSHOT=1 npm test
  it('liefert nach vielen Aktionen denselben Stand wie vorher', async () => {
    const r = sipRealtime;
    await r.activateAntrag('a1');
    await r.setVoteRecommendation({
      type: 'JA',
      note: 'Begründung',
      updatedBy: 'x',
      isPublished: true,
    });
    await r.claimAntrag('n1', 'Mia');
    await r.unclaimAntrag('n1', 'Mia');
    await r.claimAntrag('n1', 'Max');
    const custom = r.submitCustomAntrag({
      type: 'WM',
      title: 'Eigene WM',
      content: 'Text',
      author: 'Max',
      isActive: false,
      parentAntragId: 'a1',
    });
    await r.updateOrApproveAntrag(custom.id, { status: 'approved' });
    await r.updateOrApproveAntrag('n1', { title: 'Neuer Titel', content: 'Neuer Text' });
    await r.decideAntrag('n1', 'ANGENOMMEN');
    await r.undoDecision('n1');
    await r.decideAntrag('n1', 'ABGELEHNT');
    await r.saveDirectMessageDraft({
      title: 'Entwurf',
      content: 'Inhalt',
      author: 'Max',
      priority: 'normal',
    } as any);
    await r.publishDirectMessage({
      title: 'Jetzt',
      content: 'Inhalt',
      author: 'Max',
      priority: 'normal',
    } as any);
    await r.addMeme({ author: 'Max', imageUrl: 'https://example.test/m.png', caption: 'Meme' });
    const memeId = r.getSession().memes[0]?.id;
    if (memeId) await r.toggleMemeReaction(memeId, '👍', 'Max');
    await r.updateSessionMetadata({ title: 'Neuer Titel der Sitzung' } as any);
    await r.deleteAntrag('a2');
    await wait(80);

    const normalize = (value: unknown) =>
      JSON.parse(
        JSON.stringify(value)
          .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, 'ZEIT')
          .replace(/\d{12,}(_[a-z0-9]+)?/g, 'NR'),
      );
    const session = r.getSession() as any;
    const state = normalize({
      session: { ...session, activityLog: session.activityLog.map((e: any) => e.action) },
      live: { ...live(), activityLog: (live().activityLog || []).map((e: any) => e.action) },
    });
    const file = 'tests/fixtures/realtimeActions.json';
    const { existsSync, readFileSync, writeFileSync, mkdirSync } = await import('node:fs');
    if (process.env.SIP_UPDATE_SNAPSHOT || !existsSync(file)) {
      mkdirSync('tests/fixtures', { recursive: true });
      writeFileSync(file, JSON.stringify(state, null, 2) + '\n');
    }
    assert.deepEqual(state, JSON.parse(readFileSync(file, 'utf8')));
  });

  it('lässt die Sitzung stehen, wenn das Archivieren fehlschlägt', async () => {
    await assert.rejects(sipRealtime.archiveAndClearCurrentSession());
    assert.equal(sipRealtime.getSession().id, 's1');
    assert.equal(sipRealtime.getSession().antraege.length, 3);
  });
});
