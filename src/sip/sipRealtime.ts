import {
  DEFAULT_SIP_SESSION,
  SipAntrag,
  SipMeme,
  SipNotification,
  SipSession,
  VoteRecommendation,
  SipActivityLogEntry,
  SipDirectMessage,
  DirectMessagePriority,
  SipUploadedDocument,
} from './types';
import { AppSettings, SipStateRecord } from '../types';
import {
  pb,
  SIP_DATABASE_TABLE,
  SIP_LIVE_ROW_ID,
  upsertSipRow,
  SIP_BASE_HEADER,
  parsePbTimestamp,
} from '../utils/pocketbaseSync';
import { archiveCurrentSession, SIP_ARCHIVE_STORAGE_KEY } from './utils/archiveService';
import {
  buildParticipantOverlay,
  describeActionError,
  EMPTY_PARTICIPANT_DATA,
  ParticipantAction,
  ParticipantData,
  PUBLIC_CONTENT_ID,
  PUBLIC_LIVE_ID,
  PUBLIC_MEMES_ID,
} from './utils/participantSync';
import { fetchSipDocuments, uploadSipDocument } from './utils/sipDocumentService';
import { isUnassignedSubMotion } from './utils/subMotions';
import {
  LostClaim,
  mergeActivityLogs,
  overlayDiffers,
  threeWayMergeOverlay,
} from './utils/liveOverlayMerge';

export const SIP_STORAGE_KEY = 'sip_session_state_v1';
export const SIP_LIVE_OVERLAY_STORAGE_KEY = 'sip_live_overlay_v1';
export const SIP_PENDING_SESSION_SYNC_KEY = 'sip_pending_session_sync_v1';
export const SIP_LAST_LIVE_SERVER_UPDATED_KEY = 'sip_last_live_server_updated_v1';
export const SIP_LIVE_BASE_STORAGE_KEY = 'sip_live_base_v1';
export const SIP_NOTIFICATION_STORAGE_KEY = 'sip_recent_notifications_v1';
/** Konto und Rolle, zu denen die Sitzungsdaten in diesem Browser gehören */
export const SIP_DATA_OWNER_KEY = 'sip_data_owner_v1';
/**
 * Erhöhen, wenn gespeicherte Daten älterer Versionen nicht mehr benutzt werden dürfen.
 * 2: Ältere Versionen konnten Claims und Ergebnisse verlieren. Auch ihre noch nicht gespeicherten
 *    Änderungen dürfen nicht mehr gesendet werden, weil sie Einträge auf dem Server löschen könnten.
 */
const CACHE_VERSION = 2;

function dataOwner(userId: string, role: string): string {
  return `v${CACHE_VERSION}:${userId}:${role}`;
}

/** Zuletzt gezeigter aufgerufener Antrag (nur Kennungen), damit das Overlay nicht bei jedem Neuladen kommt */
const SIP_SEEN_ACTIVE_KEY = 'sip_seen_active_v1';
const SESSION_DATA_KEYS = [
  SIP_STORAGE_KEY,
  SIP_LIVE_OVERLAY_STORAGE_KEY,
  SIP_PENDING_SESSION_SYNC_KEY,
  SIP_LAST_LIVE_SERVER_UPDATED_KEY,
  SIP_LIVE_BASE_STORAGE_KEY,
  SIP_NOTIFICATION_STORAGE_KEY,
  SIP_ARCHIVE_STORAGE_KEY,
];
export const SIP_REALTIME_CHANNEL_NAME = 'sip-live-updates';
export const SIP_DB_ROW_ID = 'currentsession0';
export { SIP_DATABASE_TABLE, SIP_LIVE_ROW_ID };

export interface SipMotionLivePatch {
  status?: SipAntrag['status'];
  claimedBy: string | null;
  claimedAt: string | null;
  isActive: boolean;
  plenumResult?: 'ANGENOMMEN' | 'ABGELEHNT' | null;
  plenumResultAt?: string | null;
  title?: string;
  content?: string;
  author?: string;
  type?: SipAntrag['type'];
  lineOrParagraph?: string;
  isEditedByAdmin?: boolean;
  notCalled?: boolean; // "Nicht aufgerufen" (live verteilt, damit alle Geräte denselben Stand haben)
  orderIndex?: number; // Nur manuell gesetzte Reihenfolge (>= 1000)
}

export interface SipLiveStateOverlay {
  sessionId: string;
  title: string;
  driveFolderUrl: string;
  strategyNotes?: string;
  activeAntragId: string | null;
  voteRecommendation: VoteRecommendation;
  motionPatches: Record<string, SipMotionLivePatch>;
  customAntraege: SipAntrag[];
  deletedAntragIds: string[];
  memes: SipMeme[];
  uploadedDocuments?: SipUploadedDocument[];
  directMessages?: SipDirectMessage[];
  activeDirectMessage?: SipDirectMessage | null;
  activityLog: SipActivityLogEntry[];
  updatedAt: string;
}

export type SipRealtimeMessage =
  | { type: 'STATE_SYNC'; session: SipSession }
  | { type: 'NEW_ACTIVE_ANTRAG'; antragId: string; antrag: SipAntrag; updatedAt?: string }
  | { type: 'VOTE_REC_CHANGED'; recommendation: VoteRecommendation; updatedAt?: string }
  | {
      type: 'ANTRAG_CLAIMED';
      antragId: string;
      antragTitle: string;
      claimedBy: string;
      claimedAt?: string;
    }
  | {
      type: 'ANTRAG_UNCLAIMED';
      antragId: string;
      antragTitle: string;
      unclaimedBy: string;
      updatedAt?: string;
    }
  | { type: 'ANTRAG_SUBMITTED'; antrag: SipAntrag; updatedAt?: string }
  | { type: 'ANTRAG_APPROVED'; antrag: SipAntrag; updatedAt?: string }
  | {
      type: 'ANTRAG_DECIDED';
      antragId: string;
      decision: 'ANGENOMMEN' | 'ABGELEHNT';
      decidedAt: string | null;
    }
  | { type: 'MEME_ADDED'; meme: SipMeme; updatedAt?: string }
  | {
      type: 'DIRECT_MESSAGE_PUBLISHED';
      message: SipDirectMessage;
      directMessages: SipDirectMessage[];
      updatedAt?: string;
    }
  | {
      type: 'DIRECT_MESSAGE_UPDATED';
      directMessages: SipDirectMessage[];
      activeDirectMessage: SipDirectMessage | null;
      updatedAt?: string;
    };

function isManualOrder(orderIndex: number | undefined): orderIndex is number {
  return typeof orderIndex === 'number' && orderIndex >= 1000;
}

class SipRealtimeService {
  private localChannel: BroadcastChannel | null = null;
  private isPocketBaseSubscribed = false;
  private currentSession: SipSession = DEFAULT_SIP_SESSION;
  private listeners: Set<(session: SipSession) => void> = new Set();
  private notificationListeners: Set<(notif: SipNotification) => void> = new Set();
  private activeBlurPopupListeners: Set<(antrag: SipAntrag) => void> = new Set();
  private directMessagePopupListeners: Set<(msg: SipDirectMessage) => void> = new Set();
  private recentNotificationSignatures: Map<string, number> = new Map();
  private isInitialized = false;
  private isPollingCloud = false;
  private isFetchingSession = false;
  private isSyncingLiveOverlay = false;
  private pendingLiveOverlay: SipLiveStateOverlay | null = null;
  private liveSyncFailures = 0;
  // Zählt eigene Änderungen, die NICHT im Live-Overlay stehen (Import, neue Sitzung).
  // Zähler statt true/false, damit ein Import während eines laufenden Speicherns nicht verloren geht.
  private fullChangeCount = 0;
  private savedFullChangeCount = 0;
  private nextLiveSyncRetryAt = 0;
  private latestLiveOverlay: SipLiveStateOverlay | null = null;
  // Letzter gemeinsamer Stand mit dem Server (Basis für den Drei-Wege-Merge)
  private syncedBaseOverlay: SipLiveStateOverlay | null = null;
  private deletedAntragIds: Set<string> = new Set();
  private lastKnownSessionServerUpdated = '';
  private lastKnownLiveServerUpdated = '';

  // Nur die Leitung (Admin, Strategieführung) arbeitet mit sip_state. Mitglieder und Gäste lesen
  // sip_public und sip_personal und ändern nur über /api/sip/action. Alle anderen sehen nichts.
  private user: { id: string; role: string } | null = null;
  private access: 'leader' | 'participant' | 'none' = 'none';
  private participantData: ParticipantData = EMPTY_PARTICIPANT_DATA;
  private participantUpdated: Record<string, string> = {};
  private participantRefresh: Promise<void> | null = null;
  private participantRefreshAgain = false;

  private syncInterval: any = null;
  private fullSessionSyncTimer: any = null;

  constructor() {
    this.initLocalChannel();
  }

  /**
   * Legt fest, für welches Konto die App arbeitet. Muss vor `init` und vor der Anzeige laufen.
   * Gibt `false` zurück, wenn schon ein anderes Konto (oder eine andere Rolle) aktiv war. Dann muss
   * die Seite neu laden, damit nichts davon im Speicher bleibt.
   */
  public setUser(account: { id: string; role?: string }): boolean {
    const role = account.role || '';
    if (this.user) return this.user.id === account.id && this.user.role === role;

    const isLeader = role === 'admin' || role === 'strategie';
    const owner = dataOwner(account.id, role);
    try {
      // Auch Daten älterer App-Versionen verwerfen (siehe CACHE_VERSION)
      if (!isLeader || localStorage.getItem(SIP_DATA_OWNER_KEY) !== owner) this.removeLocalData();
      localStorage.setItem(SIP_DATA_OWNER_KEY, owner);
    } catch (e) {}

    this.user = { id: account.id, role };
    this.access = isLeader
      ? 'leader'
      : role === 'mitglied' || role === 'gast'
        ? 'participant'
        : 'none';
    if (isLeader) {
      try {
        this.lastKnownLiveServerUpdated =
          localStorage.getItem(SIP_LAST_LIVE_SERVER_UPDATED_KEY) || '';
      } catch (e) {}
      this.loadFromStorage();
    }
    return true;
  }

