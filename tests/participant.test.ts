import { fakeToken, requests, useFakeServer } from './setup';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { pb } from '../src/utils/pocketbaseSync';
import { sipRealtime } from '../src/sip/sipRealtime';
import { DEFAULT_SIP_SESSION } from '../src/sip/types';
import { buildParticipantOverlay, EMPTY_PARTICIPANT_DATA } from '../src/sip/utils/participantSync';

const START = '2026-01-01T00:00:00.000Z';
const OWNER = 'sip_data_owner_v1';
const PENDING = 'sip_pending_session_sync_v1';
const LEADER_KEYS = [
  'sip_session_state_v1',
  'sip_live_overlay_v1',
  PENDING,
  'sip_live_base_v1',
  'sip_last_live_server_updated_v1',
  'sip_archived_sessions_v1',
];
const service = sipRealtime as any;
const motion = (id: string, extra = {}) => ({
  id,
  type: 'AAA',
  title: id,
  content: 'Text',
  author: 'Mia',
  isPreFab: false,
  createdAt: START,
  status: 'approved',
  ...extra,
});

let rows: Record<string, any>;
let personal: any;
let action: { status: number; body: any };

function startServer() {
  useFakeServer((req) => {
    if (req.path === '/api/sip/action') return action;
    if (req.path === '/api/collections/sip_personal/records') {
      return { status: 200, body: { items: personal ? [{ id: 'p', payload: personal }] : [] } };
    }
    const id = req.path.split('/sip_public/records/')[1];
    if (id) return { status: 200, body: rows[id] };
    if (req.path === '/api/collections/sip_public/records') {
      return {
        status: 200,
        body: { items: Object.values(rows).map((r) => ({ id: r.id, updated: r.updated })) },
      };
    }
    return { status: 403, body: { status: 403 } };
  });
}

function reset() {
  clearInterval(service.syncInterval);
  clearTimeout(service.fullSessionSyncTimer);
  Object.assign(service, {
    user: null,
    access: 'none',
    isInitialized: false,
    syncInterval: null,
    fullSessionSyncTimer: null,
    currentSession: DEFAULT_SIP_SESSION,
    latestLiveOverlay: null,
    syncedBaseOverlay: null,
    hasLoadedCloudSession: false,
    participantData: EMPTY_PARTICIPANT_DATA,
    participantUpdated: {},
    fullChangeCount: 0,
    savedFullChangeCount: 0,
  });
}

