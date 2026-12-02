import {
  DEFAULT_SIP_SESSION,
  SipAntrag,
  SipNotification,
  SipSession,
  SipActivityLogEntry,
  SipDirectMessage,
} from '../types';
import { AppSettings } from '../../types';
import { parsePbTimestamp } from '../../utils/pocketbaseSync';
import { EMPTY_PARTICIPANT_DATA, ParticipantData } from '../utils/participantSync';
import { LostClaim, mergeActivityLogs } from '../utils/liveOverlayMerge';
import {
  SIP_STORAGE_KEY,
  SIP_LIVE_OVERLAY_STORAGE_KEY,
  SIP_PENDING_SESSION_SYNC_KEY,
  SIP_LAST_LIVE_SERVER_UPDATED_KEY,
  SIP_LIVE_BASE_STORAGE_KEY,
  SIP_DATA_OWNER_KEY,
  dataOwner,
  SESSION_DATA_KEYS,
  SipMotionLivePatch,
  SipLiveStateOverlay,
  isManualOrder,
} from './shared';

/** Zustand der Sitzung im Browser: Konto, Zwischenspeicher, Live-Stand zusammenführen, Ereignisse an die Ansicht. */
export abstract class RealtimeState {
  protected localChannel: BroadcastChannel | null = null;
  protected isPocketBaseSubscribed = false;
  protected currentSession: SipSession = DEFAULT_SIP_SESSION;
  protected listeners: Set<(session: SipSession) => void> = new Set();
  protected notificationListeners: Set<(notif: SipNotification) => void> = new Set();
  protected activeBlurPopupListeners: Set<(antrag: SipAntrag) => void> = new Set();
  protected directMessagePopupListeners: Set<(msg: SipDirectMessage) => void> = new Set();
  protected recentNotificationSignatures: Map<string, number> = new Map();
  protected isInitialized = false;
  protected isPollingCloud = false;
  protected isFetchingSession = false;
  protected isSyncingLiveOverlay = false;
  protected pendingLiveOverlay: SipLiveStateOverlay | null = null;
  protected liveSyncFailures = 0;
  // Zählt eigene Änderungen, die NICHT im Live-Overlay stehen (Import, neue Sitzung).
  // Zähler statt true/false, damit ein Import während eines laufenden Speicherns nicht verloren geht.
  protected fullChangeCount = 0;
  protected savedFullChangeCount = 0;
  protected nextLiveSyncRetryAt = 0;
  protected latestLiveOverlay: SipLiveStateOverlay | null = null;
  // Letzter gemeinsamer Stand mit dem Server (Basis für den Drei-Wege-Merge)
  protected syncedBaseOverlay: SipLiveStateOverlay | null = null;
  protected deletedAntragIds: Set<string> = new Set();
  protected lastKnownSessionServerUpdated = '';
  protected lastKnownLiveServerUpdated = '';

  // Nur die Leitung (Admin, Strategieführung) arbeitet mit sip_state. Mitglieder und Gäste lesen
  // sip_public und sip_personal und ändern nur über /api/sip/action. Alle anderen sehen nichts.
  protected user: { id: string; role: string } | null = null;
  protected access: 'leader' | 'participant' | 'none' = 'none';
  protected participantData: ParticipantData = EMPTY_PARTICIPANT_DATA;
  protected participantUpdated: Record<string, string> = {};
  protected participantRefresh: Promise<void> | null = null;
  protected participantRefreshAgain = false;

  protected syncInterval: ReturnType<typeof setInterval> | null = null;
  protected fullSessionSyncTimer: ReturnType<typeof setTimeout> | null = null;

