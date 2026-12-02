import type { AntragType, SipAntrag } from '../types';

/** Reihenfolge der Nebenanträge nach Typ, wie im Parlament üblich */
export const SUB_MOTION_TYPE_ORDER: AntragType[] = [
  'AAA',
  'EA',
  'SA',
  'ENDE_DEBATTE',
  'ENDE_REDNER',
  'DIREKTE_FRAGE',
  'WM',
  'SONSTIGES',
];

const isCustom = (antrag: SipAntrag) => !antrag.isPreFab && antrag.id.startsWith('antrag_custom_');

/**
 * Sortiert die Nebenanträge eines Hauptantrags:
 * 1. von Hand sortierte (orderIndex ab 1000), 2. eigene oder neu eingereichte,
 * 3. nach Typ (ÄA vor EA vor SA …), 4. neu eingereichte nach Zeit, sonst nach Importreihenfolge.
 */
export function sortSubMotions(
  motions: SipAntrag[],
  viewer: { isLeader: boolean; userName: string },
): SipAntrag[] {
  return [...motions].sort((a, b) => {
    const aIsManual = typeof a.orderIndex === 'number' && a.orderIndex >= 1000;
    const bIsManual = typeof b.orderIndex === 'number' && b.orderIndex >= 1000;
    if (aIsManual && bIsManual && a.orderIndex !== b.orderIndex) {
      return (a.orderIndex as number) - (b.orderIndex as number);
    }
    if (aIsManual !== bIsManual) return aIsManual ? -1 : 1;

    const aIsCustom = isCustom(a);
    const bIsCustom = isCustom(b);
    if (viewer.isLeader && aIsCustom !== bIsCustom) return aIsCustom ? -1 : 1;
    if (!viewer.isLeader) {
      const aIsMine = aIsCustom && a.author === viewer.userName;
      const bIsMine = bIsCustom && b.author === viewer.userName;
      if (aIsMine !== bIsMine) return aIsMine ? -1 : 1;
      if (aIsCustom !== bIsCustom) return aIsCustom ? -1 : 1;
    }

    const rank = (type: AntragType) => {
      const index = SUB_MOTION_TYPE_ORDER.indexOf(type);
      return index === -1 ? 999 : index;
    };
    if (rank(a.type) !== rank(b.type)) return rank(a.type) - rank(b.type);

    if (aIsCustom && bIsCustom) {
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    }
    return (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
  });
}

/** Angenommene und abgelehnte Hauptanträge für die Sitzungsleiste */
export function countMainMotionResults(motions: SipAntrag[]): {
  accepted: number;
  rejected: number;
} {
  let accepted = 0;
  let rejected = 0;
  for (const antrag of motions) {
    if (antrag.type !== 'HAUPTANTRAG') continue;
    if (antrag.plenumResult === 'ANGENOMMEN') accepted++;
    if (antrag.plenumResult === 'ABGELEHNT') rejected++;
  }
  return { accepted, rejected };
}
