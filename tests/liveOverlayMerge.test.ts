import './setup';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { threeWayMergeOverlay } from '../src/sip/utils/liveOverlayMerge';

const patch = (extra = {}) => ({
  status: 'approved',
  claimedBy: null,
  claimedAt: null,
  isActive: false,
  plenumResult: null,
  plenumResultAt: null,
  ...extra,
});
const overlay = (extra = {}): any => ({
  sessionId: 's1',
  title: 'Test',
  activeAntragId: 'a1',
  motionPatches: {},
  customAntraege: [],
  deletedAntragIds: [],
  memes: [],
  directMessages: [],
  activityLog: [],
  voteRecommendation: { type: 'KEINE', note: '', updatedAt: '2026-01-01T00:00:00.000Z' },
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...extra,
});

describe('Änderungen von zwei Geräten zusammenführen', () => {
  it('behält Claim und Entscheidung, die gleichzeitig passieren', () => {
    const local = overlay({
      motionPatches: { n1: patch({ claimedBy: 'Mia', claimedAt: '2026-01-01T10:00:00Z' }) },
    });
    const remote = overlay({ motionPatches: { a1: patch({ plenumResult: 'ANGENOMMEN' }) } });
    const { overlay: merged } = threeWayMergeOverlay(overlay(), local, remote);
    assert.equal(merged.motionPatches.n1.claimedBy, 'Mia');
    assert.equal(merged.motionPatches.a1.plenumResult, 'ANGENOMMEN');
  });

  it('gibt einen doppelt geclaimten Antrag der Person, die zuerst geclaimt hat', () => {
    const local = overlay({
      motionPatches: { n1: patch({ claimedBy: 'Zweite', claimedAt: '2026-01-01T10:00:02Z' }) },
    });
    const remote = overlay({
      motionPatches: { n1: patch({ claimedBy: 'Erste', claimedAt: '2026-01-01T10:00:01Z' }) },
    });
    const result = threeWayMergeOverlay(overlay(), local, remote);
    assert.equal(result.overlay.motionPatches.n1.claimedBy, 'Erste');
    assert.deepEqual(result.lostClaims, [{ antragId: 'n1', lostBy: 'Zweite', wonBy: 'Erste' }]);
  });

  it('schließt einen inzwischen neu aufgerufenen Antrag nicht wieder', () => {
    const { overlay: merged } = threeWayMergeOverlay(
      overlay(),
      overlay({ activeAntragId: null }),
      overlay({ activeAntragId: 'a2' }),
    );
    assert.equal(merged.activeAntragId, 'a2');
  });

  it('schließt einen Antrag, wenn kein anderer aufgerufen wurde', () => {
    const { overlay: merged } = threeWayMergeOverlay(
      overlay(),
      overlay({ activeAntragId: null }),
      overlay(),
    );
    assert.equal(merged.activeAntragId, null);
  });

  it('nimmt eine zurückgenommene Entscheidung nicht versehentlich wieder auf', () => {
    const base = overlay({
      motionPatches: { a1: patch({ plenumResult: 'ANGENOMMEN', isActive: true }) },
    });
    const local = overlay({ motionPatches: { a1: patch({ isActive: true }) } });
    const { overlay: merged } = threeWayMergeOverlay(base, local, base);
    assert.equal(merged.motionPatches.a1.plenumResult, null);
  });

  it('behält neue Anträge beider Geräte und lässt gelöschte gelöscht', () => {
    const own = (id: string) => ({ id, title: id });
    const base = overlay({ customAntraege: [own('alt')] });
    const local = overlay({ customAntraege: [own('alt'), own('neu-lokal')] });
    const remote = overlay({ customAntraege: [own('neu-server')], deletedAntragIds: ['alt'] });
    const ids = threeWayMergeOverlay(base, local, remote)
      .overlay.customAntraege!.map((a) => a.id)
      .sort();
    assert.deepEqual(ids, ['neu-lokal', 'neu-server']);
  });
});
