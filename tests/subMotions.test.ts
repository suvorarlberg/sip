import './setup';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filterSubMotions,
  isUnassignedSubMotion,
  needsDecision,
  nextOpenMotion,
  ownClaimsFirst,
} from '../src/sip/utils/subMotions';

const motion = (id: string, extra = {}): any => ({
  id,
  type: 'AAA',
  title: id,
  content: '',
  author: 'x',
  isPreFab: true,
  status: 'approved',
  createdAt: '',
  ...extra,
});
const list = [
  motion('a', { claimedBy: 'Mia', lineOrParagraph: 'Zeile 12' }),
  motion('b', { plenumResult: 'ANGENOMMEN' }),
  motion('c', { type: 'WM', claimedBy: 'Max' }),
  motion('d', { notCalled: true }),
  motion('e', { type: 'EA', content: 'Überdachung' }),
  motion('f', { status: 'pending_approval' }),
];
const ids = (motions: any[]) => motions.map((m) => m.id).join('');
const show = (options = {}) =>
  ids(
    filterSubMotions(list, { filter: 'all', type: 'ALL', query: '', userName: 'Mia', ...options }),
  );

describe('Nebenanträge filtern', () => {
  it('zählt nur freigegebene Anträge ohne Ergebnis als offen, aber keine Wortmeldungen', () => {
    assert.equal(ids(list.filter(needsDecision)), 'ae');
    assert.equal(show({ filter: 'open' }), 'ae');
  });

  it('verbindet Filter, Typ und Suche', () => {
    assert.equal(show(), 'abcdef');
    assert.equal(show({ filter: 'mine' }), 'a');
    assert.equal(show({ filter: 'free' }), 'bdef');
    assert.equal(show({ type: 'WM' }), 'c');
    assert.equal(show({ query: ' zeile 12 ' }), 'a');
    assert.equal(show({ query: 'überdach' }), 'e');
    assert.equal(show({ query: 'max' }), 'c');
    assert.equal(show({ query: 'ÄA', filter: 'open' }), 'a');
  });

  it('zeigt eigene Claims zuerst und ändert die Reihenfolge sonst nicht', () => {
    assert.equal(ids(ownClaimsFirst(list, 'Max')), 'cabdef');
    assert.equal(ids(ownClaimsFirst(list, 'Niemand')), 'abcdef');
  });

  it('erkennt Einreichungen ohne Hauptantrag', () => {
    const own = (extra = {}) =>
      motion('antrag_custom_1', { isPreFab: false, type: 'WM', ...extra });
    assert.equal(isUnassignedSubMotion(own({ status: 'pending_approval' })), true);
    assert.equal(isUnassignedSubMotion(own()), true);
    for (const extra of [
      { parentAntragId: 'a1' },
      { type: 'HAUPTANTRAG' },
      { status: 'rejected' },
      { plenumResult: 'ANGENOMMEN' },
    ])
      assert.equal(isUnassignedSubMotion(own(extra)), false, JSON.stringify(extra));
    assert.equal(isUnassignedSubMotion(list[0]), false);
  });

  it('springt zum nächsten offenen Antrag und am Ende wieder nach vorn', () => {
    assert.equal(nextOpenMotion(list, null)?.id, 'a');
    assert.equal(nextOpenMotion(list, 'a')?.id, 'e');
    assert.equal(nextOpenMotion(list, 'e')?.id, 'a');
    assert.equal(nextOpenMotion([list[1]], null), null);
  });
});
