import { ANTRAG_TYPE_CONFIG, AntragType, SipAntrag } from '../types';

export type SubMotionFilter = 'all' | 'open' | 'mine' | 'free';

/** Muss noch abgestimmt oder als „Nicht aufgerufen“ markiert werden, bevor der Hauptantrag dran ist */
export function needsDecision(motion: SipAntrag): boolean {
  return (
    motion.type !== 'WM' &&
    motion.status === 'approved' &&
    !motion.plenumResult &&
    !motion.notCalled
  );
}

export function matchesFilter(
  motion: SipAntrag,
  filter: SubMotionFilter,
  userName: string,
): boolean {
  switch (filter) {
    case 'open':
      return needsDecision(motion);
    case 'mine':
      return motion.claimedBy === userName;
    case 'free':
      return !motion.claimedBy?.trim();
    default:
      return true;
  }
}

/** Sucht in Titel, Text, Zeile, Typ, Antragsteller:in und der Person mit dem Claim */
export function matchesSearch(motion: SipAntrag, query: string): boolean {
  const q = query.trim().toLocaleLowerCase('de');
  if (!q) return true;
  const type = ANTRAG_TYPE_CONFIG[motion.type];
  return [
    motion.title,
    motion.content,
    motion.lineOrParagraph,
    motion.author,
    motion.claimedBy,
    type?.shortLabel,
    type?.label,
  ].some((value) => value?.toLocaleLowerCase('de').includes(q));
}

export function filterSubMotions(
  motions: SipAntrag[],
  options: {
    filter: SubMotionFilter;
    type: AntragType | 'ALL';
    query: string;
    userName: string;
  },
): SipAntrag[] {
  return motions.filter(
    (motion) =>
      (options.type === 'ALL' || motion.type === options.type) &&
      matchesFilter(motion, options.filter, options.userName) &&
      matchesSearch(motion, options.query),
  );
}

/** Eigene Claims zuerst, sonst bleibt die Reihenfolge gleich */
export function ownClaimsFirst(motions: SipAntrag[], userName: string): SipAntrag[] {
  return [
    ...motions.filter((motion) => motion.claimedBy === userName),
    ...motions.filter((motion) => motion.claimedBy !== userName),
  ];
}

/** Der nächste offene Antrag nach `currentId`. Nach dem letzten geht es von vorn los. */
export function nextOpenMotion(motions: SipAntrag[], currentId: string | null): SipAntrag | null {
  const start = motions.findIndex((motion) => motion.id === currentId) + 1;
  return [...motions.slice(start), ...motions.slice(0, start)].find(needsDecision) ?? null;
}

/**
 * Nebenantrag oder Wortmeldung, die eingereicht wurde, während kein Hauptantrag aufgerufen war.
 * Beim Freigeben wird sie dem gerade aufgerufenen Hauptantrag zugeordnet.
 */
export function isUnassignedSubMotion(motion: SipAntrag): boolean {
  return (
    motion.type !== 'HAUPTANTRAG' &&
    !motion.isPreFab &&
    motion.id.startsWith('antrag_custom_') &&
    !motion.parentAntragId &&
    !motion.plenumResult &&
    (motion.status === 'pending_approval' || motion.status === 'approved')
  );
}