  /** Eigene Änderungen der Leitung, die noch nicht auf dem Server sind */
  public hasUnsavedChanges(): boolean {
    if (this.access !== 'leader') return false;
    try {
      if (localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)) return true;
    } catch (e) {}
    return this.hasUnsavedFullChanges();
  }

  /** Beim Abmelden: nichts mehr speichern und Sitzungsdaten löschen. Danach die Seite neu laden. */
  public clearUserData() {
    const isOwner = this.isDataOwner();
    this.access = 'none';
    clearInterval(this.syncInterval);
    clearTimeout(this.fullSessionSyncTimer);
    // Hat sich in einem anderen Tab schon ein anderes Konto angemeldet, gehören die Daten ihm.
    if (isOwner) this.removeLocalData();
  }

  private removeLocalData() {
    try {
      [...SESSION_DATA_KEYS, SIP_DATA_OWNER_KEY].forEach((key) => localStorage.removeItem(key));
    } catch (e) {}
  }

  private isDataOwner(): boolean {
    try {
      return (
        this.user !== null &&
        localStorage.getItem(SIP_DATA_OWNER_KEY) === dataOwner(this.user.id, this.user.role)
      );
    } catch (e) {
      return false;
    }
  }

  /** Sitzungsdaten bleiben nur bei der Leitung im Browser, und nur solange sie diesem Konto gehören. */
  private storeLocal(key: string, value: string) {
    if (this.access === 'leader' && this.isDataOwner()) localStorage.setItem(key, value);
  }

  private loadFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(SIP_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SipSession>;
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.antraege)) {
          this.currentSession = this.mergeWithFreshPreFabs(parsed);
        }
      }
    } catch (err) {
      // Ignore storage read errors
    }

    try {
      const savedBase = localStorage.getItem(SIP_LIVE_BASE_STORAGE_KEY);
      if (savedBase) {
        const base = JSON.parse(savedBase) as SipLiveStateOverlay;
        if (base && typeof base === 'object' && base.updatedAt) {
          this.syncedBaseOverlay = base;
        }
      }
    } catch (err) {
      // Ignore base read errors
    }

    try {
      const savedOverlay = localStorage.getItem(SIP_LIVE_OVERLAY_STORAGE_KEY);
      if (savedOverlay) {
        const overlay = JSON.parse(savedOverlay) as SipLiveStateOverlay;
        if (overlay && typeof overlay === 'object' && overlay.updatedAt) {
          this.latestLiveOverlay = overlay;
          if (Array.isArray(overlay.deletedAntragIds)) {
            overlay.deletedAntragIds.forEach((id) => this.deletedAntragIds.add(id));
          }
          if (
            !overlay.sessionId ||
            overlay.sessionId === this.currentSession.id ||
            parsePbTimestamp(overlay.updatedAt) >= parsePbTimestamp(this.currentSession.updatedAt)
          ) {
            this.currentSession = this.mergeOverlayIntoSession(this.currentSession, overlay);
          }
        }
      }
    } catch (err) {
      // Ignore overlay read errors
    }
  }

  private initLocalChannel() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.localChannel = new BroadcastChannel('sip_local_broadcast');
        this.localChannel.onmessage = (event) => {
          this.handleIncomingMessage(event.data);
        };
      } catch (err) {
        console.warn('BroadcastChannel not supported or failed:', err);
      }
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        // Daten aus anderen Tabs nur übernehmen, wenn sie demselben Leitungskonto gehören
        if (this.access !== 'leader' || !this.isDataOwner()) return;
        if (event.key === SIP_STORAGE_KEY && event.newValue) {
          try {
            const parsed = JSON.parse(event.newValue) as SipSession;
            if (
              parsed &&
              parsed.updatedAt &&
              parsePbTimestamp(parsed.updatedAt) > parsePbTimestamp(this.currentSession.updatedAt)
            ) {
              this.applyCloudSession(parsed, false);
            }
          } catch (e) {}
        } else if (event.key === SIP_LIVE_OVERLAY_STORAGE_KEY && event.newValue) {
          try {
            const parsedOverlay = JSON.parse(event.newValue) as SipLiveStateOverlay;
            if (
              parsedOverlay &&
              parsedOverlay.updatedAt &&
              parsePbTimestamp(parsedOverlay.updatedAt) >
                parsePbTimestamp(this.currentSession.updatedAt)
            ) {
              this.applyLiveOverlay(parsedOverlay, undefined, false);
            }
          } catch (e) {}
        }
      });
    }
  }

  private hasLoadedCloudSession = false;
  private cachedSettings: AppSettings | null = null;
  private lastLocalMutationAt = 0;
  private isSyncingToSupabase = false;
  private pendingSyncSession: { settings?: AppSettings; session: SipSession } | null = null;

  private setSyncedBase(overlay: SipLiveStateOverlay) {
    this.syncedBaseOverlay = overlay;
    try {
      this.storeLocal(SIP_LIVE_BASE_STORAGE_KEY, JSON.stringify(overlay));
    } catch (e) {}
  }

  private notifyLostClaims(lostClaims: LostClaim[], overlay: SipLiveStateOverlay) {
    for (const lost of lostClaims) {
      const title =
        this.currentSession.antraege.find((a) => a.id === lost.antragId)?.title ||
        overlay.customAntraege?.find((a) => a.id === lost.antragId)?.title ||
        'Antrag';
      this.triggerNotification({
        id: `claim_lost_${lost.antragId}_${lost.lostBy}`,
        title: 'Claim bereits vergeben',
        message: `„${title}“ wurde gleichzeitig von ${lost.wonBy} geclaimt und geht an ${lost.wonBy}. Der Claim von ${lost.lostBy} wurde nicht übernommen.`,
        type: 'claim',
        timestamp: new Date().toISOString(),
        antragId: lost.antragId,
      });
    }
  }

  private nextTimestamp(): string {
    const now = Date.now();
    const prev = parsePbTimestamp(this.currentSession?.updatedAt);
    const next = prev > 0 && now <= prev ? prev + 1 : now;
    return new Date(next).toISOString();
  }

  private buildLiveOverlay(session: SipSession): SipLiveStateOverlay {
    const motionPatches: Record<string, SipMotionLivePatch> = {};
    // Einträge zu Anträgen behalten, die dieses Gerät noch nicht kennt (Sitzung lädt noch oder ein
    // anderes Gerät hat gerade importiert). Fehlen sie hier, gelten sie als gelöscht, und das
    // nächste Speichern würde fremde Claims und Ergebnisse auf dem Server entfernen.
    if (this.latestLiveOverlay?.sessionId === session.id) {
      const known = new Set((session.antraege || []).map((a) => a.id));
      for (const [id, patch] of Object.entries(this.latestLiveOverlay.motionPatches || {})) {
        if (!known.has(id) && !this.deletedAntragIds.has(id)) motionPatches[id] = patch;
      }
    }
    for (const a of session.antraege || []) {
      const hasNonDefaultStatus = Boolean(a.status && a.status !== 'approved');
      if (
        a.claimedBy ||
        a.isActive ||
        a.id === session.activeAntragId ||
        a.plenumResult ||
        hasNonDefaultStatus ||
        a.isEditedByAdmin ||
        a.notCalled ||
        isManualOrder(a.orderIndex)
      ) {
        motionPatches[a.id] = {
          status: a.status || 'approved',
          claimedBy: a.claimedBy || null,
          claimedAt: a.claimedAt || null,
          isActive: Boolean(a.isActive || a.id === session.activeAntragId),
          plenumResult: a.plenumResult || null,
          plenumResultAt: a.plenumResultAt || null,
          ...(a.notCalled ? { notCalled: true } : {}),
          ...(isManualOrder(a.orderIndex) ? { orderIndex: a.orderIndex } : {}),
          ...(a.isEditedByAdmin
            ? {
                title: a.title,
                content: a.content,
                author: a.author,
                type: a.type,
                lineOrParagraph: a.lineOrParagraph,
                isEditedByAdmin: true,
              }
            : {}),
        };
      }
    }

    const customAntraege = (session.antraege || []).filter(
      (a) => !a.isPreFab && a.id.startsWith('antrag_custom_'),
    );

    return {
      sessionId: session.id,
      title: session.title,
      driveFolderUrl: session.driveFolderUrl || '',
      strategyNotes:
        (session.strategyNotes || '').length < 15000 ? session.strategyNotes : undefined,
      activeAntragId: session.activeAntragId || null,
      voteRecommendation: session.voteRecommendation,
      motionPatches,
      customAntraege,
      deletedAntragIds: Array.from(this.deletedAntragIds),
      memes: session.memes || [],
      uploadedDocuments: session.uploadedDocuments || [],
      directMessages: session.directMessages || [],
      activeDirectMessage: session.activeDirectMessage || null,
      activityLog: (session.activityLog || []).slice(0, 30),
      updatedAt: session.updatedAt,
    };
  }

  private mergeOverlayIntoSession(
    baseSession: SipSession,
    overlay: SipLiveStateOverlay,
  ): SipSession {
    if (!overlay || typeof overlay !== 'object') return baseSession;

    const deletedSet = new Set<string>(
      Array.isArray(overlay.deletedAntragIds) ? overlay.deletedAntragIds : [],
    );
    deletedSet.forEach((id) => this.deletedAntragIds.add(id));

    const baseAntraege = (baseSession.antraege || []).filter((a) => !deletedSet.has(a.id));
    const baseIds = new Set(baseAntraege.map((a) => a.id));

    const newCustomAntraege = (
      Array.isArray(overlay.customAntraege) ? overlay.customAntraege : []
    ).filter((c) => c && c.id && !deletedSet.has(c.id) && !baseIds.has(c.id));

    const customMap = new Map<string, SipAntrag>();
    if (Array.isArray(overlay.customAntraege)) {
      overlay.customAntraege.forEach((c) => {
        if (c && c.id) customMap.set(c.id, c);
      });
    }

    const patches = overlay.motionPatches || {};
    const activeId = overlay.activeAntragId !== undefined ? overlay.activeAntragId : null;

    const combinedAntraege = [...newCustomAntraege, ...baseAntraege].map((a) => {
      const customReplacement = customMap.get(a.id);
      const source = customReplacement ? { ...a, ...customReplacement } : a;
      const patch = patches[source.id];
      if (patch) {
        return {
          ...source,
          status: patch.status || source.status || 'approved',
          claimedBy: patch.claimedBy !== undefined ? patch.claimedBy : null,
          claimedAt: patch.claimedAt !== undefined ? patch.claimedAt : null,
          isActive: activeId ? source.id === activeId : Boolean(patch.isActive),
          plenumResult: patch.plenumResult !== undefined ? patch.plenumResult : null,
          plenumResultAt: patch.plenumResultAt !== undefined ? patch.plenumResultAt : null,
          notCalled: Boolean(patch.notCalled),
          orderIndex: isManualOrder(patch.orderIndex) ? patch.orderIndex : source.orderIndex,
          ...(patch.isEditedByAdmin
            ? {
                title: patch.title ?? source.title,
                content: patch.content ?? source.content,
                author: patch.author ?? source.author,
                type: patch.type ?? source.type,
                lineOrParagraph: patch.lineOrParagraph ?? source.lineOrParagraph,
                isEditedByAdmin: true,
              }
            : {}),
        };
      }
      return {
        ...source,
        status: 'approved' as const,
        claimedBy: null,
        claimedAt: null,
        isActive: activeId ? source.id === activeId : false,
        plenumResult: null,
        plenumResultAt: null,
        notCalled: false,
      };
    });

    return {
      ...baseSession,
      id: overlay.sessionId || baseSession.id,
      title: overlay.title || baseSession.title,
      driveFolderUrl:
        overlay.driveFolderUrl !== undefined ? overlay.driveFolderUrl : baseSession.driveFolderUrl,
      strategyNotes:
        overlay.strategyNotes !== undefined ? overlay.strategyNotes : baseSession.strategyNotes,
      activeAntragId: activeId,
      voteRecommendation: overlay.voteRecommendation || baseSession.voteRecommendation,
      antraege: combinedAntraege,
      memes: Array.isArray(overlay.memes) ? overlay.memes : baseSession.memes,
      uploadedDocuments:
        Array.isArray(overlay.uploadedDocuments) && overlay.uploadedDocuments.length > 0
          ? overlay.uploadedDocuments
          : baseSession.uploadedDocuments || [],
      directMessages: Array.isArray(overlay.directMessages)
        ? overlay.directMessages
        : baseSession.directMessages || [],
      activeDirectMessage:
        overlay.activeDirectMessage !== undefined
          ? overlay.activeDirectMessage
          : baseSession.activeDirectMessage || null,
      // Lokales Log nicht mehr durch die 30 Einträge des Live-Overlays ersetzen, sondern vereinen
      activityLog: mergeActivityLogs(
        Array.isArray(overlay.activityLog) ? overlay.activityLog : [],
        baseSession.activityLog,
      ).slice(0, 500),
      updatedAt: overlay.updatedAt || baseSession.updatedAt,
    };
  }

  private applyLiveOverlay(
    overlay: SipLiveStateOverlay,
    recordUpdated?: string,
    forceOverwrite = false,
  ) {
    if (!overlay || typeof overlay !== 'object') return;
    if (
      !forceOverwrite &&
      (this.isSyncingLiveOverlay || Boolean(localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)))
    ) {
      return;
    }

    if (recordUpdated) {
      this.lastKnownLiveServerUpdated = recordUpdated;
      try {
        this.storeLocal(SIP_LAST_LIVE_SERVER_UPDATED_KEY, recordUpdated);
      } catch (e) {}
      this.setSyncedBase(overlay);
    }

    this.latestLiveOverlay = overlay;
    try {
      this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
    } catch (e) {}

    const mergedSession = this.mergeOverlayIntoSession(this.currentSession, overlay);
    this.applyCloudSession(mergedSession, true);
  }

  private toCompactSession(session: SipSession): SipSession {
    const compactAntraege = (session.antraege || [])
      .filter(
        (a) =>
          !a.isPreFab ||
          a.claimedBy ||
          a.isActive ||
          a.id === session.activeAntragId ||
          a.isEditedByAdmin ||
          a.plenumResult,
      )
      .map((a) => {
        if (a.isPreFab && !a.isEditedByAdmin) {
          const minimalPreFab: SipAntrag = {
            id: a.id,
            type: a.type,
            title: a.title,
            author: a.author,
            parentAntragId: a.parentAntragId,
            isPreFab: true,
            status: a.status,
            claimedBy: a.claimedBy || null,
            claimedAt: a.claimedAt || null,
            isActive: a.isActive ?? false,
            createdAt: a.createdAt,
            plenumResult: a.plenumResult || null,
            plenumResultAt: a.plenumResultAt || null,
            content: '',
          };
          return minimalPreFab;
        }
        return a;
      });

    return {
      ...session,
      strategyNotes: '',
      antraege: compactAntraege,
      activityLog: (session.activityLog || []).slice(0, 30),
    };
  }

  private mergeWithFreshPreFabs(session: Partial<SipSession>): SipSession {
    let activeId = session.activeAntragId !== undefined ? session.activeAntragId : null;
    if (activeId && activeId.includes('antrag_top_')) {
      activeId = activeId.replace('antrag_top_', 'antrag_');
    }

    const hasImportedMotions =
      Array.isArray(session.antraege) &&
      session.antraege.length > 0 &&
      (session.antraege.some((a) => !a.isPreFab) ||
        session.antraege.length !== DEFAULT_SIP_SESSION.antraege.length ||
        session.antraege[0]?.title !== DEFAULT_SIP_SESSION.antraege[0]?.title);
    const isOriginalTemplate = session.id === 'currentsession0' && !hasImportedMotions;

    if ((!isOriginalTemplate && session.id) || hasImportedMotions) {
      return {
        id: session.id || `session_${Date.now()}`,
        title: session.title || 'Schüler:innenparlament (SiP)',
        strategyNotes: session.strategyNotes ?? '',
        driveFolderUrl: session.driveFolderUrl ?? '',
        activeAntragId: activeId,
        voteRecommendation: session.voteRecommendation || {
          type: 'KEINE',
          note: '',
          updatedAt: new Date().toISOString(),
          updatedBy: 'Strategieführung',
          isPublished: false,
        },
        antraege: session.antraege || [],
        uploadedDocuments:
          Array.isArray(session.uploadedDocuments) && session.uploadedDocuments.length > 0
            ? session.uploadedDocuments
            : this.currentSession?.uploadedDocuments || [],
        memes: session.memes || [],
        directMessages: session.directMessages || [],
        activeDirectMessage: session.activeDirectMessage || null,
        activityLog: session.activityLog || [],
        updatedAt: session.updatedAt || new Date().toISOString(),
      };
    }

    const customAntraege = (session.antraege || [])
      .filter((a) => !a.isPreFab)
      .map((a) =>
        a.id.includes('antrag_top_') ? { ...a, id: a.id.replace('antrag_top_', 'antrag_') } : a,
      );

    const existingClaims = new Map<
      string,
      {
        claimedBy: string | null;
        claimedAt: string | null;
        isActive?: boolean;
        plenumResult?: 'ANGENOMMEN' | 'ABGELEHNT' | null;
        plenumResultAt?: string | null;
      }
    >();

    (session.antraege || []).forEach((a) => {
      const cleanId = a.id.replace('antrag_top_', 'antrag_');
      if (a.claimedBy || a.isActive || a.plenumResult) {
        existingClaims.set(cleanId, {
          claimedBy: a.claimedBy || null,
          claimedAt: a.claimedAt || null,
          isActive: a.isActive,
          plenumResult: a.plenumResult || null,
          plenumResultAt: a.plenumResultAt || null,
        });
      }
    });

    const refreshedPreFabs = DEFAULT_SIP_SESSION.antraege.map((fresh) => {
      const claim = existingClaims.get(fresh.id);
      const isCurrentlyActive = activeId ? fresh.id === activeId : (claim?.isActive ?? false);
      return {
        ...fresh,
        claimedBy: claim ? claim.claimedBy : fresh.claimedBy,
        claimedAt: claim ? claim.claimedAt : fresh.claimedAt,
        isActive: isCurrentlyActive,
        plenumResult: claim?.plenumResult ?? fresh.plenumResult ?? null,
        plenumResultAt: claim?.plenumResultAt ?? fresh.plenumResultAt ?? null,
      };
    });

    return {
      ...DEFAULT_SIP_SESSION,
      ...session,
      title: session.title || DEFAULT_SIP_SESSION.title,
      strategyNotes: session.strategyNotes || DEFAULT_SIP_SESSION.strategyNotes,
      driveFolderUrl: session.driveFolderUrl || DEFAULT_SIP_SESSION.driveFolderUrl,
      activeAntragId: activeId,
      voteRecommendation: session.voteRecommendation || DEFAULT_SIP_SESSION.voteRecommendation,
      antraege: [...customAntraege, ...refreshedPreFabs],
      uploadedDocuments:
        Array.isArray(session.uploadedDocuments) && session.uploadedDocuments.length > 0
          ? session.uploadedDocuments
          : this.currentSession?.uploadedDocuments || [],
      memes: Array.isArray(session.memes) ? session.memes.filter((m) => m.id !== 'meme_1') : [],
      directMessages: Array.isArray(session.directMessages) ? session.directMessages : [],
      activeDirectMessage: session.activeDirectMessage || null,
    };
  }

  private applyCloudSession(cloudSession: SipSession, forceOverwrite = false) {
    if (!cloudSession) return;
    if (
      !forceOverwrite &&
      cloudSession.updatedAt &&
      this.currentSession.updatedAt &&
      parsePbTimestamp(cloudSession.updatedAt) <= parsePbTimestamp(this.currentSession.updatedAt)
    ) {
      return;
    }
    const merged = this.mergeWithFreshPreFabs(cloudSession);

    const prevActiveId = this.currentSession.activeAntragId;
    const newActiveId = merged.activeAntragId;
    const isNewActive = Boolean(newActiveId && newActiveId !== prevActiveId);

    const prevDirectMsg = this.currentSession.activeDirectMessage;
    const newDirectMsg = merged.activeDirectMessage;
    const isNewDirectMsg = Boolean(
      newDirectMsg &&
      (!prevDirectMsg ||
        prevDirectMsg.id !== newDirectMsg.id ||
        prevDirectMsg.publishedAt !== newDirectMsg.publishedAt),
    );

    if (this.hasLoadedCloudSession && this.currentSession.antraege) {
      merged.antraege.forEach((newA) => {
        if (newA.claimedBy) {
          const oldA = this.currentSession.antraege?.find((a) => a.id === newA.id);
          if (!oldA || oldA.claimedBy !== newA.claimedBy) {
            const claimNotif: SipNotification = {
              id: `claim_${newA.id}_${newA.claimedBy}`,
              title: 'Antrag geclaimt',
              message: `${newA.claimedBy} hat „${newA.title}“ geclaimt.`,
              type: 'claim',
              timestamp: new Date().toISOString(),
              antragId: newA.id,
            };
            this.triggerNotification(claimNotif);
          }
        }
      });
    }

    if (this.hasLoadedCloudSession) {
      const oldRec = this.currentSession.voteRecommendation;
      const newRec = merged.voteRecommendation;
      if (
        newRec &&
        newRec.isPublished &&
        newRec.type !== 'KEINE' &&
        (!oldRec ||
          !oldRec.isPublished ||
          oldRec.type !== newRec.type ||
          oldRec.updatedAt !== newRec.updatedAt ||
          oldRec.note !== newRec.note)
      ) {
        const voteNotif: SipNotification = {
          id: `vote_${newRec.updatedAt || Date.now()}_${newRec.type}`,
          title: `Abstimmungsempfehlung: ${newRec.type}`,
          message: newRec.note
            ? `Empfehlung: ${newRec.type} – ${newRec.note}`
            : `Empfehlung: ${newRec.type}`,
          type: 'vote',
          timestamp: new Date().toISOString(),
        };
        this.triggerNotification(voteNotif);
      }
    }

    if (this.hasLoadedCloudSession && this.currentSession.antraege) {
      const oldCustomIds = new Set(
        (this.currentSession.antraege || [])
          .filter((a) => !a.isPreFab && a.id.startsWith('antrag_custom_'))
          .map((a) => a.id),
      );
      merged.antraege
        .filter((a) => !a.isPreFab && a.id.startsWith('antrag_custom_'))
        .forEach((newCustom) => {
          if (!oldCustomIds.has(newCustom.id)) {
            const submitNotif: SipNotification = {
              id: `submit_${newCustom.id}`,
              title: 'Neuer Nebenantrag eingereicht',
              message: `${newCustom.author} hat einen neuen Antrag eingereicht: „${newCustom.title}“`,
              type: 'motion',
              timestamp: new Date().toISOString(),
              antragId: newCustom.id,
            };
            this.triggerNotification(submitNotif);
          }
        });
    }

    if (this.hasLoadedCloudSession && this.currentSession.antraege) {
      merged.antraege.forEach((newA) => {
        if (newA.plenumResult) {
          const oldA = this.currentSession.antraege?.find((a) => a.id === newA.id);
          if (!oldA || oldA.plenumResult !== newA.plenumResult) {
            const decisionNotif: SipNotification = {
              id: `decision_${newA.id}_${newA.plenumResult}`,
              title:
                newA.plenumResult === 'ANGENOMMEN'
                  ? 'Antrag angenommen!'
                  : 'Antrag abgelehnt',
              message: `Antrag „${newA.title}“ wurde vom Plenum ${newA.plenumResult === 'ANGENOMMEN' ? 'angenommen' : 'abgelehnt'}.`,
              type: newA.plenumResult === 'ANGENOMMEN' ? 'vote' : 'system',
              timestamp: new Date().toISOString(),
              antragId: newA.id,
            };
            this.triggerNotification(decisionNotif);
          }
        }
      });
    }

    this.hasLoadedCloudSession = true;
    this.currentSession = merged;
    this.notify();

    if (isNewDirectMsg && newDirectMsg) {
      this.triggerDirectMessagePopup(newDirectMsg);
      const dmNotif: SipNotification = {
        id: `dm_${newDirectMsg.id}_${newDirectMsg.publishedAt || Date.now()}`,
        title: `${newDirectMsg.title || 'Direktnachricht der Strategieführung'}`,
        message: newDirectMsg.content,
        type: 'system',
        timestamp: new Date().toISOString(),
      };
      this.triggerNotification(dmNotif);
    }

    if (isNewActive && newActiveId) {
      const newlyActiveAntrag = merged.antraege.find((a) => a.id === newActiveId);
      if (newlyActiveAntrag) {
        this.triggerBlurPopup(newlyActiveAntrag);
        const activeNotif: SipNotification = {
          id: `notif_${Date.now()}`,
          title: 'Neuer Antrag aufgerufen!',
          message: `${newlyActiveAntrag.title} wird jetzt im Parlament verhandelt.`,
          type: 'motion',
          timestamp: new Date().toISOString(),
          antragId: newlyActiveAntrag.id,
        };
        this.triggerNotification(activeNotif);
      }
    }
  }

  public setAppState(payload: any, forceOverwrite = false) {
    if (!payload) return;
    this.applyCloudSession(payload as SipSession, forceOverwrite);
  }

  public init(settings: AppSettings) {
    this.cachedSettings = settings;
    if (this.access === 'none') return;
    if (this.access === 'participant') {
      this.startParticipantSync();
      return;
    }

    const hasActiveSession =
      this.isInitialized ||
      this.hasLoadedCloudSession ||
      (this.currentSession &&
        (this.currentSession.id !== DEFAULT_SIP_SESSION.id ||
          this.currentSession.updatedAt !== DEFAULT_SIP_SESSION.updatedAt));

    if (!hasActiveSession) {
      this.currentSession = DEFAULT_SIP_SESSION;
    }

    if (!this.isInitialized) {
      this.isInitialized = true;
      this.setupSupabase(settings);
      void this.flushPendingAndFetchInitial(settings);

      if (!this.syncInterval) {
        this.syncInterval = setInterval(() => {
          this.pollCloudChanges().catch(() => {});
        }, 1500);
      }
    }
  }

  private startParticipantSync() {
    if (this.isInitialized) return;
    this.isInitialized = true;
    void this.refreshParticipant();
    this.syncInterval = setInterval(() => void this.refreshParticipant(), 1500);
    // Live-Meldungen enthalten nur die Kennung. Die Daten holt immer refreshParticipant.
    for (const name of ['sip_public', 'sip_personal']) {
      pb.collection(name)
        .subscribe('*', () => void this.refreshParticipant(), { fields: 'id,updated' })
        .catch((err) => console.warn(`[SiP Realtime] ${name}:`, err));
    }
  }

  /** Lädt geänderte Teile. Läuft schon eine Abfrage, folgt danach noch eine mit dem neuesten Stand. */
  private refreshParticipant(): Promise<void> {
    if (this.access !== 'participant') return Promise.resolve();
    if (this.participantRefresh) {
      this.participantRefreshAgain = true;
      return this.participantRefresh;
    }
    this.participantRefresh = (async () => {
      try {
        do {
          this.participantRefreshAgain = false;
          await this.loadParticipantData();
        } while (this.participantRefreshAgain);
      } catch (err) {
        console.warn('[SiP Realtime] Stand konnte nicht geladen werden, neuer Versuch folgt:', err);
      } finally {
        this.participantRefresh = null;
      }
    })();
    return this.participantRefresh;
  }

  private async loadParticipantData(): Promise<void> {
    const options = () => ({ requestKey: null, query: { _t: Date.now() } });
    const list = await pb
      .collection('sip_public')
      .getList(1, 10, { fields: 'id,updated', ...options() });
    const changed = list.items.filter((item) => this.participantUpdated[item.id] !== item.updated);
    if (changed.length === 0) return;

    const next: ParticipantData = { ...this.participantData };
    const updated = { ...this.participantUpdated };
    await Promise.all(
      changed.map(async ({ id }) => {
        const record = await pb.collection('sip_public').getOne(id, options());
        if (id === PUBLIC_CONTENT_ID) next.content = record.payload;
        else if (id === PUBLIC_LIVE_ID) next.live = record.payload;
        else if (id === PUBLIC_MEMES_ID) next.memes = record.payload;
        updated[id] = record.updated;
      }),
    );
    // Der Server ändert eigene Anträge immer zusammen mit dem laufenden Stand.
    const personal = await pb.collection('sip_personal').getList(1, 1, options());
    next.personal = personal.items[0]?.payload || null;

    if (this.access !== 'participant') return;
    this.participantData = next;
    this.participantUpdated = updated;
    this.applyParticipantData();
  }

  private applyParticipantData() {
    const result = buildParticipantOverlay(this.participantData);
    if (!result) return;
    const { antraege, overlay } = result;
    // Immer ganz neu aufbauen, damit nichts stehen bleibt, was nicht mehr freigegeben ist
    const session = this.mergeOverlayIntoSession({ ...DEFAULT_SIP_SESSION, antraege }, overlay);

    const seenKey = `${this.user?.id}:${session.id}:${session.activeAntragId}`;
    try {
      if (!this.hasLoadedCloudSession) {
        const seen = localStorage.getItem(SIP_SEEN_ACTIVE_KEY) === seenKey;
        this.currentSession = {
          ...this.currentSession,
          activeAntragId: seen ? session.activeAntragId : null,
          activeDirectMessage: session.activeDirectMessage,
        };
      }
      localStorage.setItem(SIP_SEEN_ACTIVE_KEY, seenKey);
    } catch (e) {}
    this.applyCloudSession(session, true);
  }

  /** Aktion eines Mitglieds oder Gasts. Ob sie erlaubt ist, entscheidet der Server. */
  private async sendParticipantAction(action: ParticipantAction): Promise<void> {
    if (this.access !== 'participant') throw new Error('Dafür fehlen dir die Rechte.');
    try {
      await pb.send('/api/sip/action', { method: 'POST', body: action, requestKey: null });
    } catch (err) {
      void this.refreshParticipant();
      throw new Error(describeActionError(err));
    }
    await this.refreshParticipant();
  }

  private async tryParticipantAction(action: ParticipantAction): Promise<void> {
    try {
      await this.sendParticipantAction(action);
    } catch (err: any) {
      this.triggerNotification({
        id: `action_failed_${Date.now()}`,
        title: 'Nicht gespeichert',
        message: err.message,
        type: 'system',
        timestamp: new Date().toISOString(),
      });
    }
  }

  /** Antrag eines Mitglieds oder Gasts. Wirft einen Fehler mit deutscher Meldung. */
  public async submitForApproval(
    antrag: Pick<SipAntrag, 'type' | 'title' | 'content' | 'lineOrParagraph' | 'parentAntragId'>,
  ): Promise<void> {
    const { type, title, content, lineOrParagraph, parentAntragId } = antrag;
    await this.sendParticipantAction({
      type: 'submit',
      antrag: { type, title, content, lineOrParagraph, parentAntragId },
    });
  }

  private async flushPendingAndFetchInitial(settings?: AppSettings): Promise<void> {
    try {
      if (typeof window !== 'undefined') {
        const pendingRaw = localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY);
        if (pendingRaw) {
          try {
            const pendingOverlay = JSON.parse(pendingRaw) as SipLiveStateOverlay;
            if (pendingOverlay && pendingOverlay.updatedAt) {
              this.latestLiveOverlay = pendingOverlay;
              this.currentSession = this.mergeOverlayIntoSession(
                this.currentSession,
                pendingOverlay,
              );
              this.notify();
              await this.syncLiveOverlayToPocketBase(pendingOverlay);
              void this.scheduleFullSessionSync(this.currentSession);
            }
          } catch (e) {
            localStorage.removeItem(SIP_PENDING_SESSION_SYNC_KEY);
          }
        }
      }
    } catch (e) {}

    await this.fetchFromSupabase(settings, false).catch(() => {});
  }

  private async pollCloudChanges(): Promise<void> {
    if (this.access !== 'leader') return;
    if (this.isPollingCloud) return;
    this.isPollingCloud = true;
    try {
      await this.retryPendingLiveSync();

      // Schneller Metadaten-Check (~250 Bytes statt 500 KB) für Echtzeit-Sync (< 1.5s)
      const listRes = await pb.collection(SIP_DATABASE_TABLE).getList(1, 10, {
        fields: 'id,updated',
        requestKey: null,
        query: { _t: Date.now() },
      });

      const items = listRes?.items || [];
      const liveMeta = items.find((item: any) => item.id === SIP_LIVE_ROW_ID);
      const sessionMeta = items.find((item: any) => item.id === SIP_DB_ROW_ID);

      // 1. Prüfe schnelles Live-Overlay (siplivestate000, ~25 KB) -> Echtzeit-Plenum-Updates in ~300ms
      if (
        liveMeta &&
        liveMeta.updated &&
        parsePbTimestamp(liveMeta.updated) > parsePbTimestamp(this.lastKnownLiveServerUpdated) &&
        !this.isSyncingLiveOverlay &&
        !Boolean(localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)) &&
        Date.now() - this.lastLocalMutationAt >= 1500
      ) {
        try {
          const liveRecord: any = await pb.collection(SIP_DATABASE_TABLE).getOne(SIP_LIVE_ROW_ID, {
            requestKey: null,
            query: { _t: Date.now() },
          });
          if (liveRecord && liveRecord.payload) {
            this.applyLiveOverlay(
              liveRecord.payload as SipLiveStateOverlay,
              liveRecord.updated || liveMeta.updated,
              true,
            );
          }
        } catch (liveErr) {
          // Ignore transient live overlay poll errors
        }
      }

      // 2. Prüfe Haupt-Session (currentsession0, ~500 KB) falls sich diese geändert hat (z.B. neues SiP / Import)
      if (
        sessionMeta &&
        sessionMeta.updated &&
        parsePbTimestamp(sessionMeta.updated) >
          parsePbTimestamp(this.lastKnownSessionServerUpdated) &&
        !this.isSyncingToSupabase &&
        !this.isSyncingLiveOverlay &&
        Date.now() - this.lastLocalMutationAt >= 2500
      ) {
        await this.fetchFromPocketBase(this.cachedSettings || undefined, false);
      }
    } catch (err) {
      if (!this.isSyncingToSupabase && Date.now() - this.lastLocalMutationAt >= 2500) {
        await this.fetchFromPocketBase(this.cachedSettings || undefined, false).catch(() => {});
      }
    } finally {
      this.isPollingCloud = false;
    }
  }

  public async setupPocketBase(_settings?: AppSettings) {
    if (this.access !== 'leader') return;
    if (this.isPocketBaseSubscribed) {
      try {
        await pb.collection(SIP_DATABASE_TABLE).unsubscribe('*');
      } catch (unsubErr) {
        console.warn('PocketBase unsubscribe error:', unsubErr);
      }
      this.isPocketBaseSubscribed = false;
    }

    try {
      const handleRealtimeRecord = (e: any) => {
        if (!e || e.action === 'delete') return;
        const record = e.record;
        if (!record) return;

        if (record.id === SIP_LIVE_ROW_ID && record.payload) {
          if (
            !this.isSyncingLiveOverlay &&
            !Boolean(localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)) &&
            Date.now() - this.lastLocalMutationAt >= 1200
          ) {
            this.applyLiveOverlay(record.payload as SipLiveStateOverlay, record.updated, true);
          }
          // Sonst NICHT als bekannt markieren: Der nächste Abgleich holt den Stand nach.
        } else if ((!record.id || record.id === SIP_DB_ROW_ID) && record.payload) {
          if (
            !this.isSyncingToSupabase &&
            !this.isSyncingLiveOverlay &&
            !this.hasUnsavedFullChanges() &&
            !localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY) &&
            Date.now() - this.lastLocalMutationAt >= 2000
          ) {
            if (record.updated) {
              this.lastKnownSessionServerUpdated = record.updated;
            }
            let sessionPayload = record.payload as SipSession;
            if (
              this.latestLiveOverlay &&
              (this.latestLiveOverlay.sessionId
                ? this.latestLiveOverlay.sessionId === sessionPayload.id
                : parsePbTimestamp(this.latestLiveOverlay.updatedAt) >=
                  parsePbTimestamp(sessionPayload.updatedAt))
            ) {
              sessionPayload = this.mergeOverlayIntoSession(sessionPayload, this.latestLiveOverlay);
            }
            // Immer übernehmen: Ein Import darf nicht wegen eines jüngeren eigenen Klicks fehlen
            this.setAppState(sessionPayload, true);
          }
        }
      };

      await pb.collection(SIP_DATABASE_TABLE).subscribe('*', handleRealtimeRecord);
      this.isPocketBaseSubscribed = true;
      console.log(`[SiP Realtime] Connected to PocketBase collection: ${SIP_DATABASE_TABLE}`);
    } catch (err) {
      console.warn('PocketBase Realtime setup error:', err);
    }
  }

  public setupSupabase(settings: AppSettings) {
    return this.setupPocketBase(settings);
  }

  public getSession(): SipSession {
    return this.currentSession;
  }

  public subscribe(cb: (session: SipSession) => void): () => void {
    this.listeners.add(cb);
    cb(this.currentSession);
    return () => this.listeners.delete(cb);
  }

  public onNotification(cb: (notif: SipNotification) => void): () => void {
    this.notificationListeners.add(cb);
    return () => this.notificationListeners.delete(cb);
  }

  public onBlurPopup(cb: (antrag: SipAntrag) => void): () => void {
    this.activeBlurPopupListeners.add(cb);
    return () => this.activeBlurPopupListeners.delete(cb);
  }

  public onDirectMessagePopup(cb: (msg: SipDirectMessage) => void): () => void {
    this.directMessagePopupListeners.add(cb);
    return () => this.directMessagePopupListeners.delete(cb);
  }

  private saveToStorage() {
    try {
      const overlay = this.buildLiveOverlay(this.currentSession);
      this.latestLiveOverlay = overlay;
      this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
    } catch (overlayErr) {
      try {
        localStorage.removeItem('sip_archived_sessions_v1');
        const overlay = this.buildLiveOverlay(this.currentSession);
        this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
      } catch (e) {}
    }

    try {
      this.storeLocal(SIP_STORAGE_KEY, JSON.stringify(this.currentSession));
    } catch (err: any) {
      try {
        localStorage.removeItem('sip_archived_sessions_v1');
        this.storeLocal(SIP_STORAGE_KEY, JSON.stringify(this.currentSession));
      } catch (retryErr) {}
    }
  }

  private notify() {
    const snapshot: SipSession = { ...this.currentSession };
    this.listeners.forEach((cb) => {
      try {
        cb(snapshot);
      } catch (err) {
        console.error('Error in session listener:', err);
      }
    });
    this.saveToStorage();
  }

  private triggerNotification(notif: SipNotification) {
    const sig = notif.id || `${notif.type}_${notif.title}_${notif.message}`;
    const now = Date.now();
    const lastTriggered = this.recentNotificationSignatures.get(sig);
    if (lastTriggered && now - lastTriggered < 8000) {
      return;
    }
    this.recentNotificationSignatures.set(sig, now);

    if (this.recentNotificationSignatures.size > 100) {
      this.recentNotificationSignatures.forEach((time, k) => {
        if (now - time > 30000) this.recentNotificationSignatures.delete(k);
      });
    }

    this.notificationListeners.forEach((cb) => {
      try {
        cb(notif);
      } catch (err) {
        console.error('Error in notification listener:', err);
      }
    });
  }

  private triggerBlurPopup(antrag: SipAntrag) {
    this.activeBlurPopupListeners.forEach((cb) => {
      try {
        cb(antrag);
      } catch (err) {
        console.error('Error in blur popup listener:', err);
      }
    });
  }

  private triggerDirectMessagePopup(msg: SipDirectMessage) {
    this.directMessagePopupListeners.forEach((cb) => {
      try {
        cb(msg);
      } catch (err) {
        console.error('Error in direct message popup listener:', err);
      }
    });
  }

  private broadcastMessage(msg: SipRealtimeMessage, _settings?: AppSettings) {
    if (this.access !== 'leader') return;
    if (this.localChannel) {
      try {
        this.localChannel.postMessage(msg);
      } catch (err: any) {
        const errorMsg = err.message || 'Unknown error';
        void errorMsg;
      }
    }
  }

  private handleIncomingMessage(msg: SipRealtimeMessage) {
    if (this.access !== 'leader' || !this.isDataOwner()) return;
    if (!msg || !msg.type) return;

    switch (msg.type) {
      case 'STATE_SYNC':
        if (
          msg.session &&
          (!this.currentSession ||
            parsePbTimestamp(msg.session.updatedAt) >
              parsePbTimestamp(this.currentSession.updatedAt))
        ) {
          this.applyCloudSession(msg.session, false);
        }
        break;

      case 'NEW_ACTIVE_ANTRAG': {
        const targetAntrag =
          this.currentSession.antraege.find((a) => a.id === msg.antragId) || msg.antrag;
        const ts = msg.updatedAt || this.nextTimestamp();

        this.currentSession = {
          ...this.currentSession,
          activeAntragId: msg.antragId,
          voteRecommendation: {
            type: 'KEINE',
            note: '',
            updatedAt: ts,
            updatedBy: 'Strategieführung',
            isPublished: false,
          },
          antraege: this.currentSession.antraege.map((a) => ({
            ...a,
            isActive: a.id === msg.antragId,
          })),
          updatedAt: ts,
        };
        this.notify();
        this.triggerBlurPopup(targetAntrag);
        const activeNotif: SipNotification = {
          id: `notif_${Date.now()}`,
          title: 'Neuer Antrag aufgerufen!',
          message: `${targetAntrag.title} wird jetzt im Parlament verhandelt.`,
          type: 'motion',
          timestamp: new Date().toISOString(),
          antragId: msg.antragId,
        };
        this.triggerNotification(activeNotif);
        break;
      }

      case 'VOTE_REC_CHANGED': {
        const ts = msg.updatedAt || msg.recommendation.updatedAt || this.nextTimestamp();
        this.currentSession = {
          ...this.currentSession,
          voteRecommendation: msg.recommendation,
          updatedAt: ts,
        };
        this.notify();
        const voteNotif: SipNotification = {
          id: `notif_${Date.now()}`,
          title: `Abstimmungsempfehlung: ${msg.recommendation.type}`,
          message:
            msg.recommendation.note || 'Die Strategieführung hat die Empfehlung aktualisiert.',
          type: 'vote',
          timestamp: new Date().toISOString(),
        };
        this.triggerNotification(voteNotif);
        break;
      }

      case 'ANTRAG_CLAIMED': {
        const ts = msg.claimedAt || this.nextTimestamp();
        this.currentSession = {
          ...this.currentSession,
          antraege: this.currentSession.antraege.map((a) =>
            a.id === msg.antragId ? { ...a, claimedBy: msg.claimedBy, claimedAt: ts } : a,
          ),
          updatedAt: ts,
        };
        this.notify();
        const claimNotif: SipNotification = {
          id: `notif_${Date.now()}`,
          title: 'Antrag geclaimt',
          message: `${msg.claimedBy} hat „${msg.antragTitle}“ geclaimt.`,
          type: 'claim',
          timestamp: new Date().toISOString(),
          antragId: msg.antragId,
        };
        this.triggerNotification(claimNotif);
        break;
      }

      case 'ANTRAG_UNCLAIMED': {
        const ts = msg.updatedAt || this.nextTimestamp();
        this.currentSession = {
          ...this.currentSession,
          antraege: this.currentSession.antraege.map((a) =>
            a.id === msg.antragId ? { ...a, claimedBy: null, claimedAt: null } : a,
          ),
          updatedAt: ts,
        };
        this.notify();
        break;
      }

      case 'ANTRAG_SUBMITTED': {
        const exists = this.currentSession.antraege.some((a) => a.id === msg.antrag.id);
        if (!exists) {
          const ts = msg.updatedAt || msg.antrag.createdAt || this.nextTimestamp();
          this.currentSession = {
            ...this.currentSession,
            antraege: [msg.antrag, ...this.currentSession.antraege],
            updatedAt: ts,
          };
          this.notify();
          const submitNotif: SipNotification = {
            id: `notif_${Date.now()}`,
            title: 'Neuer Antrag eingereicht',
            message: `${msg.antrag.author} hat einen neuen Antrag eingereicht.`,
            type: 'motion',
            timestamp: new Date().toISOString(),
          };
          this.triggerNotification(submitNotif);
        }
        break;
      }

      case 'ANTRAG_APPROVED': {
        const ts = msg.updatedAt || this.nextTimestamp();
        this.currentSession = {
          ...this.currentSession,
          antraege: this.currentSession.antraege.map((a) =>
            a.id === msg.antrag.id ? msg.antrag : a,
          ),
          updatedAt: ts,
        };
        this.notify();
        break;
      }

      case 'ANTRAG_DECIDED': {
        const updatedAt = this.nextTimestamp();
        this.currentSession = {
          ...this.currentSession,
          antraege: this.currentSession.antraege.map((a) =>
            a.id === msg.antragId
              ? {
                  ...a,
                  plenumResult: msg.decision,
                  plenumResultAt: msg.decidedAt,
                }
              : a,
          ),
          updatedAt,
        };
        this.notify();
        break;
      }

      case 'MEME_ADDED': {
        const exists = this.currentSession.memes.some((m) => m.id === msg.meme.id);
        if (!exists) {
          const ts = msg.updatedAt || msg.meme.createdAt || this.nextTimestamp();
          this.currentSession = {
            ...this.currentSession,
            memes: [msg.meme, ...this.currentSession.memes],
            updatedAt: ts,
          };
          this.notify();
        }
        break;
      }

      case 'DIRECT_MESSAGE_PUBLISHED': {
        const ts = msg.updatedAt || msg.message.publishedAt || this.nextTimestamp();
        this.currentSession = {
          ...this.currentSession,
          directMessages: msg.directMessages,
          activeDirectMessage: msg.message,
          updatedAt: ts,
        };
        this.notify();
        this.triggerDirectMessagePopup(msg.message);
        const dmNotif: SipNotification = {
          id: `dm_${msg.message.id}_${msg.message.publishedAt || Date.now()}`,
          title: `${msg.message.title || 'Direktnachricht der Strategieführung'}`,
          message: msg.message.content,
          type: 'system',
          timestamp: new Date().toISOString(),
        };
        this.triggerNotification(dmNotif);
        break;
      }

      case 'DIRECT_MESSAGE_UPDATED': {
        const ts = msg.updatedAt || this.nextTimestamp();
        this.currentSession = {
          ...this.currentSession,
          directMessages: msg.directMessages,
          activeDirectMessage: msg.activeDirectMessage,
          updatedAt: ts,
        };
        this.notify();
        break;
      }
    }
  }

  public async saveDirectMessageDraft(
    data: {
      id?: string;
      title: string;
      content: string;
      author: string;
      createdBy?: string;
      priority: DirectMessagePriority;
    },
    settings?: AppSettings,
  ): Promise<SipDirectMessage> {
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const existingList = this.currentSession.directMessages || [];

    let savedMsg: SipDirectMessage;
    let nextList: SipDirectMessage[];

    if (data.id && existingList.some((m) => m.id === data.id)) {
      const prev = existingList.find((m) => m.id === data.id)!;
      savedMsg = {
        ...prev,
        title: data.title.trim() || 'Wichtige Mitteilung der Strategieführung',
        content: data.content.trim(),
        author: data.author,
        createdBy: prev.createdBy || data.createdBy || data.author,
        priority: data.priority,
        status: 'draft',
        updatedAt: ts,
      };
      nextList = existingList.map((m) => (m.id === data.id ? savedMsg : m));
    } else {
      savedMsg = {
        id: `dm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: data.title.trim() || 'Wichtige Mitteilung der Strategieführung',
        content: data.content.trim(),
        author: data.author,
        createdBy: data.createdBy || data.author,
        priority: data.priority,
        status: 'draft',
        createdAt: ts,
        updatedAt: ts,
        publishedAt: null,
      };
      nextList = [savedMsg, ...existingList];
    }

    this.logActivity({
      action: 'DIRECT_MESSAGE_DRAFTED',
      performedBy: data.author,
      details: `Direktnachricht als Entwurf gespeichert: „${savedMsg.title}“`,
    });

    this.currentSession = {
      ...this.currentSession,
      directMessages: nextList,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    this.broadcastMessage(
      {
        type: 'DIRECT_MESSAGE_UPDATED',
        directMessages: nextList,
        activeDirectMessage: this.currentSession.activeDirectMessage || null,
        updatedAt: ts,
      },
      settings,
    );

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
    return savedMsg;
  }

  public async publishDirectMessage(
    data: {
      id?: string;
      title: string;
      content: string;
      author: string;
      createdBy?: string;
      publishedBy?: string;
      priority: DirectMessagePriority;
    },
    settings?: AppSettings,
  ): Promise<SipDirectMessage> {
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const existingList = this.currentSession.directMessages || [];

    let publishedMsg: SipDirectMessage;
    let nextList: SipDirectMessage[];

    if (data.id && existingList.some((m) => m.id === data.id)) {
      const prev = existingList.find((m) => m.id === data.id)!;
      publishedMsg = {
        ...prev,
        title: data.title.trim() || 'Wichtige Mitteilung der Strategieführung',
        content: data.content.trim(),
        author: data.author,
        createdBy: prev.createdBy || data.createdBy || data.author,
        publishedBy: data.publishedBy || data.createdBy || data.author,
        priority: data.priority,
        status: 'published',
        updatedAt: ts,
        publishedAt: ts,
      };
      nextList = existingList.map((m) => (m.id === data.id ? publishedMsg : m));
    } else {
      publishedMsg = {
        id: `dm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: data.title.trim() || 'Wichtige Mitteilung der Strategieführung',
        content: data.content.trim(),
        author: data.author,
        createdBy: data.createdBy || data.author,
        publishedBy: data.publishedBy || data.createdBy || data.author,
        priority: data.priority,
        status: 'published',
        createdAt: ts,
        updatedAt: ts,
        publishedAt: ts,
      };
      nextList = [publishedMsg, ...existingList];
    }

    // Dem erstellenden/veröffentlichenden User soll das Overlay-Fenster NICHT angezeigt werden:
    // Markiere die Nachricht vorab lokal als geschlossen, bevor this.notify() aufgerufen wird.
    try {
      const raw = localStorage.getItem('sip_dismissed_direct_messages_v1');
      const set = new Set<string>(raw ? JSON.parse(raw) : []);
      set.add(`${publishedMsg.id}_${publishedMsg.publishedAt || publishedMsg.updatedAt}`);
      localStorage.setItem(
        'sip_dismissed_direct_messages_v1',
        JSON.stringify(Array.from(set).slice(-50)),
      );
    } catch (e) {}

    this.logActivity({
      action: 'DIRECT_MESSAGE_SENT',
      performedBy: data.author,
      details: `Direktnachricht an alle Geräte gesendet: „${publishedMsg.title}“`,
    });

    this.currentSession = {
      ...this.currentSession,
      directMessages: nextList,
      activeDirectMessage: publishedMsg,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    this.broadcastMessage(
      {
        type: 'DIRECT_MESSAGE_PUBLISHED',
        message: publishedMsg,
        directMessages: nextList,
        updatedAt: ts,
      },
      settings,
    );

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
    return publishedMsg;
  }

  public async publishExistingDirectMessage(
    messageId: string,
    author: string,
    settings?: AppSettings,
    publishedBy?: string,
  ): Promise<SipDirectMessage | null> {
    const existing = (this.currentSession.directMessages || []).find((m) => m.id === messageId);
    if (!existing) return null;
    return this.publishDirectMessage(
      {
        id: existing.id,
        title: existing.title,
        content: existing.content,
        author: author || existing.author,
        createdBy: existing.createdBy || existing.author,
        publishedBy: publishedBy || author || existing.author,
        priority: existing.priority,
      },
      settings,
    );
  }

  public async deleteDirectMessage(messageId: string, settings?: AppSettings): Promise<void> {
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const nextList = (this.currentSession.directMessages || []).filter((m) => m.id !== messageId);
    const nextActive =
      this.currentSession.activeDirectMessage?.id === messageId
        ? null
        : this.currentSession.activeDirectMessage || null;

    this.currentSession = {
      ...this.currentSession,
      directMessages: nextList,
      activeDirectMessage: nextActive,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    this.broadcastMessage(
      {
        type: 'DIRECT_MESSAGE_UPDATED',
        directMessages: nextList,
        activeDirectMessage: nextActive,
        updatedAt: ts,
      },
      settings,
    );

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async clearActiveDirectMessage(settings?: AppSettings): Promise<void> {
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    this.currentSession = {
      ...this.currentSession,
      activeDirectMessage: null,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    this.broadcastMessage(
      {
        type: 'DIRECT_MESSAGE_UPDATED',
        directMessages: this.currentSession.directMessages || [],
        activeDirectMessage: null,
        updatedAt: ts,
      },
      settings,
    );

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public logActivity(entry: Omit<SipActivityLogEntry, 'id' | 'timestamp'>) {
    const fullEntry: SipActivityLogEntry = {
      ...entry,
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    const currentLogs = this.currentSession.activityLog || [];
    this.currentSession = {
      ...this.currentSession,
      activityLog: [fullEntry, ...currentLogs].slice(0, 500),
    };
  }

  public async activateAntrag(antragId: string, settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    const antrag = this.currentSession.antraege.find((a) => a.id === antragId);
    if (!antrag) return;

    this.logActivity({
      action: 'ANTRAG_ACTIVATED',
      antragId,
      antragTitle: antrag.title,
      performedBy: 'Strategieführung',
      details: `Antrag „${antrag.title}“ im Plenum aufgerufen`,
    });

    const ts = this.nextTimestamp();
    this.currentSession = {
      ...this.currentSession,
      activeAntragId: antragId,
      voteRecommendation: {
        type: 'KEINE',
        note: '',
        updatedAt: ts,
        updatedBy: 'Strategieführung',
        isPublished: false,
      },
      antraege: this.currentSession.antraege.map((a) => {
        if (a.type === 'ENDE_DEBATTE' || a.type === 'ENDE_REDNER') {
          return {
            ...a,
            isActive: false,
            claimedBy: null,
            claimedAt: null,
            ...(isUnassignedSubMotion(a) ? { parentAntragId: antragId } : {}),
          };
        }
        // In der Pause vorbereitete Nebenanträge/Wortmeldungen dem jetzt aufgerufenen Antrag zuordnen,
        // sonst erscheinen sie nach der Freigabe nirgends in der Debatte.
        if (isUnassignedSubMotion(a)) {
          return {
            ...a,
            parentAntragId: antragId,
            isActive: false,
          };
        }
        return {
          ...a,
          isActive: a.id === antragId,
        };
      }),
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'NEW_ACTIVE_ANTRAG',
      antragId,
      antrag,
    };
    this.broadcastMessage(msg, settings);

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  /** Mit expectedAntragId wird nur geschlossen, wenn genau dieser Antrag noch aufgerufen ist. */
  public async clearActiveAntrag(settings?: AppSettings, expectedAntragId?: string) {
    if (expectedAntragId) {
      const activeId =
        this.currentSession.activeAntragId ||
        this.currentSession.antraege.find((a) => a.isActive)?.id;
      if (activeId !== expectedAntragId) return;
    }
    this.lastLocalMutationAt = Date.now();
    this.logActivity({
      action: 'ANTRAG_CLEARED',
      performedBy: 'Strategieführung',
      details: 'Aufruf im Plenum beendet (Pause)',
    });

    const ts = this.nextTimestamp();
    this.currentSession = {
      ...this.currentSession,
      activeAntragId: null,
      voteRecommendation: {
        type: 'KEINE',
        note: '',
        updatedAt: ts,
        updatedBy: 'Strategieführung',
        isPublished: false,
      },
      antraege: this.currentSession.antraege.map((a) => ({
        ...a,
        isActive: false,
      })),
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async decideAntrag(
    antragId: string,
    decision: 'ANGENOMMEN' | 'ABGELEHNT',
    settings?: AppSettings,
  ) {
    this.lastLocalMutationAt = Date.now();
    const updatedAt = this.nextTimestamp();
    const antrag = this.currentSession.antraege.find((a) => a.id === antragId);

    this.logActivity({
      action: 'ANTRAG_DECIDED',
      antragId,
      antragTitle: antrag?.title || antragId,
      performedBy: 'Strategieführung',
      details: `Antrag „${antrag?.title || antragId}“ wurde als ${decision} markiert.`,
    });

    this.currentSession = {
      ...this.currentSession,
      antraege: this.currentSession.antraege.map((a) =>
        a.id === antragId ? { ...a, plenumResult: decision, plenumResultAt: null } : a,
      ),
      updatedAt,
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'ANTRAG_DECIDED',
      antragId,
      decision,
      decidedAt: null,
    };
    this.broadcastMessage(msg, settings);

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  /** Nimmt eine versehentlich gesetzte Entscheidung zurück, solange der Antrag noch nicht geschlossen wird. */
  public async undoDecision(antragId: string, performedBy?: string, settings?: AppSettings) {
    const target = this.currentSession.antraege.find((a) => a.id === antragId);
    if (!target?.plenumResult || target.plenumResultAt) return;

    this.lastLocalMutationAt = Date.now();
    const updatedAt = this.nextTimestamp();

    this.logActivity({
      action: 'ANTRAG_DECIDED',
      antragId,
      antragTitle: target.title,
      performedBy: performedBy || 'Strategieführung',
      details: `Entscheidung „${target.plenumResult}“ für „${target.title}“ zurückgenommen.`,
    });

    this.currentSession = {
      ...this.currentSession,
      antraege: this.currentSession.antraege.map((a) =>
        a.id === antragId ? { ...a, plenumResult: null, plenumResultAt: null } : a,
      ),
      updatedAt,
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async startAntragCloseTimer(antragId: string, settings?: AppSettings): Promise<void> {
    this.lastLocalMutationAt = Date.now();
    const target = this.currentSession.antraege.find((a) => a.id === antragId);
    if (!target?.plenumResult) return;

    const startedAt = this.nextTimestamp();
    this.currentSession = {
      ...this.currentSession,
      antraege: this.currentSession.antraege.map((a) =>
        a.id === antragId ? { ...a, plenumResultAt: startedAt } : a,
      ),
      updatedAt: startedAt,
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async setVoteRecommendation(
    rec: Omit<VoteRecommendation, 'updatedAt'>,
    settings?: AppSettings,
  ) {
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const fullRec: VoteRecommendation = {
      ...rec,
      isPublished: rec.isPublished ?? true,
      updatedAt: ts,
    };

    this.logActivity({
      action: 'VOTE_REC_SET',
      performedBy: fullRec.updatedBy || 'Strategieführung',
      details: `Offizielle Abstimmungsempfehlung geändert: ${fullRec.type}${fullRec.note ? ` (${fullRec.note})` : ''}`,
    });

    this.currentSession = {
      ...this.currentSession,
      voteRecommendation: fullRec,
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    if (fullRec.isPublished && fullRec.type !== 'KEINE') {
      this.triggerNotification({
        id: `notif_${Date.now()}`,
        title: 'Offizielle Abstimmungsempfehlung!',
        message: `Empfehlung: ${fullRec.type}${fullRec.note ? ` – ${fullRec.note}` : ''}`,
        type: 'vote',
        timestamp: ts,
      });
    }

    const msg: SipRealtimeMessage = {
      type: 'VOTE_REC_CHANGED',
      recommendation: fullRec,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async claimAntrag(antragId: string, memberName: string, settings?: AppSettings) {
    if (this.access !== 'leader') return this.tryParticipantAction({ type: 'claim', antragId });
    this.lastLocalMutationAt = Date.now();
    const target = this.currentSession.antraege.find((a) => a.id === antragId);
    if (!target) return;

    this.logActivity({
      action: 'ANTRAG_CLAIMED',
      antragId,
      antragTitle: target.title,
      performedBy: memberName,
      details: `${memberName} hat geclaimt: „${target.title}“`,
    });

    const claimedAt = this.nextTimestamp();
    this.currentSession = {
      ...this.currentSession,
      antraege: this.currentSession.antraege.map((a) =>
        a.id === antragId ? { ...a, claimedBy: memberName, claimedAt } : a,
      ),
      updatedAt: claimedAt,
    };
    this.saveToStorage();
    this.notify();

    this.triggerNotification({
      id: `notif_${Date.now()}`,
      title: 'Antrag geclaimt',
      message: `${memberName} hat „${target.title}“ geclaimt.`,
      type: 'claim',
      timestamp: claimedAt,
      antragId,
    });

    const msg: SipRealtimeMessage = {
      type: 'ANTRAG_CLAIMED',
      antragId,
      antragTitle: target.title,
      claimedBy: memberName,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async unclaimAntrag(antragId: string, memberName: string, settings?: AppSettings) {
    if (this.access !== 'leader') return this.tryParticipantAction({ type: 'unclaim', antragId });
    this.lastLocalMutationAt = Date.now();
    const target = this.currentSession.antraege.find((a) => a.id === antragId);
    if (!target) return;

    this.logActivity({
      action: 'ANTRAG_UNCLAIMED',
      antragId,
      antragTitle: target.title,
      performedBy: memberName,
      details: `${memberName} hat Claim abgegeben: „${target.title}“`,
    });

    this.currentSession = {
      ...this.currentSession,
      antraege: this.currentSession.antraege.map((a) =>
        a.id === antragId ? { ...a, claimedBy: null, claimedAt: null } : a,
      ),
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'ANTRAG_UNCLAIMED',
      antragId,
      antragTitle: target.title,
      unclaimedBy: memberName,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public submitCustomAntrag(
    antragData: Omit<SipAntrag, 'id' | 'isPreFab' | 'status' | 'createdAt'>,
    settings?: AppSettings,
  ): SipAntrag {
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const newAntrag: SipAntrag = {
      ...antragData,
      id: `antrag_custom_${Date.now()}`,
      isPreFab: false,
      status: 'pending_approval',
      createdAt: ts,
      claimedBy: antragData.claimedBy !== undefined ? antragData.claimedBy : antragData.author,
      claimedAt: antragData.claimedBy !== undefined ? (antragData.claimedBy ? ts : null) : ts,
    };

    this.logActivity({
      action: 'ANTRAG_SUBMITTED',
      antragId: newAntrag.id,
      antragTitle: newAntrag.title,
      performedBy: antragData.author,
      details: `${antragData.author} hat [${newAntrag.type}] eingereicht: „${newAntrag.title}“`,
    });

    this.currentSession = {
      ...this.currentSession,
      antraege: [newAntrag, ...this.currentSession.antraege],
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'ANTRAG_SUBMITTED',
      antrag: newAntrag,
    };
    this.broadcastMessage(msg, settings);
    void this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );

    return newAntrag;
  }

  public async updateOrApproveAntrag(
    antragId: string,
    updates: Partial<SipAntrag>,
    settings?: AppSettings,
  ) {
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    let updatedObj: SipAntrag | null = null;
    this.currentSession = {
      ...this.currentSession,
      antraege: this.currentSession.antraege.map((a) => {
        if (a.id === antragId) {
          // Nebenantrag ohne Hauptantrag beim Freigeben dem aktuell aufgerufenen Antrag zuordnen
          const activeId = this.currentSession.activeAntragId;
          if (
            updates.status === 'approved' &&
            updates.parentAntragId === undefined &&
            activeId &&
            activeId !== a.id &&
            isUnassignedSubMotion(a)
          ) {
            updates = { ...updates, parentAntragId: activeId };
          }
          const isEdited =
            updates.title !== undefined ||
            updates.content !== undefined ||
            updates.author !== undefined ||
            updates.type !== undefined ||
            updates.lineOrParagraph !== undefined ||
            Boolean(a.isEditedByAdmin);
          updatedObj = {
            ...a,
            ...updates,
            isEditedByAdmin: isEdited,
            updatedAt: ts,
          } as SipAntrag;
          return updatedObj;
        }
        return a;
      }),
      updatedAt: ts,
    };

    if (updatedObj) {
      const actAction =
        updates.status === 'approved'
          ? 'ANTRAG_APPROVED'
          : updates.status === 'rejected'
            ? 'ANTRAG_REJECTED'
            : 'ANTRAG_EDITED';
      const actDetail =
        updates.status === 'approved'
          ? `Antrag „${(updatedObj as SipAntrag).title}“ bestätigt & freigegeben`
          : updates.status === 'rejected'
            ? `Antrag „${(updatedObj as SipAntrag).title}“ abgelehnt`
            : `Antrag „${(updatedObj as SipAntrag).title}“ redaktionell bearbeitet`;

      this.logActivity({
        action: actAction,
        antragId,
        antragTitle: (updatedObj as SipAntrag).title,
        performedBy: 'Strategieführung',
        details: actDetail,
      });
    }

    this.saveToStorage();
    this.notify();

    if (updatedObj) {
      const msg: SipRealtimeMessage = {
        type: 'ANTRAG_APPROVED',
        antrag: updatedObj,
      };
      this.broadcastMessage(msg, settings);
    }
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async deleteAntrag(antragId: string, settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    this.deletedAntragIds.add(antragId);
    const target = this.currentSession.antraege.find((a) => a.id === antragId);
    if (target) {
      this.logActivity({
        action: 'ANTRAG_DELETED',
        antragId,
        antragTitle: target.title,
        performedBy: 'Strategieführung',
        details: `Antrag „${target.title}“ gelöscht`,
      });
    }

    this.currentSession = {
      ...this.currentSession,
      antraege: this.currentSession.antraege.filter((a) => a.id !== antragId),
      activeAntragId:
        this.currentSession.activeAntragId === antragId ? null : this.currentSession.activeAntragId,
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async archiveAndClearCurrentSession(settings?: AppSettings): Promise<void> {
    const oldSession = { ...this.currentSession };
    // Zuerst archivieren. Schlägt das fehl, bleibt die Sitzung unverändert.
    await archiveCurrentSession(
      oldSession,
      'Strategieführung',
      settings || this.cachedSettings || undefined,
    );

    this.lastLocalMutationAt = Date.now();
    this.fullChangeCount++;
    this.deletedAntragIds.clear();
    this.latestLiveOverlay = null;

    const ts = this.nextTimestamp();
    this.currentSession = {
      id: `session_${Date.now()}`,
      title: `${oldSession.title} (Archiviert)`,
      driveFolderUrl: '',
      strategyNotes: '',
      activeAntragId: null,
      voteRecommendation: {
        type: 'KEINE',
        note: '',
        updatedAt: ts,
        updatedBy: 'Strategieführung',
        isPublished: false,
      },
      antraege: [],
      memes: [],
      activityLog: [
        {
          id: `act_${Date.now()}`,
          timestamp: ts,
          performedBy: 'Strategieführung',
          action: 'SESSION_ARCHIVED',
          details: `Sitzung „${oldSession.title}“ wurde archiviert. Alle Kategorien wurden für das Plenum geleert.`,
        },
      ],
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const stateSyncMsg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(stateSyncMsg, settings);

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async startNewSession(
    options: {
      id?: string;
      title: string;
      driveFolderUrl?: string;
      skipArchive?: boolean;
      antraege?: SipAntrag[];
      strategyNotes?: string;
      uploadedDocuments?: SipUploadedDocument[];
    },
    settings?: AppSettings,
  ): Promise<void> {
    const oldSession = { ...this.currentSession };
    // Zuerst archivieren. Schlägt das fehl, bleibt die alte Sitzung unverändert.
    if (
      !options.skipArchive &&
      (oldSession.antraege.length > 0 || (oldSession.activityLog || []).length > 1)
    ) {
      await archiveCurrentSession(
        oldSession,
        'Strategieführung',
        settings || this.cachedSettings || undefined,
      );
    }

    this.lastLocalMutationAt = Date.now();
    this.fullChangeCount++;
    this.deletedAntragIds.clear();
    this.latestLiveOverlay = null;

    const initialAntraege = (options.antraege || []).map((a) => ({
      ...a,
      isPreFab: false,
    }));
    const hauptCount = initialAntraege.filter((a) => a.type === 'HAUPTANTRAG').length;
    const subCount = initialAntraege.filter((a) => a.type !== 'HAUPTANTRAG').length;
    const ts = this.nextTimestamp();

    this.currentSession = {
      id: options.id || `session_${Date.now()}`,
      title: options.title.trim() || 'Neues Schüler:innenparlament (SiP)',
      driveFolderUrl: (options.driveFolderUrl || '').trim(),
      strategyNotes: options.strategyNotes || '',
      activeAntragId: null,
      voteRecommendation: {
        type: 'KEINE',
        note: '',
        updatedAt: ts,
        updatedBy: 'Strategieführung',
        isPublished: false,
      },
      antraege: initialAntraege,
      uploadedDocuments: options.uploadedDocuments || [],
      memes: [],
      activityLog: [
        {
          id: `act_${Date.now()}`,
          timestamp: ts,
          performedBy: 'Strategieführung',
          action: 'SESSION_ARCHIVED',
          details: `Neues SiP „${options.title.trim()}“ gestartet.${
            initialAntraege.length > 0
              ? ` Automatischer Import: ${hauptCount} Hauptanträge und ${subCount} Nebenanträge synchronisiert.`
              : ' Kategorien geleert.'
          } Drive-Ordner: ${options.driveFolderUrl?.trim() || 'noch keiner hinterlegt'}.${
            (options.uploadedDocuments || []).length > 0
              ? ` ${(options.uploadedDocuments || []).length} Dokumente lokal ins Backend hochgeladen.`
              : ''
          }`,
        },
      ],
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const stateSyncMsg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(stateSyncMsg, settings);

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async importCombinedAntraegeAndStrategy(
    antraege: SipAntrag[],
    strategyNotes?: string,
    settings?: AppSettings,
  ): Promise<void> {
    this.lastLocalMutationAt = Date.now();
    this.fullChangeCount++;
    this.deletedAntragIds.clear();
    const normalizedInput = antraege.map((a) => ({ ...a, isPreFab: false }));
    const hauptantraege = normalizedInput.filter((a) => a.type === 'HAUPTANTRAG');
    const nebenantraege = normalizedInput.filter((a) => a.type !== 'HAUPTANTRAG');
    const hauptCount = hauptantraege.length;
    const subCount = nebenantraege.length;
    // Ersetzt der Import alle Anträge, gelten auch die alten Claims und Ergebnisse nicht mehr
    if (hauptCount > 0) this.latestLiveOverlay = null;

    const finalMotions =
      hauptCount > 0
        ? [...hauptantraege, ...nebenantraege]
        : [...this.currentSession.antraege, ...normalizedInput];

    if (hauptCount > 0) {
      console.log(
        'FINAL MERGE: Hauptanträge:',
        hauptantraege.length,
        'Nebenanträge:',
        nebenantraege.length,
        'Gesamt:',
        finalMotions.length,
      );
    }

    const ts = this.nextTimestamp();
    this.currentSession = {
      ...this.currentSession,
      id:
        this.currentSession.id === 'currentsession0'
          ? `session_${Date.now()}`
          : this.currentSession.id,
      antraege: finalMotions,
      strategyNotes: strategyNotes
        ? this.currentSession.strategyNotes && hauptCount === 0
          ? `${this.currentSession.strategyNotes}\n\n${strategyNotes}`
          : strategyNotes
        : this.currentSession.strategyNotes,
      activityLog: [
        {
          id: `act_${Date.now()}`,
          timestamp: ts,
          performedBy: 'Strategieführung',
          action: 'ANTRAG_IMPORTED',
          details: `Automatischer SiP-Import: ${hauptCount} Hauptanträge und ${subCount} Nebenanträge erfolgreich synchronisiert.`,
        },
        ...(this.currentSession.activityLog || []),
      ],
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const stateSyncMsg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(stateSyncMsg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async deleteMeme(memeId: string, settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      memes: this.currentSession.memes.filter((m) => m.id !== memeId),
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async importAntraege(newAntraege: SipAntrag[], settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    this.deletedAntragIds.clear();
    const normalizedInput = newAntraege.map((a) => ({ ...a, isPreFab: false }));
    const hauptantraege = normalizedInput.filter((a) => a.type === 'HAUPTANTRAG');
    const nebenantraege = normalizedInput.filter((a) => a.type !== 'HAUPTANTRAG');
    if (hauptantraege.length > 0) this.latestLiveOverlay = null;

    const finalMotions =
      hauptantraege.length > 0
        ? [...hauptantraege, ...nebenantraege]
        : [...normalizedInput, ...this.currentSession.antraege];

    if (hauptantraege.length > 0) {
      console.log(
        'FINAL MERGE: Hauptanträge:',
        hauptantraege.length,
        'Nebenanträge:',
        nebenantraege.length,
        'Gesamt:',
        finalMotions.length,
      );
    }

    this.currentSession = {
      ...this.currentSession,
      id:
        this.currentSession.id === 'currentsession0'
          ? `session_${Date.now()}`
          : this.currentSession.id,
      antraege: finalMotions,
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async updateStrategyNotes(notes: string, settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      strategyNotes: notes,
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async updateSessionMetadata(
    metadata: { title?: string; driveFolderUrl?: string },
    settings?: AppSettings,
  ) {
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      ...metadata,
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async updateUploadedDocuments(docs: SipUploadedDocument[], settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      uploadedDocuments: docs,
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async ensureDocumentsLoaded(
    sessionId?: string,
    settings?: AppSettings,
  ): Promise<SipUploadedDocument[]> {
    if (this.access !== 'leader') return [];
    const targetSessionId = sessionId || this.currentSession.id;
    if (
      this.currentSession.uploadedDocuments &&
      this.currentSession.uploadedDocuments.length > 0 &&
      this.currentSession.uploadedDocuments.some((d) => d.doc_type === 'go')
    ) {
      return this.currentSession.uploadedDocuments;
    }
    const docs = await fetchSipDocuments(targetSessionId);
    const current = this.currentSession.uploadedDocuments || [];
    // Inzwischen kann eine andere Sitzung laufen oder eine GO dazugekommen sein
    if (
      targetSessionId !== this.currentSession.id ||
      current.some((doc) => doc.doc_type === 'go')
    ) {
      return current;
    }
    // Nur speichern, wenn etwas fehlt. Sonst würde jedes Nachladen unnötig die Sitzung speichern.
    if (docs.some((doc) => !current.some((known) => known.id === doc.id))) {
      await this.updateUploadedDocuments(docs, settings);
      return docs;
    }
    return current;
  }

  /** Lädt eine Geschäftsordnung für die laufende Sitzung hoch. Eine ältere Datei bleibt auf dem Server. */
  public async uploadGoDocument(file: File, settings?: AppSettings) {
    if (this.access !== 'leader') throw new Error('Das darf nur die Strategieführung.');
    const sessionId = this.currentSession.id;
    const doc = await uploadSipDocument({ file, docType: 'go', sessionId });
    if (this.currentSession.id !== sessionId) {
      throw new Error(
        'Inzwischen läuft eine andere Sitzung. Bitte lade die Geschäftsordnung dort noch einmal hoch.',
      );
    }
    await this.updateUploadedDocuments(
      [
        { ...doc, doc_type: 'go' },
        ...(this.currentSession.uploadedDocuments || []).filter((d) => d.doc_type !== 'go'),
      ],
      settings,
    );
  }

  public async addMeme(
    memeData: { author: string; imageUrl: string; caption: string },
    settings?: AppSettings,
  ) {
    if (this.access !== 'leader') {
      const { imageUrl, caption } = memeData;
      return this.sendParticipantAction({ type: 'meme', imageUrl, caption });
    }
    this.lastLocalMutationAt = Date.now();
    const ts = this.nextTimestamp();
    const newMeme: SipMeme = {
      id: `meme_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      author: memeData.author,
      imageUrl: memeData.imageUrl,
      caption: memeData.caption,
      createdAt: ts,
      reactions: {},
    };

    this.currentSession = {
      ...this.currentSession,
      memes: [newMeme, ...this.currentSession.memes],
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'MEME_ADDED',
      meme: newMeme,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async toggleMemeReaction(
    memeId: string,
    emoji: string,
    userName: string,
    settings?: AppSettings,
  ) {
    if (this.access !== 'leader') {
      return this.tryParticipantAction({ type: 'reaction', memeId, emoji });
    }
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      memes: this.currentSession.memes.map((meme) => {
        if (meme.id !== memeId) return meme;

        const currentUsers = meme.reactions[emoji] || [];
        const hasReacted = currentUsers.includes(userName);
        const updatedUsers = hasReacted
          ? currentUsers.filter((u) => u !== userName)
          : [...currentUsers, userName];

        const updatedReactions = { ...meme.reactions };
        if (updatedUsers.length > 0) {
          updatedReactions[emoji] = updatedUsers;
        } else {
          delete updatedReactions[emoji];
        }

        return { ...meme, reactions: updatedReactions };
      }),
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.syncSessionToSupabase(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async fetchFromPocketBase(
    _settings?: AppSettings,
    forceOverwrite = false,
  ): Promise<SipSession | null> {
    if (
      this.access !== 'leader' ||
      this.isSyncingToSupabase ||
      this.isSyncingLiveOverlay ||
      (!forceOverwrite && Boolean(localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY))) ||
      (!forceOverwrite && this.hasUnsavedFullChanges()) ||
      (!forceOverwrite && Date.now() - this.lastLocalMutationAt < 2000)
    ) {
      return null;
    }
    if (this.isFetchingSession && !forceOverwrite) {
      return null;
    }

    this.isFetchingSession = true;

    // 1. Lade zuerst das kompakte Live-Overlay (siplivestate000, ~25 KB -> dauert nur ~300ms!)
    try {
      const liveRecord: any = await pb.collection(SIP_DATABASE_TABLE).getOne(SIP_LIVE_ROW_ID, {
        requestKey: null,
        query: { _t: Date.now() },
      });
      if (
        liveRecord &&
        liveRecord.payload &&
        !this.isSyncingLiveOverlay &&
        !Boolean(localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)) &&
        Date.now() - this.lastLocalMutationAt >= 1500
      ) {
        this.applyLiveOverlay(liveRecord.payload as SipLiveStateOverlay, liveRecord.updated, true);
      }
    } catch (liveFetchErr) {
      // Falls siplivestate000 noch nicht existiert, fahren wir mit currentsession0 fort
    }

    // 2. Lade anschließend die vollständige Session (currentsession0)
    const rowId = SIP_DB_ROW_ID;
    let rawRecord: any = null;
    let readError: any = null;

    try {
      rawRecord = await pb.collection(SIP_DATABASE_TABLE).getOne(rowId, {
        requestKey: null,
        query: { _t: Date.now() },
      });
    } catch (err: any) {
      readError = err;
    } finally {
      this.isFetchingSession = false;
    }

    if (
      !forceOverwrite &&
      (this.isSyncingToSupabase ||
        this.isSyncingLiveOverlay ||
        Boolean(localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)) ||
        Date.now() - this.lastLocalMutationAt < 2000)
    ) {
      return null;
    }

    if (!readError && rawRecord) {
      const record = rawRecord as unknown as SipStateRecord;
      if (record.updated) {
        this.lastKnownSessionServerUpdated = record.updated;
      }
      if (record && record.payload) {
        let sessionData = record.payload as unknown as SipSession;
        // WICHTIG: Falls siplivestate000 (oder unser lokales Live-Overlay) aktueller als currentsession0 ist,
        // wenden wir das Live-Overlay über currentsession0 an, damit kein älterer 500KB-Stand neue Klicks überschreibt!
        if (
          this.latestLiveOverlay &&
          (this.latestLiveOverlay.sessionId
            ? this.latestLiveOverlay.sessionId === sessionData.id
            : parsePbTimestamp(this.latestLiveOverlay.updatedAt) >=
              parsePbTimestamp(sessionData.updatedAt))
        ) {
          // Das Live-Overlay ist für Claims, Entscheidungen usw. maßgeblich, auch wenn ein anderes
          // Gerät die große Session zwischenzeitlich mit einem älteren Stand gespeichert hat.
          sessionData = this.mergeOverlayIntoSession(sessionData, this.latestLiveOverlay);
        }

        if (
          !sessionData.uploadedDocuments ||
          sessionData.uploadedDocuments.length === 0 ||
          !sessionData.uploadedDocuments.some((d) => d.doc_type === 'go')
        ) {
          try {
            const pbDocs = await fetchSipDocuments(sessionData.id);
            if (pbDocs && pbDocs.length > 0) {
              sessionData = {
                ...sessionData,
                uploadedDocuments: pbDocs,
              };
            }
          } catch (docErr) {
            // Unkritischer Fallback-Fehler
          }
        }

        this.setAppState(sessionData, true);
        return sessionData;
      }
      return null;
    }

    const status = readError ? readError.status : 0;
    if (status === 404) {
      const createObj = {
        id: rowId,
        payload: DEFAULT_SIP_SESSION,
      };

      let createdRaw: any = null;
      let createError: any = null;

      try {
        createdRaw = await pb.collection(SIP_DATABASE_TABLE).create(createObj, {
          requestKey: null,
        });
      } catch (err: any) {
        createError = err;
      }

      if (!createError && createdRaw) {
        const createdRecord = createdRaw as unknown as SipStateRecord;
        if (createdRecord.updated) {
          this.lastKnownSessionServerUpdated = createdRecord.updated;
        }
        if (createdRecord && createdRecord.payload) {
          const sessionData = createdRecord.payload as unknown as SipSession;
          this.setAppState(sessionData, false);
          return sessionData;
        }
      } else if (createError) {
        console.warn('Could not auto-create initial SiP session in PocketBase:', createError);
      }
      return null;
    }

    if (readError) {
      console.warn('Could not fetch SiP session from PocketBase:', readError);
    }
    return null;
  }

  public async fetchFromSupabase(
    settings?: AppSettings,
    forceOverwrite = false,
  ): Promise<SipSession | null> {
    return this.fetchFromPocketBase(settings, forceOverwrite);
  }

  private stripRedundantTextFromSession(session: SipSession): SipSession {
    return {
      ...session,
      antraege: (session.antraege || []).map((a: any) => {
        if (a && a.text && a.text === a.content) {
          const { text, ...rest } = a;
          return rest as SipAntrag;
        }
        return a as SipAntrag;
      }),
    };
  }

  /**
   * Verhindert Race-Conditions ("Last Write Wins") bei zeitgleichen Klicks mehrerer Geräte:
   * Holt kurz vor dem Speichern den Serverstand von `siplivestate000` und führt ihn per
   * Drei-Wege-Merge (gemeinsamer Ausgangsstand, eigener Stand, Serverstand) feldweise zusammen.
   * Nur was dieses Gerät selbst geändert hat, überschreibt den Server.
   */
  private async mergeConcurrentOverlayFromServer(localOverlay: SipLiveStateOverlay): Promise<{
    snapshot: SipLiveStateOverlay;
    remoteContributed: boolean;
    lostClaims: LostClaim[];
    remoteSessionSwitch?: { overlay: SipLiveStateOverlay; updated?: string };
    /** Gelesener Serverstand. Der Server lehnt das Speichern ab, wenn er inzwischen neuer ist. */
    baseUpdated?: string;
  }> {
    let baseUpdated: string | undefined;
    const unchanged = { snapshot: localOverlay, remoteContributed: false, lostClaims: [] };
    try {
      const serverRec = await pb.collection(SIP_DATABASE_TABLE).getOne(SIP_LIVE_ROW_ID, {
        fields: 'id,updated,payload',
        requestKey: null,
      });
      baseUpdated = serverRec?.updated;

      if (
        !serverRec ||
        !serverRec.payload ||
        serverRec.updated === this.lastKnownLiveServerUpdated
      ) {
        return { ...unchanged, baseUpdated };
      }

      const remote = serverRec.payload as SipLiveStateOverlay;
      if (remote.sessionId && localOverlay.sessionId && remote.sessionId !== localOverlay.sessionId) {
        const base = this.syncedBaseOverlay;
        // Klick, bevor die Sitzung geladen war: Der leere Startzustand darf sie nie überschreiben.
        const isEmptyStartState = localOverlay.sessionId === DEFAULT_SIP_SESSION.id;
        if (isEmptyStartState || (base && base.sessionId === localOverlay.sessionId)) {
          // Auf einem anderen Gerät wurde inzwischen eine neue Sitzung gestartet:
          // Unser veralteter Stand darf sie nicht überschreiben.
          return {
            ...unchanged,
            remoteSessionSwitch: { overlay: remote, updated: serverRec.updated },
          };
        }
        // Dieses Gerät hat selbst die Sitzung gewechselt -> eigener Stand gewinnt.
        return { ...unchanged, baseUpdated };
      }

      const { overlay, lostClaims } = threeWayMergeOverlay(
        this.syncedBaseOverlay,
        localOverlay,
        remote,
      );
      return {
        snapshot: overlay,
        remoteContributed: overlayDiffers(overlay, localOverlay),
        lostClaims,
        baseUpdated,
      };
    } catch (err: any) {
      // Nur wenn der Datensatz fehlt, gibt es nichts zusammenzuführen. Bei anderen Fehlern nicht
      // blind überschreiben, sondern später erneut versuchen.
      if (err?.status === 404) return unchanged;
      throw err;
    }
  }

  private async syncLiveOverlayToPocketBase(overlay: SipLiveStateOverlay): Promise<void> {
    if (this.access !== 'leader') return;
    this.lastLocalMutationAt = Date.now();
    this.latestLiveOverlay = overlay;
    try {
      this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
      this.storeLocal(SIP_PENDING_SESSION_SYNC_KEY, JSON.stringify(overlay));
    } catch (e) {}

    if (this.isSyncingLiveOverlay) {
      this.pendingLiveOverlay = overlay;
      return;
    }

    this.isSyncingLiveOverlay = true;
    let currentOverlay: SipLiveStateOverlay | null = overlay;
    let conflicts = 0;

    try {
      while (currentOverlay) {
        // VOR der ersten Wartezeit leeren: Klicks während der Anfragen landen im nächsten Durchlauf
        this.pendingLiveOverlay = null;
        const baseBeforeWrite = this.syncedBaseOverlay;
        const { snapshot, remoteContributed, lostClaims, remoteSessionSwitch, baseUpdated } =
          await this.mergeConcurrentOverlayFromServer(currentOverlay);
        this.lastLocalMutationAt = Date.now();

        if (remoteSessionSwitch) {
          // Neue Sitzung vom Server übernehmen statt sie mit altem Stand zu überschreiben
          try {
            localStorage.removeItem(SIP_PENDING_SESSION_SYNC_KEY);
          } catch (e) {}
          this.pendingLiveOverlay = null;
          this.savedFullChangeCount = this.fullChangeCount;
          this.applyLiveOverlay(remoteSessionSwitch.overlay, remoteSessionSwitch.updated, true);
          currentOverlay = null;
          break;
        }

        const res = await upsertSipRow({
          id: SIP_LIVE_ROW_ID,
          payload: snapshot,
          baseUpdated,
        });

        if (res.conflict && conflicts < 10) {
          // Ein anderes Gerät war schneller: kurz (zufällig) warten, neu laden und zusammenführen.
          // Inzwischen dazugekommene eigene Klicks sind im neueren Stand schon enthalten.
          conflicts++;
          await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 150 * conflicts));
          currentOverlay = this.pendingLiveOverlay || currentOverlay;
          continue;
        }
        conflicts = 0;

        const hasNewerLocalChange =
          Boolean(this.pendingLiveOverlay) ||
          this.latestLiveOverlay?.updatedAt !== currentOverlay.updatedAt;

        if (res.success) {
          if (res.data?.updated) {
            this.lastKnownLiveServerUpdated = res.data.updated;
            try {
              this.storeLocal(SIP_LAST_LIVE_SERVER_UPDATED_KEY, res.data.updated);
            } catch (e) {}
          }
          this.setSyncedBase(snapshot);

          if (remoteContributed) {
            // Änderungen anderer Geräte, die im Merge enthalten waren, sofort lokal übernehmen,
            // ohne eigene, noch nicht gespeicherte Klicks zu verlieren.
            const { overlay: integrated } = threeWayMergeOverlay(
              baseBeforeWrite,
              this.buildLiveOverlay(this.currentSession),
              snapshot,
            );
            this.latestLiveOverlay = integrated;
            try {
              this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(integrated));
            } catch (e) {}
            this.applyCloudSession(
              this.mergeOverlayIntoSession(this.currentSession, integrated),
              true,
            );
            this.saveToStorage();
            if (this.pendingLiveOverlay) {
              this.pendingLiveOverlay = this.buildLiveOverlay(this.currentSession);
            }
          }

          if (lostClaims.length > 0) {
            this.notifyLostClaims(lostClaims, snapshot);
          }

          if (!hasNewerLocalChange) {
            try {
              localStorage.removeItem(SIP_PENDING_SESSION_SYNC_KEY);
            } catch (e) {}
          }
        }

        this.lastLocalMutationAt = Date.now();
        if (!res.success) {
          this.handleLiveSyncFailure(res.error);
          break;
        }
        this.liveSyncFailures = 0;
        currentOverlay = this.pendingLiveOverlay;
      }
    } catch (err) {
      this.handleLiveSyncFailure(err);
    } finally {
      this.lastLocalMutationAt = Date.now();
      this.isSyncingLiveOverlay = false;
    }
  }

  /** Die Änderung bleibt als „ausstehend“ gespeichert, pollCloudChanges versucht es erneut. */
  private handleLiveSyncFailure(err: any) {
    this.pendingLiveOverlay = null;
    this.liveSyncFailures++;
    const delay = Math.min(30000, 2000 * 2 ** (this.liveSyncFailures - 1));
    this.nextLiveSyncRetryAt = Date.now() + delay;
    console.error('[SiP Realtime] Speichern fehlgeschlagen, neuer Versuch folgt:', err);
    if (this.liveSyncFailures === 2) {
      this.triggerNotification({
        id: `sync_failed_${Date.now()}`,
        title: 'Änderung nicht gespeichert',
        message:
          'Deine letzte Änderung ist noch nicht auf dem Server. Die App versucht es weiter. Bitte prüfe die Internetverbindung oder melde dich neu an.',
        type: 'system',
        timestamp: new Date().toISOString(),
      });
    }
  }

  /** Holt ausstehende Änderungen nach. Sonst würde das Gerät keine Updates mehr übernehmen. */
  private async retryPendingLiveSync(): Promise<void> {
    if (
      this.hasUnsavedFullChanges() &&
      !this.fullSessionSyncTimer &&
      !this.isSyncingToSupabase &&
      pb.authStore.isValid &&
      Date.now() - this.lastLocalMutationAt >= 5000
    ) {
      this.scheduleFullSessionSync(this.currentSession);
    }
    if (
      this.isSyncingLiveOverlay ||
      !pb.authStore.isValid ||
      Date.now() < this.nextLiveSyncRetryAt ||
      Date.now() - this.lastLocalMutationAt < 1500 ||
      !localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)
    ) {
      return;
    }
    await this.syncLiveOverlayToPocketBase(this.buildLiveOverlay(this.currentSession));
    this.scheduleFullSessionSync(this.currentSession);
  }

  private scheduleFullSessionSync(sessionToSave: SipSession): void {
    if (this.fullSessionSyncTimer) {
      clearTimeout(this.fullSessionSyncTimer);
    }
    this.fullSessionSyncTimer = setTimeout(() => {
      this.fullSessionSyncTimer = null;
      // Hat das Gerät inzwischen die Sitzung gewechselt, darf die alte nicht mehr gespeichert werden.
      if (sessionToSave.id !== this.currentSession.id) return;
      // Nie einen älteren Zwischenstand derselben Sitzung nachschreiben
      void this.syncFullSessionRecord(this.currentSession);
    }, 300);
  }

  private hasUnsavedFullChanges(): boolean {
    return this.fullChangeCount > this.savedFullChangeCount;
  }

  private async readSessionUpdated(): Promise<string> {
    const meta = await pb.collection(SIP_DATABASE_TABLE).getOne(SIP_DB_ROW_ID, {
      fields: 'id,updated',
      requestKey: null,
    });
    return meta.updated;
  }

  private async persistSingleSessionToPocketBase(sessionToSave: SipSession): Promise<void> {
    if (this.access !== 'leader') return;
    const rowId = SIP_DB_ROW_ID;
    const optimizedSession = this.stripRedundantTextFromSession(sessionToSave);
    const recordData = {
      id: rowId,
      payload: optimizedSession,
    };

    let updateError: any = null;
    const changeCount = this.fullChangeCount;
    const hadFullChanges = this.hasUnsavedFullChanges();
    let baseUpdated = this.lastKnownSessionServerUpdated;

    // Serverstand noch nie geladen und nichts Eigenes zu speichern: Klicks stehen im Live-Overlay
    if (!baseUpdated && !hadFullChanges) return;

    for (let attempt = 0; attempt < 5; attempt++) {
      updateError = null;
      try {
        // Eigener Import oder neue Sitzung: auf den aktuellen Serverstand aufsetzen
        if (!baseUpdated) baseUpdated = await this.readSessionUpdated();
        const updated = await pb.collection(SIP_DATABASE_TABLE).update(rowId, recordData, {
          fields: 'id,updated',
          requestKey: null,
          headers: { [SIP_BASE_HEADER]: baseUpdated },
        });
        if (updated && updated.updated) {
          this.lastKnownSessionServerUpdated = updated.updated;
        }
        this.savedFullChangeCount = Math.max(this.savedFullChangeCount, changeCount);
      } catch (err: any) {
        updateError = err;
      }
      if (updateError?.status !== 409) break;

      // Ein anderes Gerät hat die große Sitzung inzwischen gespeichert. Klicks stehen schon im
      // Live-Overlay. Nur eigene Importe oder eine neue Sitzung müssen noch gespeichert werden.
      if (!hadFullChanges || this.currentSession.id !== sessionToSave.id) return;
      baseUpdated = '';
    }

    if (!updateError) {
      return;
    }

    const status = updateError ? updateError.status : 0;
    if (status === 404) {
      const createObj = {
        id: rowId,
        payload: optimizedSession,
      };

      try {
        const created = await pb.collection(SIP_DATABASE_TABLE).create(createObj, {
          fields: 'id,updated',
          requestKey: null,
        });
        if (created && created.updated) {
          this.lastKnownSessionServerUpdated = created.updated;
        }
      } catch (createErr: any) {
        console.warn('Could not create SiP session in PocketBase:', createErr);
      }
      return;
    }

    console.warn('Could not update SiP session in PocketBase:', updateError);
  }

  private async syncFullSessionRecord(targetSession: SipSession): Promise<void> {
    if (this.isSyncingToSupabase) {
      this.pendingSyncSession = {
        settings: this.cachedSettings || undefined,
        session: targetSession,
      };
      return;
    }

    this.isSyncingToSupabase = true;
    let currentToSync: { settings?: AppSettings; session: SipSession } | null = {
      settings: this.cachedSettings || undefined,
      session: targetSession,
    };

    try {
      while (currentToSync) {
        const itemToSync = currentToSync;
        const newState = itemToSync.session;
        this.pendingSyncSession = null;
        this.lastLocalMutationAt = Date.now();

        await this.persistSingleSessionToPocketBase(newState);

        this.lastLocalMutationAt = Date.now();
        currentToSync = this.pendingSyncSession;
      }
    } finally {
      this.lastLocalMutationAt = Date.now();
      this.isSyncingToSupabase = false;
    }
  }

  public async syncSessionToPocketBase(
    _settings?: AppSettings,
    session?: SipSession,
  ): Promise<void> {
    if (this.access !== 'leader') return;
    const targetSession = session || this.currentSession;
    this.lastLocalMutationAt = Date.now();

    // 1. Sofortiges Speichern des kompakten Live-Overlays (siplivestate000, ~25 KB, keepalive: true)
    // Dauert nur ~400ms, überlebt Seiten-Reload (F5) und triggert Echtzeit-Updates auf allen Geräten!
    const liveOverlay = this.buildLiveOverlay(targetSession);
    await this.syncLiveOverlayToPocketBase(liveOverlay);

    // 2. Vollständige Session (currentsession0) im Hintergrund nachziehen
    this.scheduleFullSessionSync(targetSession);
  }

  public async syncSessionToSupabase(settings?: AppSettings, session?: SipSession): Promise<void> {
    return this.syncSessionToPocketBase(settings, session);
  }
}

export const sipRealtime = new SipRealtimeService();
