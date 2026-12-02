import type { SipLiveStateOverlay, SipMotionLivePatch } from '../sipRealtime';
import type { SipActivityLogEntry, SipMeme } from '../types';

/**
 * Drei-Wege-Merge des Live-Zustands (siplivestate000).
 *
 * base   = der Stand, den dieses Gerät zuletzt vom Server übernommen bzw. dorthin geschrieben hat
 * local  = der aktuelle Stand dieses Geräts (inkl. eigener, noch nicht gespeicherter Änderungen)
 * remote = der aktuelle Stand auf dem Server (evtl. mit Änderungen anderer Geräte)
 *
 * Regel: Was dieses Gerät seit `base` geändert hat, gewinnt. Alles andere kommt vom Server.
 * So überschreibt z. B. ein Claim eines Mitglieds nicht mehr die gleichzeitig gesetzte
 * Entscheidung oder den neuen Aufruf der Strategieführung.
 */

export interface LostClaim {
  antragId: string;
  lostBy: string;
  wonBy: string;
}

export interface OverlayMergeResult {
  overlay: SipLiveStateOverlay;
  lostClaims: LostClaim[];
}

const DEFAULT_PATCH: SipMotionLivePatch = {
  status: 'approved',
  claimedBy: null,
  claimedAt: null,
  isActive: false,
  plenumResult: null,
  plenumResultAt: null,
};

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Wert dieses Geräts, wenn es ihn seit base geändert hat, sonst den des Servers. */
function pick<T>(base: T, local: T, remote: T): T {
  return same(local, base) ? remote : local;
}

function normalizePatch(p: SipMotionLivePatch | undefined): SipMotionLivePatch {
  return { ...DEFAULT_PATCH, ...(p || {}) };
}

function isDefaultPatch(p: SipMotionLivePatch): boolean {
  return (
    !p.isEditedByAdmin &&
    (p.status || 'approved') === 'approved' &&
    !p.claimedBy &&
    !p.isActive &&
    !p.plenumResult &&
    !p.notCalled &&
    p.orderIndex === undefined
  );
}

function mergePatch(
  antragId: string,
  b: SipMotionLivePatch,
  l: SipMotionLivePatch,
  r: SipMotionLivePatch,
  lostClaims: LostClaim[],
): SipMotionLivePatch {
  const keys = new Set<string>([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)]);
  keys.delete('claimedBy');
  keys.delete('claimedAt');

  const merged: Record<string, unknown> = {};
  for (const key of keys) {
    const field = key as keyof SipMotionLivePatch;
    const value = pick(b[field], l[field], r[field]);
    if (value !== undefined) merged[key] = value;
  }

  // Claims als Paar (Name + Zeitpunkt) zusammenführen
  const baseClaim = [b.claimedBy || null, b.claimedAt || null];
  const localClaim = [l.claimedBy || null, l.claimedAt || null];
  const remoteClaim = [r.claimedBy || null, r.claimedAt || null];
  const localChanged = !same(localClaim, baseClaim);
  const remoteChanged = !same(remoteClaim, baseClaim);

  let winner = remoteClaim;
  if (localChanged && !remoteChanged) {
    winner = localClaim;
  } else if (localChanged && remoteChanged) {
    if (l.claimedBy && r.claimedBy) {
      if (l.claimedBy === r.claimedBy) {
        winner = remoteClaim;
      } else {
        // Wer zuerst geclaimed hat, bekommt den Antrag.
        const lt = Date.parse(l.claimedAt || '') || Number.MAX_SAFE_INTEGER;
        const rt = Date.parse(r.claimedAt || '') || Number.MAX_SAFE_INTEGER;
        winner = lt < rt ? localClaim : remoteClaim;
        const loser = winner === localClaim ? r.claimedBy : l.claimedBy;
        lostClaims.push({
          antragId,
          lostBy: loser,
          wonBy: (winner[0] as string) || '',
        });
      }
    } else {
      // Ein frischer Claim schlägt eine gleichzeitige Freigabe.
      winner = l.claimedBy ? localClaim : remoteClaim;
    }
  }

  merged.claimedBy = winner[0];
  merged.claimedAt = winner[1];
  return merged as unknown as SipMotionLivePatch;
}

