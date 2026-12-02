import { DEFAULT_SIP_SESSION, SipNotification, SipSession } from '../types';
import type { RecordSubscription } from 'pocketbase';
import { AppSettings, SipStateRecord } from '../../types';
import {
  pb,
  SIP_DATABASE_TABLE,
  SIP_LIVE_ROW_ID,
  upsertSipRow,
  SIP_BASE_HEADER,
  parsePbTimestamp,
  errorStatus,
  responseField,
} from '../../utils/pocketbaseSync';
import { fetchSipDocuments } from '../utils/sipDocumentService';
import { LostClaim, overlayDiffers, threeWayMergeOverlay } from '../utils/liveOverlayMerge';
import {
  SIP_STORAGE_KEY,
  SIP_LIVE_OVERLAY_STORAGE_KEY,
  SIP_PENDING_SESSION_SYNC_KEY,
  SIP_LAST_LIVE_SERVER_UPDATED_KEY,
  SIP_DB_ROW_ID,
  SipLiveStateOverlay,
  SipRealtimeMessage,
} from './shared';
import { RealtimeState } from './state';

/** Laden und Speichern auf dem Server, regelmäßiges Abfragen und Abgleich zwischen Tabs. */
export abstract class RealtimeServerSync extends RealtimeState {
  /** In ./participant */
  protected abstract startParticipantSync(): void;

