import './setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';

const module = { exports: {} as any };
new Function('module', readFileSync('server/pb_hooks/sip_rights_lib.js', 'utf8'))(module);
const lib = module.exports;

const mia = { id: 'u-mia', name: 'Mia', role: 'mitglied' };
const gustav = { id: 'u-gustav', name: 'Gustav', role: 'gast' };
let full: any;
let live: any;
let counter = 0;
const act = (user: any, action: any) =>
  lib.applyAction(full, live, user, action, () => `id${++counter}`);
const motion = (id: string, extra = {}) => ({
  id,
  type: 'AAA',
  title: `Titel ${id}`,
  content: 'Text',
  author: 'x',
  status: 'approved',
  parentAntragId: 'h1',
  ...extra,
});

beforeEach(() => {
  full = {
    id: 's1',
    strategyNotes: 'GEHEIM-notizen',
    driveFolderUrl: 'GEHEIM-drive',
    antraege: [
      motion('h1', {
        type: 'HAUPTANTRAG',
        parentAntragId: undefined,
        rede: 'GEHEIM-rede',
        adminNotes: 'GEHEIM-admin',
        strategyNotes: 'GEHEIM-strategie',
        strategyVoteType: 'GEHEIM-vote',
        neuesFeld: 'GEHEIM-neu',
      }),
      motion('n1'),
      motion('n2', { status: 'rejected', title: 'GEHEIM-abgelehnt' }),
      // Alte Fassung eines eingereichten Antrags darf nicht durchrutschen
      motion('antrag_custom_alt', { title: 'GEHEIM-alte-fassung' }),
    ],
  };
  live = {
    sessionId: 's1',
    title: 'Sitzung',
    activeAntragId: 'h1',
    strategyNotes: 'GEHEIM-live-notizen',
    driveFolderUrl: 'GEHEIM-live-drive',
    uploadedDocuments: [{ url: 'GEHEIM-dokument' }],
    activityLog: [{ details: 'GEHEIM-log' }],
    deletedAntragIds: [],
    voteRecommendation: { type: 'JA', note: 'GEHEIM-empfehlung', isPublished: false },
    motionPatches: {
      n2: { status: 'rejected', title: 'GEHEIM-patch' },
      n1: { status: 'approved', claimedBy: null, intern: 'GEHEIM-patchfeld' },
    },
    customAntraege: [
      motion('antrag_custom_1', {
        status: 'pending_approval',
        title: 'WARTET-mia',
        authorId: 'u-mia',
      }),
      motion('antrag_custom_2', {
        status: 'approved',
        title: 'freigegeben',
        adminNotes: 'GEHEIM-custom',
        authorId: 'u-gustav',
      }),
    ],
    memes: [{ id: 'm1', author: 'x', imageUrl: 'https://x/y.png', reactions: {} }],
    directMessages: [
      { id: 'd1', content: 'GEHEIM-entwurf', status: 'draft' },
      { id: 'd2', content: 'an alle', status: 'published' },
    ],
    activeDirectMessage: { id: 'd1', content: 'GEHEIM-aktiver-entwurf', status: 'draft' },
    updatedAt: '2099-01-01T00:00:00.000Z',
  };
});

describe('Was Mitglieder und Gäste sehen', () => {
  it('gibt keine internen Inhalte heraus, auch keine neuen, unbekannten Felder', () => {
    const p = lib.project(full, live);
    assert.doesNotMatch(JSON.stringify(p), /GEHEIM/);
    assert.deepEqual(
      p.content.antraege.map((m: any) => m.id),
      ['h1', 'n1'],
    );
    assert.deepEqual(
      p.live.customAntraege.map((m: any) => m.title),
      ['freigegeben'],
    );
    assert.deepEqual(
      p.live.directMessages.map((m: any) => m.id),
      ['d2'],
    );
  });

  it('zeigt nicht freigegebene Anträge nur dem Konto, das sie eingereicht hat', () => {
    const p = lib.project(full, live);
    assert.doesNotMatch(JSON.stringify({ ...p, personal: null }), /WARTET/);
    assert.deepEqual(Object.keys(p.personal), ['u-mia']);
    assert.equal(p.personal['u-mia'].motions[0].title, 'WARTET-mia');
  });

  it('zeigt eine Empfehlung erst, wenn sie veröffentlicht ist', () => {
    assert.equal(lib.project(full, live).live.voteRecommendation.type, 'KEINE');
    live.voteRecommendation = { type: 'JA', note: 'jetzt öffentlich', isPublished: true };
    assert.equal(lib.project(full, live).live.voteRecommendation.note, 'jetzt öffentlich');
  });

  it('hält Memes getrennt, damit Gäste sie nicht bekommen', () => {
    const p = lib.project(full, live);
    assert.equal(p.memes.memes.length, 1);
    assert.equal(p.live.memes, undefined);
    assert.equal(p.content.memes, undefined);
  });

  it('vermischt während eines Sitzungswechsels keine Anträge', () => {
    live.sessionId = 's2';
    assert.deepEqual(lib.project(full, live).content.antraege, []);
  });

  it('zeigt gelöschte Anträge nirgends', () => {
    live.deletedAntragIds = ['n1', 'antrag_custom_1', 'antrag_custom_2'];
    assert.doesNotMatch(JSON.stringify(lib.project(full, live)), /Titel n1|WARTET|freigegeben/);
  });
});

