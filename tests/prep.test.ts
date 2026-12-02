import './setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  emptyDraft,
  excerptFor,
  fromImportedAntraege,
  motionBlocks,
  parsePoints,
  PrepItem,
  rangeLabel,
  toSessionAntraege,
} from '../src/sip/utils/prep';
import type { SipAntrag } from '../src/sip/types';

function item(id: string, extra: Partial<PrepItem>): PrepItem {
  return { ...emptyDraft('HAUPTANTRAG'), id, ...extra } as PrepItem;
}

const main = item('main00000000001', {
  title: 'Gratis Öffi-Ticket für Lehrlinge',
  author: 'Elif D.',
  text: 'Erster Abschnitt.\n\nZweiter Abschnitt.\nDritter Abschnitt.',
  forderungspunkte: ['Ticket für alle', 'Antrag über den Betrieb'],
});

describe('Anträge vorbereiten: Abschnitte', () => {
  it('teilt Antragstext und Forderungen in fortlaufende Abschnitte', () => {
    const blocks = motionBlocks(main);
    assert.equal(blocks.length, 5);
    assert.deepEqual(
      blocks.map((b) => [b.n, b.section, b.local]),
      [
        [1, 'text', 1],
        [2, 'text', 2],
        [3, 'text', 3],
        [4, 'forderung', 1],
        [5, 'forderung', 2],
      ],
    );
  });

  it('benennt markierte Bereiche lesbar', () => {
    const blocks = motionBlocks(main);
    assert.equal(rangeLabel(blocks, 2, 2), 'Abschnitt 2');
    assert.equal(rangeLabel(blocks, 1, 3), 'Abschnitt 1–3');
    assert.equal(rangeLabel(blocks, 4, 5), 'FP 1–2');
    assert.equal(rangeLabel(blocks, 3, 4), 'Abschnitt 3 bis FP 1');
    assert.equal(excerptFor(blocks, 2, 3), 'Zweiter Abschnitt.\nDritter Abschnitt.');
  });

  it('übernimmt Forderungen ohne mitkopierte Nummern', () => {
    assert.deepEqual(parsePoints('1. Eins\n\n2) Zwei\n- Drei\nVier'), [
      'Eins',
      'Zwei',
      'Drei',
      'Vier',
    ]);
  });
});

describe('Anträge vorbereiten: Import und Übernahme in die Sitzung', () => {
  const imported = [
    {
      id: 'antrag_1',
      type: 'HAUPTANTRAG',
      orderIndex: 0,
      title: 'Antrag 1: Mehr Radständer',
      author: 'Jonas F.',
      content: 'Text',
      text: 'Text',
      forderungspunkte: ['Überdachung'],
      isPreFab: false,
      status: 'approved',
      createdAt: '',
    },
    {
      id: 'antrag_1_sub_1',
      parentAntragId: 'antrag_1',
      type: 'AAA',
      title: 'ÄA zu FP 1',
      author: 'Delegierte:r',
      content: 'Ersetze …',
      lineOrParagraph: 'FP 1',
      claimedBy: 'Anna K.',
      isPreFab: false,
      status: 'approved',
      createdAt: '',
    },
    {
      id: 'antrag_sub_9',
      type: 'WM',
      title: 'Ohne Hauptantrag',
      author: 'x',
      content: 'y',
      isPreFab: false,
      status: 'approved',
      createdAt: '',
    },
  ] as SipAntrag[];

  it('nimmt den bisherigen Import mit Verweisen auf den Hauptantrag', () => {
    const items = fromImportedAntraege(imported);
    assert.equal(items.length, 2, 'Nebenanträge ohne Hauptantrag fallen weg');
    assert.equal(items[0].key, 'antrag_1');
    assert.equal(items[1].parentKey, 'antrag_1');
    assert.equal(items[1].author, '', 'Platzhalter-Namen werden nicht übernommen');
    assert.equal(items[1].claimedBy, 'Anna K.');
  });

  it('wird in der Sitzung zu Haupt- und Nebenanträgen wie beim Import', () => {
    const sub = item('sub000000000001', {
      kind: 'AAA',
      parent: main.id,
      lineFrom: 4,
      lineTo: 4,
      text: 'Ersetze „alle“ durch „alle Lehrlinge“',
    });
    const wm = item('sub000000000002', {
      kind: 'WM',
      parent: main.id,
      text: 'Pro',
      claimedBy: 'Mia',
    });
    const later = item('main00000000002', { title: 'Zweiter', orderIndex: 1 });
    const result = toSessionAntraege([wm, later, sub, main], 0);
    assert.deepEqual(
      result.map((a) => [a.type, a.parentAntragId ?? '', a.orderIndex]),
      [
        ['HAUPTANTRAG', '', 0],
        ['AAA', 'antrag_prep_main00000000001', 0.001],
        ['WM', 'antrag_prep_main00000000001', 0.002],
        ['HAUPTANTRAG', '', 1],
      ],
    );
    assert.equal(result[1].lineOrParagraph, 'FP 1');
    assert.equal(result[1].title, 'ÄA zu FP 1');
    assert.equal(result[1].claimedBy, null);
    assert.equal(result[2].claimedBy, 'Mia');
    assert.ok(result.every((a) => a.status === 'approved'));
    assert.deepEqual(result[0].forderungspunkte, main.forderungspunkte);
  });
});

