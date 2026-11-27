import { useMemo } from 'react';
import { SipAntrag } from '../types';

export function useAntraegeFilter(
  antraege: SipAntrag[],
  searchQuery: string = '',
  selectedHauptAntragId: string = 'ALL',
) {
  return useMemo(() => {
    const approvedAntraege = antraege.filter((a) => a.status === 'approved');
    const hauptAntraege = approvedAntraege
      .filter((a) => a.type === 'HAUPTANTRAG' && !a.plenumResult)
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

    const pastHauptAntraege = approvedAntraege
      .filter((a) => a.type === 'HAUPTANTRAG' && Boolean(a.plenumResult))
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

    const subAntraegeByParent = new Map<string, SipAntrag[]>();
    const unmatchedSubAntraege: SipAntrag[] = [];

    for (const a of approvedAntraege) {
      if (a.type === 'HAUPTANTRAG') continue;
      if (a.parentAntragId) {
        const list = subAntraegeByParent.get(a.parentAntragId) || [];
        list.push(a);
        subAntraegeByParent.set(a.parentAntragId, list);
      } else {
        unmatchedSubAntraege.push(a);
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const filteredHauptAntraege = hauptAntraege.filter((h) => {
      if (selectedHauptAntragId !== 'ALL' && h.id !== selectedHauptAntragId) return false;
      if (!q) return true;
      const subs = subAntraegeByParent.get(h.id) || [];
      const matchesHaupt =
        h.title.toLowerCase().includes(q) ||
        h.author.toLowerCase().includes(q) ||
        h.content.toLowerCase().includes(q);
      const matchesSub = subs.some(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.content.toLowerCase().includes(q) ||
          (s.claimedBy || '').toLowerCase().includes(q),
      );
      return matchesHaupt || matchesSub;
    });

    return {
      hauptAntraege,
      pastHauptAntraege,
      filteredHauptAntraege,
      subAntraegeByParent,
      unmatchedSubAntraege,
    };
  }, [antraege, searchQuery, selectedHauptAntragId]);
}