describe('Was Mitglieder und Gäste ändern dürfen', () => {
  it('lässt beide claimen, aber keine fremden Claims überschreiben oder lösen', () => {
    assert.equal(act(gustav, { type: 'claim', antragId: 'n1' }).result, 'ok');
    assert.equal(live.motionPatches.n1.claimedBy, 'Gustav');
    assert.equal(act(mia, { type: 'claim', antragId: 'n1' }).result, 'taken');
    assert.equal(act(mia, { type: 'unclaim', antragId: 'n1' }).result, 'not_yours');
    assert.equal(act(gustav, { type: 'unclaim', antragId: 'n1' }).result, 'ok');
    assert.equal(live.motionPatches.n1.claimedBy, null);
  });

  it('lässt Hauptanträge nicht claimen, auch nicht beim Einreichen', () => {
    for (const user of [mia, gustav])
      assert.equal(act(user, { type: 'claim', antragId: 'h1' }).result, 'forbidden');
    act(mia, {
      type: 'submit',
      antrag: { type: 'HAUPTANTRAG', title: 'Neu', parentAntragId: 'h1' },
    });
    const saved = live.customAntraege[0];
    assert.deepEqual(
      [saved.claimedBy, saved.claimedAt, saved.parentAntragId],
      [null, null, undefined],
    );
    assert.equal(live.motionPatches[saved.id].claimedBy, null);
  });

  it('ändert beim Claimen nichts anderes und nimmt den Namen nie aus der Anfrage', () => {
    live.motionPatches.n1 = { status: 'approved', orderIndex: 1005, title: 'bearbeitet' };
    act(mia, {
      type: 'claim',
      antragId: 'n1',
      claimedBy: 'Chefin',
      status: 'rejected',
      plenumResult: 'ANGENOMMEN',
    });
    const patch = live.motionPatches.n1;
    assert.equal(patch.claimedBy, 'Mia');
    assert.deepEqual(
      [patch.status, patch.orderIndex, patch.title, patch.plenumResult],
      ['approved', 1005, 'bearbeitet', null],
    );
  });

  it('verweigert Claims auf verborgene, erledigte und unbekannte Anträge', () => {
    for (const id of ['n2', 'antrag_custom_1', 'antrag_custom_alt', '__proto__', 'x']) {
      assert.equal(act(gustav, { type: 'claim', antragId: id }).result, 'not_found');
    }
    live.motionPatches.n1 = { status: 'approved', plenumResult: 'ABGELEHNT' };
    assert.equal(act(mia, { type: 'claim', antragId: 'n1' }).result, 'closed');
  });

  it('lässt beide Nebenanträge und Wortmeldungen einreichen, aber immer nur mit Freigabe', () => {
    for (const user of [mia, gustav]) {
      for (const type of ['AAA', 'WM']) {
        const res = act(user, {
          type: 'submit',
          antrag: {
            type,
            title: ' Neu ',
            content: 'c',
            parentAntragId: 'h1',
            status: 'approved',
            author: 'Chefin',
            authorId: 'u-chefin',
            adminNotes: 'x',
            id: 'h1',
          },
        });
        assert.equal(res.result, 'ok');
        const saved = live.customAntraege[0];
        assert.equal(saved.id, res.id);
        assert.match(saved.id, /^antrag_custom_id/);
        assert.deepEqual(
          [
            saved.title,
            saved.status,
            saved.author,
            saved.authorId,
            saved.claimedBy,
            saved.parentAntragId,
            saved.adminNotes,
          ],
          ['Neu', 'pending_approval', user.name, user.id, user.name, 'h1', undefined],
        );
        assert.equal(live.motionPatches[saved.id].status, 'pending_approval');
        assert.equal(
          lib.project(full, live).live.customAntraege.some((m: any) => m.id === saved.id),
          false,
        );
      }
    }
  });

  it('erlaubt Hauptanträge nur Mitgliedern und prüft Titel, Typ und Anzahl', () => {
    const submit = (user: any, antrag: any) => act(user, { type: 'submit', antrag }).result;
    assert.equal(submit(gustav, { type: 'HAUPTANTRAG', title: 'x' }), 'forbidden');
    assert.equal(submit(mia, { type: 'HAUPTANTRAG', title: 'x' }), 'ok');
    assert.equal(submit(mia, { type: 'AAA', title: '  ' }), 'invalid');
    assert.equal(submit(mia, { type: 'ADMIN', title: 'x' }), 'forbidden');
    for (let i = 0; i < 40; i++) submit(gustav, { type: 'WM', title: 'x' });
    assert.equal(
      live.customAntraege.filter(
        (m: any) => m.authorId === 'u-gustav' && m.status === 'pending_approval',
      ).length,
      30,
    );
    assert.equal(submit(gustav, { type: 'WM', title: 'x' }), 'too_many');
  });

  it('erlaubt Memes und Reaktionen nur Mitgliedern und nur sichere Bilder', () => {
    const meme = (user: any, imageUrl: string) =>
      act(user, { type: 'meme', imageUrl, caption: 'c' }).result;
    assert.equal(meme(gustav, 'https://x/y.png'), 'forbidden');
    assert.equal(act(gustav, { type: 'reaction', memeId: 'm1', emoji: '👍' }).result, 'forbidden');
    assert.equal(meme(mia, 'https://x/y.png'), 'ok');
    assert.equal(meme(mia, 'data:image/png;base64,AAAA'), 'ok');
    for (const bad of [
      'javascript:alert(1)',
      'http://x/y.png',
      'data:text/html;base64,AAAA',
      'data:image/svg+xml;base64,AAAA',
    ]) {
      assert.equal(meme(mia, bad), 'invalid');
    }
    assert.equal(meme(mia, `data:image/png;base64,${'A'.repeat(500001)}`), 'too_large');
    assert.equal(act(mia, { type: 'reaction', memeId: 'm1', emoji: '👍' }).result, 'ok');
    assert.deepEqual(live.memes.find((m: any) => m.id === 'm1').reactions, { '👍': ['Mia'] });
    assert.equal(
      act(mia, { type: 'reaction', memeId: 'm1', emoji: '__proto__' }).result,
      'invalid',
    );
  });

  it('lehnt alles andere ab und lässt den Stand dabei unverändert', () => {
    const before = JSON.stringify(live);
    for (const type of [
      'activate',
      'decide',
      'approve',
      'delete',
      'vote',
      'archive',
      '',
      undefined,
    ]) {
      assert.equal(act(mia, { type, antragId: 'n1' }).result, 'invalid');
    }
    for (const role of ['presse', '', 'admin', 'strategie']) {
      assert.equal(
        act({ id: 'x', name: 'X', role }, { type: 'claim', antragId: 'n1' }).result,
        'forbidden',
      );
    }
    assert.equal(JSON.stringify(live), before);
  });

  it('setzt immer einen neueren Zeitstempel, auch wenn eine Geräteuhr vorgeht', () => {
    const before = live.updatedAt;
    act(mia, { type: 'claim', antragId: 'n1' });
    assert.ok(new Date(live.updatedAt) > new Date(before));
  });
});