function mergeById<T extends { id: string }>(
  base: T[] | undefined,
  local: T[] | undefined,
  remote: T[] | undefined,
  mergeBoth?: (b: T | undefined, l: T, r: T) => T,
): T[] {
  const baseMap = new Map((base || []).map((x) => [x.id, x]));
  const localMap = new Map((local || []).map((x) => [x.id, x]));
  const remoteMap = new Map((remote || []).map((x) => [x.id, x]));
  const ids: string[] = [];
  for (const x of [...(local || []), ...(remote || [])]) {
    if (!ids.includes(x.id)) ids.push(x.id);
  }

  const result: T[] = [];
  for (const id of ids) {
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    if (l && r) {
      if (same(l, r)) result.push(l);
      else if (mergeBoth) result.push(mergeBoth(b, l, r));
      else result.push(pick(b, l, r) as T);
    } else if (l) {
      // Nur lokal vorhanden: neu (behalten) oder auf dem Server gelöscht (verwerfen)
      if (!b) result.push(l);
    } else if (r) {
      // Nur auf dem Server: neu von anderem Gerät (behalten) oder lokal gelöscht (verwerfen)
      if (!b) result.push(r);
    }
  }
  return result;
}

function byCreatedAtDesc<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0),
  );
}

function mergeMemeReactions(b: SipMeme | undefined, l: SipMeme, r: SipMeme): SipMeme {
  const merged = pick(b, l, r) as SipMeme;
  const emojis = new Set([
    ...Object.keys(b?.reactions || {}),
    ...Object.keys(l.reactions || {}),
    ...Object.keys(r.reactions || {}),
  ]);
  const reactions: Record<string, string[]> = {};
  for (const emoji of emojis) {
    const bu = new Set(b?.reactions?.[emoji] || []);
    const lu = l.reactions?.[emoji] || [];
    const ru = r.reactions?.[emoji] || [];
    const removedLocally = [...bu].filter((u) => !lu.includes(u));
    const removedRemotely = [...bu].filter((u) => !ru.includes(u));
    const users = [...new Set([...lu, ...ru])].filter(
      (u) => !removedLocally.includes(u) && !removedRemotely.includes(u),
    );
    if (users.length > 0) reactions[emoji] = users;
  }
  return { ...merged, reactions };
}

export function mergeActivityLogs(
  ...logs: (SipActivityLogEntry[] | undefined)[]
): SipActivityLogEntry[] {
  const byId = new Map<string, SipActivityLogEntry>();
  for (const log of logs) {
    for (const entry of log || []) {
      if (entry && entry.id && !byId.has(entry.id)) byId.set(entry.id, entry);
    }
  }
  return [...byId.values()].sort(
    (a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0),
  );
}