  protected initLocalChannel() {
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
          } catch {
            // Gespeicherte Daten sind unlesbar: ohne sie weiterarbeiten.
          }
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
          } catch {
            // Gespeicherte Daten sind unlesbar: ohne sie weiterarbeiten.
          }
        }
      });
    }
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
      this.connectToServer(settings);
      void this.flushPendingAndFetchInitial(settings);

      if (!this.syncInterval) {
        this.syncInterval = setInterval(() => {
          this.pollCloudChanges().catch(() => {});
        }, 1500);
      }
    }
  }

  protected async flushPendingAndFetchInitial(settings?: AppSettings): Promise<void> {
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
    } catch {
      // Browser-Speicher gesperrt: es gibt nichts zu löschen.
    }

    await this.loadSessionFromServer(settings, false).catch(() => {});
  }

  protected async pollCloudChanges(): Promise<void> {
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
      const liveMeta = items.find((item) => item.id === SIP_LIVE_ROW_ID);
      const sessionMeta = items.find((item) => item.id === SIP_DB_ROW_ID);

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
          const liveRecord = await pb
            .collection(SIP_DATABASE_TABLE)
            .getOne<SipStateRecord<SipLiveStateOverlay>>(SIP_LIVE_ROW_ID, {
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
        !this.isSavingSession &&
        !this.isSyncingLiveOverlay &&
        Date.now() - this.lastLocalMutationAt >= 2500
      ) {
        await this.fetchFromPocketBase(this.cachedSettings || undefined, false);
      }
    } catch (err) {
      if (!this.isSavingSession && Date.now() - this.lastLocalMutationAt >= 2500) {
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
      const handleRealtimeRecord = (e: RecordSubscription<SipStateRecord>) => {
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
            !this.isSavingSession &&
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
    } catch (err) {
      console.warn('PocketBase Realtime setup error:', err);
    }
  }

  public connectToServer(settings: AppSettings) {
    return this.setupPocketBase(settings);
  }

  protected broadcastMessage(msg: SipRealtimeMessage, _settings?: AppSettings) {
    if (this.access !== 'leader') return;
    if (this.localChannel) {
      try {
        this.localChannel.postMessage(msg);
      } catch {
        // Andere Tabs bekommen die Änderung dann über den Server
      }
    }
  }

  protected handleIncomingMessage(msg: SipRealtimeMessage) {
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

  public async fetchFromPocketBase(
    _settings?: AppSettings,
    forceOverwrite = false,
  ): Promise<SipSession | null> {
    if (
      this.access !== 'leader' ||
      this.isSavingSession ||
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
      const liveRecord = await pb
        .collection(SIP_DATABASE_TABLE)
        .getOne<SipStateRecord<SipLiveStateOverlay>>(SIP_LIVE_ROW_ID, {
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
    let rawRecord: SipStateRecord<SipSession> | null = null;
    let readError: unknown = null;

    try {
      rawRecord = await pb
        .collection(SIP_DATABASE_TABLE)
        .getOne<SipStateRecord<SipSession>>(rowId, {
          requestKey: null,
          query: { _t: Date.now() },
        });
    } catch (err) {
      readError = err;
    } finally {
      this.isFetchingSession = false;
    }

    if (
      !forceOverwrite &&
      (this.isSavingSession ||
        this.isSyncingLiveOverlay ||
        Boolean(localStorage.getItem(SIP_PENDING_SESSION_SYNC_KEY)) ||
        Date.now() - this.lastLocalMutationAt < 2000)
    ) {
      return null;
    }

    if (!readError && rawRecord) {
      const record = rawRecord;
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

    if (errorStatus(readError) === 404) {
      const createObj = {
        id: rowId,
        payload: DEFAULT_SIP_SESSION,
      };

      let createdRaw: SipStateRecord<SipSession> | null = null;
      let createError: unknown = null;

      try {
        createdRaw = await pb
          .collection(SIP_DATABASE_TABLE)
          .create<SipStateRecord<SipSession>>(createObj, { requestKey: null });
      } catch (err) {
        createError = err;
      }

      if (!createError && createdRaw) {
        const createdRecord = createdRaw;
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

  public async loadSessionFromServer(
    settings?: AppSettings,
    forceOverwrite = false,
  ): Promise<SipSession | null> {
    return this.fetchFromPocketBase(settings, forceOverwrite);
  }

  /**
   * Verhindert Race-Conditions ("Last Write Wins") bei zeitgleichen Klicks mehrerer Geräte:
   * Holt kurz vor dem Speichern den Serverstand von `siplivestate000` und führt ihn per
   * Drei-Wege-Merge (gemeinsamer Ausgangsstand, eigener Stand, Serverstand) feldweise zusammen.
   * Nur was dieses Gerät selbst geändert hat, überschreibt den Server.
   */
  protected async mergeConcurrentOverlayFromServer(localOverlay: SipLiveStateOverlay): Promise<{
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
      if (
        remote.sessionId &&
        localOverlay.sessionId &&
        remote.sessionId !== localOverlay.sessionId
      ) {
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
    } catch (err) {
      // Nur wenn der Datensatz fehlt, gibt es nichts zusammenzuführen. Bei anderen Fehlern nicht
      // blind überschreiben, sondern später erneut versuchen.
      if (errorStatus(err) === 404) return unchanged;
      throw err;
    }
  }

  protected async syncLiveOverlayToPocketBase(overlay: SipLiveStateOverlay): Promise<void> {
    if (this.access !== 'leader') return;
    this.lastLocalMutationAt = Date.now();
    this.latestLiveOverlay = overlay;
    try {
      this.storeLocal(SIP_LIVE_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
      this.storeLocal(SIP_PENDING_SESSION_SYNC_KEY, JSON.stringify(overlay));
    } catch {
      // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
    }

    if (this.isSyncingLiveOverlay) {
      this.pendingLiveOverlay = overlay;
      return;
    }

    this.isSyncingLiveOverlay = true;
    let currentOverlay: SipLiveStateOverlay | null = overlay;
    let conflicts = 0;
    let broadcastReverted = false;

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
          } catch {
            // Browser-Speicher gesperrt: es gibt nichts zu löschen.
          }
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
            } catch {
              // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
            }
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
            } catch {
              // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
            }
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
            } catch {
              // Browser-Speicher gesperrt: es gibt nichts zu löschen.
            }
          }
        }

        this.lastLocalMutationAt = Date.now();
        if (
          !res.success &&
          !broadcastReverted &&
          responseField(res.error, 'sipSave') === 'broadcast_forbidden'
        ) {
          // Das Recht für Nachrichten an alle wurde inzwischen entzogen. Diese Änderung verwerfen,
          // sonst bliebe auch jeder andere Klick auf dem Gerät hängen.
          broadcastReverted = true;
          this.revertBroadcastChanges();
          currentOverlay = this.buildLiveOverlay(this.currentSession);
          continue;
        }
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

  /** Setzt die Nachrichten an alle auf den zuletzt gespeicherten Stand zurück */
  private revertBroadcastChanges() {
    const base = this.syncedBaseOverlay;
    this.currentSession = {
      ...this.currentSession,
      directMessages: base?.directMessages || [],
      activeDirectMessage: base?.activeDirectMessage || null,
    };
    this.saveToStorage();
    this.notify();
    this.triggerNotification({
      id: `broadcast_forbidden_${Date.now()}`,
      title: 'Nachricht an alle nicht gespeichert',
      message:
        'Dir fehlt das Recht für Nachrichten an alle. Bitte wende dich an die Administration.',
      type: 'system',
      timestamp: new Date().toISOString(),
    });
  }

  /** Die Änderung bleibt als „ausstehend“ gespeichert, pollCloudChanges versucht es erneut. */
  protected handleLiveSyncFailure(err: unknown) {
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
  protected async retryPendingLiveSync(): Promise<void> {
    if (
      this.hasUnsavedFullChanges() &&
      !this.fullSessionSyncTimer &&
      !this.isSavingSession &&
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

  protected scheduleFullSessionSync(sessionToSave: SipSession): void {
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

  protected async readSessionUpdated(): Promise<string> {
    const meta = await pb.collection(SIP_DATABASE_TABLE).getOne(SIP_DB_ROW_ID, {
      fields: 'id,updated',
      requestKey: null,
    });
    return meta.updated;
  }

  protected async persistSingleSessionToPocketBase(sessionToSave: SipSession): Promise<void> {
    if (this.access !== 'leader') return;
    const rowId = SIP_DB_ROW_ID;
    const optimizedSession = this.stripRedundantTextFromSession(sessionToSave);
    const recordData = {
      id: rowId,
      payload: optimizedSession,
    };

    let updateError: unknown = null;
    const changeCount = this.fullChangeCount;
    const hadFullChanges = this.hasUnsavedFullChanges();
    let baseUpdated = this.lastKnownSessionServerUpdated;

    // Claims, Ergebnisse, Nachrichten und Bearbeitungen stehen im kleinen Live-Stand. Die große Sitzung
    // (etwa 0,5 MB) wird nur noch bei eigenen Importen oder einer neuen Sitzung übertragen.
    if (!hadFullChanges) return;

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
      } catch (err) {
        updateError = err;
      }
      if (errorStatus(updateError) !== 409) break;

      // Ein anderes Gerät hat die große Sitzung inzwischen gespeichert. Klicks stehen schon im
      // Live-Overlay. Nur eigene Importe oder eine neue Sitzung müssen noch gespeichert werden.
      if (!hadFullChanges || this.currentSession.id !== sessionToSave.id) return;
      baseUpdated = '';
    }

    if (!updateError) {
      return;
    }

    if (errorStatus(updateError) === 404) {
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
      } catch (createErr) {
        console.warn('Could not create SiP session in PocketBase:', createErr);
      }
      return;
    }

    console.warn('Could not update SiP session in PocketBase:', updateError);
  }

  protected async syncFullSessionRecord(targetSession: SipSession): Promise<void> {
    if (this.isSavingSession) {
      this.pendingSyncSession = {
        settings: this.cachedSettings || undefined,
        session: targetSession,
      };
      return;
    }

    this.isSavingSession = true;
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
      this.isSavingSession = false;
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

  public async saveSessionToServer(settings?: AppSettings, session?: SipSession): Promise<void> {
    return this.syncSessionToPocketBase(settings, session);
  }
}