describe('Nachrichten an alle von Mitgliedern und Gästen', () => {
  const allowed = { broadcast: true, deleteBroadcast: true };
  const send = (user: any, rights: any, action: any) =>
    lib.applyAction(full, live, user, action, () => `id${++counter}`, rights);

  it('braucht das Recht dazu', () => {
    const before = JSON.stringify(live);
    assert.equal(send(mia, undefined, { type: 'broadcast', content: 'Hallo' }).result, 'forbidden');
    assert.equal(
      send(mia, { broadcast: false }, { type: 'broadcast', content: 'Hallo' }).result,
      'forbidden',
    );
    assert.equal(JSON.stringify(live), before);
  });

  it('sendet mit Recht sofort an alle, mit Namen aus der Anmeldung', () => {
    const out = send(gustav, allowed, {
      type: 'broadcast',
      title: ' Pause ',
      content: ' Gleich geht es weiter ',
      priority: 'urgent',
      author: 'Jemand anderes',
    });
    assert.equal(out.result, 'ok');
    const message = live.directMessages[0];
    assert.equal(message.author, 'Gustav');
    assert.equal(message.title, 'Pause');
    assert.equal(message.content, 'Gleich geht es weiter');
    assert.equal(message.priority, 'urgent');
    assert.equal(live.activeDirectMessage.id, message.id);
    // Mitglieder und Gäste sehen die Nachricht in ihren gefilterten Daten
    assert.equal(lib.project(full, live).live.activeDirectMessage.id, message.id);
  });

  it('lehnt leere Nachrichten ab und löscht nur mit Recht', () => {
    assert.equal(send(mia, allowed, { type: 'broadcast', content: '   ' }).result, 'invalid');
    send(mia, allowed, { type: 'broadcast', content: 'Hallo' });
    const count = live.directMessages.length;
    const id = live.directMessages[0].id;
    assert.equal(
      send(gustav, { broadcast: true }, { type: 'deleteBroadcast', messageId: id }).result,
      'forbidden',
    );
    assert.equal(send(gustav, allowed, { type: 'deleteBroadcast', messageId: id }).result, 'ok');
    assert.equal(live.directMessages.length, count - 1);
    assert.equal(live.activeDirectMessage, null);
  });
});