describe('Anträge vorbereiten auf dem Server', () => {
  const module = { exports: {} as any };
  new Function('module', readFileSync('server/pb_hooks/sip_prep_lib.js', 'utf8'))(module);
  const lib = module.exports;
  const chats = { exports: {} as any };
  new Function('module', readFileSync('server/pb_hooks/sip_chats_lib.js', 'utf8'))(chats);

  it('ist anfangs nur für Admins freigegeben', () => {
    const r = chats.exports.rightsFor;
    assert.equal(r(null, { id: 'a', role: 'admin' }).prepare, true);
    assert.equal(r(null, { id: 'a', role: 'strategie' }).prepare, false);
    assert.equal(r(null, { id: 'a', role: 'mitglied' }).prepare, false);
    assert.equal(
      r({ roles: { strategie: { prepare: true } } }, { id: 'a', role: 'strategie' }).prepare,
      true,
    );
    assert.equal(r({ users: { b: { prepare: true } } }, { id: 'b', role: 'gast' }).prepare, true);
  });

  it('prüft Hauptanträge', () => {
    assert.match(lib.cleanItem({ kind: 'HAUPTANTRAG', title: ' ' }).error, /Überschrift/);
    assert.match(lib.cleanItem({ kind: 'XYZ', title: 'a' }).error, /Art/);
    const { item: ok } = lib.cleanItem({
      kind: 'HAUPTANTRAG',
      title: ' Titel ',
      forderungspunkte: ['a', '', 7],
      parent: 'abc',
      lineFrom: 3,
    });
    assert.equal(ok.title, 'Titel');
    assert.deepEqual(ok.forderungspunkte, ['a', '7']);
    assert.equal(ok.parent, '', 'Hauptanträge haben keinen Hauptantrag');
    assert.equal(ok.lineFrom, 0);
  });

  it('prüft Nebenanträge und Wortmeldungen', () => {
    assert.match(lib.cleanItem({ kind: 'WM', text: 'x', parent: 'kurz' }).error, /Hauptantrag/);
    assert.match(lib.cleanItem({ kind: 'WM', parent: 'abcdefghij12345' }).error, /Text/);
    const { item: ok } = lib.cleanItem({
      kind: 'AAA',
      text: 'Ersetze',
      parent: 'abcdefghij12345',
      lineFrom: 5,
      lineTo: 2,
      forderungspunkte: ['nicht hier'],
      voteType: 'VIELLEICHT',
    });
    assert.equal(ok.lineTo, 5, 'Das Ende liegt nie vor dem Anfang');
    assert.deepEqual(ok.forderungspunkte, []);
    assert.equal(ok.voteType, '');
  });
});