export function threeWayMergeOverlay(
  baseInput: SipLiveStateOverlay | null,
  local: SipLiveStateOverlay,
  remote: SipLiveStateOverlay,
): OverlayMergeResult {
  // Ohne gemeinsamen Ausgangsstand verhalten wir uns wie bisher: lokale Abweichungen gewinnen.
  const base =
    baseInput && (!baseInput.sessionId || baseInput.sessionId === remote.sessionId)
      ? baseInput
      : remote;
  const lostClaims: LostClaim[] = [];

  // Sitzungsweite Felder
  let activeAntragId = pick(base.activeAntragId, local.activeAntragId, remote.activeAntragId);
  // Mehrere Leitungsgeräte schließen einen Antrag gleichzeitig. Ein inzwischen neu aufgerufener
  // Antrag darf dabei nicht wieder geschlossen werden.
  if (
    !local.activeAntragId &&
    remote.activeAntragId &&
    !same(remote.activeAntragId, base.activeAntragId)
  ) {
    activeAntragId = remote.activeAntragId;
  }

  let voteRecommendation = pick(
    base.voteRecommendation,
    local.voteRecommendation,
    remote.voteRecommendation,
  );
  if (
    !same(local.voteRecommendation, base.voteRecommendation) &&
    !same(remote.voteRecommendation, base.voteRecommendation)
  ) {
    const lt = Date.parse(local.voteRecommendation?.updatedAt || '') || 0;
    const rt = Date.parse(remote.voteRecommendation?.updatedAt || '') || 0;
    voteRecommendation = lt >= rt ? local.voteRecommendation : remote.voteRecommendation;
  }

  // Antrags-Patches feldweise zusammenführen
  const patchIds = new Set([
    ...Object.keys(base.motionPatches || {}),
    ...Object.keys(local.motionPatches || {}),
    ...Object.keys(remote.motionPatches || {}),
  ]);
  const motionPatches: Record<string, SipMotionLivePatch> = {};
  for (const id of patchIds) {
    const merged = mergePatch(
      id,
      normalizePatch(base.motionPatches?.[id]),
      normalizePatch(local.motionPatches?.[id]),
      normalizePatch(remote.motionPatches?.[id]),
      lostClaims,
    );
    merged.isActive = activeAntragId ? id === activeAntragId : Boolean(merged.isActive);
    if (!isDefaultPatch(merged)) motionPatches[id] = merged;
  }
  if (activeAntragId && !motionPatches[activeAntragId]) {
    motionPatches[activeAntragId] = { ...DEFAULT_PATCH, isActive: true };
  }

  const deletedAntragIds = [
    ...new Set([...(remote.deletedAntragIds || []), ...(local.deletedAntragIds || [])]),
  ];
  const deletedSet = new Set(deletedAntragIds);

  const customAntraege = mergeById(
    base.customAntraege,
    local.customAntraege,
    remote.customAntraege,
  ).filter((a) => !deletedSet.has(a.id));

  const memes = byCreatedAtDesc(
    mergeById(base.memes, local.memes, remote.memes, mergeMemeReactions),
  );
  const directMessages = byCreatedAtDesc(
    mergeById(base.directMessages, local.directMessages, remote.directMessages),
  );

  const localTime = Date.parse(local.updatedAt || '') || 0;
  const remoteTime = Date.parse(remote.updatedAt || '') || 0;

  const overlay: SipLiveStateOverlay = {
    ...remote,
    ...local,
    sessionId: local.sessionId || remote.sessionId,
    title: pick(base.title, local.title, remote.title),
    driveFolderUrl: pick(base.driveFolderUrl, local.driveFolderUrl, remote.driveFolderUrl),
    strategyNotes: pick(base.strategyNotes, local.strategyNotes, remote.strategyNotes),
    activeAntragId,
    voteRecommendation,
    motionPatches,
    customAntraege,
    deletedAntragIds,
    memes,
    uploadedDocuments: pick(
      base.uploadedDocuments,
      local.uploadedDocuments,
      remote.uploadedDocuments,
    ),
    directMessages,
    activeDirectMessage: pick(
      base.activeDirectMessage,
      local.activeDirectMessage,
      remote.activeDirectMessage,
    ),
    activityLog: mergeActivityLogs(local.activityLog, remote.activityLog).slice(0, 30),
    updatedAt: localTime >= remoteTime ? local.updatedAt : remote.updatedAt,
  };

  return { overlay, lostClaims };
}

/** true, wenn das Ergebnis Änderungen enthält, die dieses Gerät noch nicht kennt. */
export function overlayDiffers(a: SipLiveStateOverlay, b: SipLiveStateOverlay): boolean {
  return !same({ ...a, updatedAt: '' }, { ...b, updatedAt: '' });
}