  protected hasLoadedCloudSession = false;
  protected cachedSettings: AppSettings | null = null;
  protected lastLocalMutationAt = 0;
  protected isSavingSession = false;
  protected pendingSyncSession: { settings?: AppSettings; session: SipSession } | null = null;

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
    } catch {
      // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
    }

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
      } catch {
        // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
      }
      this.loadFromStorage();
    }
    return true;
  }

  /** Eigene Änderungen der Leitung, die noch nicht auf dem Server sind */
  public hasUnsavedChanges(): boolean {
    if (this.access !== 'leader') return false;
    try {
      if (localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)) return true;
    } catch {
      // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
    }
    return this.hasUnsavedFullChanges();
  }

  /** Beim Abmelden: nichts mehr speichern und Sitzungsdaten löschen. Danach die Seite neu laden. */
  public clearUserData() {
    const isOwner = this.isDataOwner();
    this.access = 'none';
    if (this.syncInterval) clearInterval(this.syncInterval);
    if (this.fullSessionSyncTimer) clearTimeout(this.fullSessionSyncTimer);
    // Hat sich in einem anderen Tab schon ein anderes Konto angemeldet, gehören die Daten ihm.
    if (isOwner) this.removeLocalData();
  }

  protected removeLocalData() {
    try {
      [...SESSION_DATA_KEYS, SIP_DATA_OWNER_KEY].forEach((key) => localStorage.removeItem(key));
    } catch {
      // Browser-Speicher gesperrt: es gibt nichts zu löschen.
    }
  }

  protected isDataOwner(): boolean {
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
  protected storeLocal(key: string, value: string) {
    if (this.access === 'leader' && this.isDataOwner()) localStorage.setItem(key, value);
  }

  protected loadFromStorage() {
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

  protected setSyncedBase(overlay: SipLiveStateOverlay) {
    this.syncedBaseOverlay = overlay;
    try {
      this.storeLocal(SIP_LIVE_BASE_STORAGE_KEY, JSON.stringify(overlay));
    } catch {
      // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
    }
  }

  protected notifyLostClaims(lostClaims: LostClaim[], overlay: SipLiveStateOverlay) {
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

  protected nextTimestamp(): string {
    const now = Date.now();
    const prev = parsePbTimestamp(this.currentSession?.updatedAt);
    const next = prev > 0 && now <= prev ? prev + 1 : now;
    return new Date(next).toISOString();
  }

  protected buildLiveOverlay(session: SipSession): SipLiveStateOverlay {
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
                // Leer mitschicken, damit gelöschte Anmerkungen nicht aus der großen Sitzung zurückkommen
                adminNotes: a.adminNotes || '',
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

  protected mergeOverlayIntoSession(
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
                adminNotes: patch.adminNotes ?? source.adminNotes,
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

  protected applyLiveOverlay(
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
      } catch {
        // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
      }
      this.setSyncedBase(overlay);
    }

    this.latestLiveOverlay = overlay;
    try {
      this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
    } catch {
      // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
    }

    const mergedSession = this.mergeOverlayIntoSession(this.currentSession, overlay);
    this.applyCloudSession(mergedSession, true);
  }

  protected mergeWithFreshPreFabs(session: Partial<SipSession>): SipSession {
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
        sessionDate: session.sessionDate,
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

  protected applyCloudSession(cloudSession: SipSession, forceOverwrite = false) {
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
              title: newA.plenumResult === 'ANGENOMMEN' ? 'Antrag angenommen!' : 'Antrag abgelehnt',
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

  public setAppState(payload: SipSession | null | undefined, forceOverwrite = false) {
    if (!payload) return;
    this.applyCloudSession(payload, forceOverwrite);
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

  protected saveToStorage() {
    try {
      const overlay = this.buildLiveOverlay(this.currentSession);
      this.latestLiveOverlay = overlay;
      this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
    } catch (overlayErr) {
      try {
        localStorage.removeItem('sip_archived_sessions_v1');
        const overlay = this.buildLiveOverlay(this.currentSession);
        this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
      } catch {
        // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
      }
    }

    try {
      this.storeLocal(SIP_STORAGE_KEY, JSON.stringify(this.currentSession));
    } catch {
      try {
        localStorage.removeItem('sip_archived_sessions_v1');
        this.storeLocal(SIP_STORAGE_KEY, JSON.stringify(this.currentSession));
      } catch {
        // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
      }
    }
  }

  protected notify() {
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

  protected triggerNotification(notif: SipNotification) {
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

  protected triggerBlurPopup(antrag: SipAntrag) {
    this.activeBlurPopupListeners.forEach((cb) => {
      try {
        cb(antrag);
      } catch (err) {
        console.error('Error in blur popup listener:', err);
      }
    });
  }

  protected triggerDirectMessagePopup(msg: SipDirectMessage) {
    this.directMessagePopupListeners.forEach((cb) => {
      try {
        cb(msg);
      } catch (err) {
        console.error('Error in direct message popup listener:', err);
      }
    });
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

  protected stripRedundantTextFromSession(session: SipSession): SipSession {
    return {
      ...session,
      antraege: (session.antraege || []).map((a: SipAntrag & { text?: string }) => {
        if (a && a.text && a.text === a.content) {
          const { text, ...rest } = a;
          return rest as SipAntrag;
        }
        return a as SipAntrag;
      }),
    };
  }

  protected hasUnsavedFullChanges(): boolean {
    return this.fullChangeCount > this.savedFullChangeCount;
  }
}