describe('Mitglieder und Gäste', () => {
  beforeEach(() => {
    localStorage.clear();
    reset();
    action = { status: 200, body: { id: '' } };
    personal = {
      sessionId: 's1',
      motions: [
        motion('antrag_custom_1', { status: 'pending_approval' }),
        motion('antrag_custom_2', { status: 'rejected', type: 'HAUPTANTRAG' }),
      ],
    };
    const row = (id: string, payload: any) => [id, { id, updated: START, payload }];
    rows = Object.fromEntries([
      row('sippubliccont00', {
        sessionId: 's1',
        antraege: [motion('a1', { type: 'HAUPTANTRAG' }), motion('n1')],
      }),
      row('sippubliclive00', {
        sessionId: 's1',
        title: 'Test',
        activeAntragId: 'a1',
        voteRecommendation: DEFAULT_SIP_SESSION.voteRecommendation,
        motionPatches: {
          n1: { status: 'approved', claimedBy: 'Max', claimedAt: START, isActive: false },
        },
        customAntraege: [],
        directMessages: [],
        activeDirectMessage: null,
        updatedAt: START,
      }),
      row('sippublicmemes0', { sessionId: 's1', memes: [] }),
    ]);
    pb.authStore.save(fakeToken('mia'), { id: 'mia', collectionName: 'users' } as any);
    startServer();
  });
  afterEach(reset);

  const find = (id: string) => sipRealtime.getSession().antraege.find((m) => m.id === id);

  it('zeigt den freigegebenen Stand und eigene Anträge mit ihrem echten Status', async () => {
    sipRealtime.setUser({ id: 'mia', role: 'mitglied' });
    await service.refreshParticipant();
    assert.equal(find('n1')?.claimedBy, 'Max');
    assert.equal(find('antrag_custom_1')?.status, 'pending_approval');
    assert.equal(find('antrag_custom_1')?.claimedBy, 'Mia');
    assert.equal(find('antrag_custom_2')?.status, 'rejected');
    assert.equal(find('antrag_custom_2')?.claimedBy, null);
    for (const key of LEADER_KEYS) assert.equal(localStorage.getItem(key), null, key);
  });

  it('entfernt, was nicht mehr freigegeben ist', async () => {
    sipRealtime.setUser({ id: 'mia', role: 'mitglied' });
    await service.refreshParticipant();
    rows.sippubliccont00 = {
      ...rows.sippubliccont00,
      updated: '2026-01-02',
      payload: { sessionId: 's1', antraege: [motion('a1', { type: 'HAUPTANTRAG' })] },
    };
    await service.refreshParticipant();
    assert.equal(find('n1'), undefined);
    assert.ok(find('a1'));
  });

  it('mischt keine Teile verschiedener Sitzungen', () => {
    const live = { ...rows.sippubliclive00.payload, sessionId: 's2' };
    const result = buildParticipantOverlay({
      content: rows.sippubliccont00.payload,
      live,
      memes: { sessionId: 's1', memes: [{} as any] },
      personal,
    })!;
    assert.deepEqual(result.antraege, []);
    assert.deepEqual(result.overlay.customAntraege, []);
    assert.deepEqual(result.overlay.memes, []);
  });

  it('nimmt nach der Freigabe den öffentlichen Stand', () => {
    const live = { ...rows.sippubliclive00.payload, customAntraege: [motion('antrag_custom_1')] };
    const { overlay } = buildParticipantOverlay({ content: null, live, memes: null, personal })!;
    assert.equal(overlay.customAntraege.filter((m) => m.id === 'antrag_custom_1').length, 1);
    assert.equal(overlay.motionPatches.antrag_custom_1, undefined);
  });

  for (const role of ['mitglied', 'gast', 'presse', '']) {
    it(`liest und schreibt sip_state nie (Rolle „${role}“)`, async () => {
      sipRealtime.setUser({ id: 'mia', role });
      await service.refreshParticipant();
      await sipRealtime.claimAntrag('n1', 'Mia');
      await sipRealtime.unclaimAntrag('n1', 'Mia');
      await sipRealtime.decideAntrag('a1', 'ANGENOMMEN');
      await sipRealtime.clearActiveAntrag();
      await sipRealtime.updateStrategyNotes('x');
      await sipRealtime.ensureDocumentsLoaded('s1');
      await sipRealtime.fetchFromPocketBase(undefined, true);
      await service.pollCloudChanges();
      await service.setupPocketBase();
      await service.syncFullSessionRecord(sipRealtime.getSession());
      assert.deepEqual(
        requests.filter((r) => /sip_state|sip_documents/.test(r.path)),
        [],
      );
      for (const key of LEADER_KEYS) assert.equal(localStorage.getItem(key), null, key);
    });
  }

  it('schickt nur die Aktion, nie Name oder Rolle', async () => {
    sipRealtime.setUser({ id: 'mia', role: 'gast' });
    await sipRealtime.claimAntrag('n1', 'Anderer Name');
    await sipRealtime.submitForApproval({ ...motion('x'), author: 'Anderer Name' } as any);
    const sent = requests.filter((r) => r.path === '/api/sip/action').map((r) => r.body);
    assert.deepEqual(sent[0], { type: 'claim', antragId: 'n1' });
    assert.deepEqual(sent[1], {
      type: 'submit',
      antrag: { type: 'AAA', title: 'x', content: 'Text' },
    });
  });

  it('meldet Ablehnungen verständlich und bricht das Einreichen ab', async () => {
    const messages: string[] = [];
    const stop = sipRealtime.onNotification((n) => messages.push(n.message));
    sipRealtime.setUser({ id: 'mia', role: 'mitglied' });
    action = { status: 409, body: { status: 409, sipAction: 'taken' } };
    await sipRealtime.claimAntrag('n1', 'Mia');
    assert.ok(messages.some((m) => /schon geclaimt/.test(m)));
    action = { status: 400, body: { status: 400, sipAction: 'too_many' } };
    await assert.rejects(sipRealtime.submitForApproval(motion('x') as any), /zu viele Anträge/);
    action = { status: 500, body: {} };
    await assert.rejects(
      async () =>
        sipRealtime.addMeme({ author: 'Mia', imageUrl: 'https://x.test/a.png', caption: '' }),
      /nicht erreichbar/,
    );
    stop();
  });

  it('löscht gespeicherte Daten der Leitung, bevor ein anderes Konto etwas sieht', () => {
    for (const role of ['mitglied', 'gast', 'presse', 'strategie']) {
      reset();
      localStorage.setItem(OWNER, 'chef:admin');
      LEADER_KEYS.forEach((key) =>
        localStorage.setItem(
          key,
          JSON.stringify({ geheim: true, antraege: [motion('geheim')], updatedAt: START }),
        ),
      );
      assert.equal(sipRealtime.setUser({ id: 'neu', role }), true);
      assert.equal(find('geheim'), undefined);
      for (const key of LEADER_KEYS)
        assert.equal(localStorage.getItem(key), null, `${role}: ${key}`);
    }
  });

  it('verwirft Daten älterer Versionen, auch nicht gespeicherte Änderungen', () => {
    for (const oldOwner of [null, 'chef:strategie']) {
      reset();
      localStorage.clear();
      if (oldOwner) localStorage.setItem(OWNER, oldOwner);
      LEADER_KEYS.forEach((key) => localStorage.setItem(key, '{"antraege":[],"updatedAt":"x"}'));
      sipRealtime.setUser({ id: 'chef', role: 'strategie' });
      for (const key of LEADER_KEYS) assert.equal(localStorage.getItem(key), null, key);
    }
  });

  it('behält eigene Daten der aktuellen Version beim Neuladen', () => {
    localStorage.setItem(OWNER, 'v2:chef:strategie');
    localStorage.setItem(PENDING, '{}');
    sipRealtime.setUser({ id: 'chef', role: 'strategie' });
    assert.equal(sipRealtime.hasUnsavedChanges(), true);
  });

  it('verlangt bei anderem Konto oder anderer Rolle ein Neuladen', () => {
    assert.equal(sipRealtime.setUser({ id: 'u', role: 'strategie' }), true);
    assert.equal(sipRealtime.setUser({ id: 'u', role: 'strategie' }), true);
    assert.equal(sipRealtime.setUser({ id: 'u', role: 'mitglied' }), false);
    assert.equal(sipRealtime.setUser({ id: 'v', role: 'strategie' }), false);
  });

  it('ein alter Leitungs-Tab speichert nichts mehr, wenn sich ein anderes Konto anmeldet', () => {
    sipRealtime.setUser({ id: 'chef', role: 'admin' });
    localStorage.clear();
    localStorage.setItem(OWNER, 'mia:mitglied');
    service.notify();
    sipRealtime.clearUserData();
    for (const key of LEADER_KEYS) assert.equal(localStorage.getItem(key), null, key);
    assert.equal(localStorage.getItem(OWNER), 'mia:mitglied');
  });

  it('nimmt von anderen Tabs keine Leitungsdaten an', () => {
    sipRealtime.setUser({ id: 'mia', role: 'mitglied' });
    service.handleIncomingMessage({
      type: 'STATE_SYNC',
      session: {
        ...DEFAULT_SIP_SESSION,
        antraege: [motion('geheim')],
        updatedAt: '2099-01-01T00:00:00.000Z',
      },
    });
    assert.equal(find('geheim'), undefined);
  });
});
