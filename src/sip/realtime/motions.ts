import { SipAntrag, VoteRecommendation } from '../types';
import { AppSettings } from '../../types';
import { isUnassignedSubMotion } from '../utils/subMotions';
import { SipRealtimeMessage } from './shared';
import { RealtimeParticipants } from './participant';

/** Anträge: aufrufen, entscheiden, claimen, einreichen, bearbeiten, löschen und importieren. */
export abstract class RealtimeMotions extends RealtimeParticipants {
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

    await this.saveSessionToServer(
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
    await this.saveSessionToServer(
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

    await this.saveSessionToServer(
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

    await this.saveSessionToServer(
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
    await this.saveSessionToServer(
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
    await this.saveSessionToServer(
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
    await this.saveSessionToServer(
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
    await this.saveSessionToServer(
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
    void this.saveSessionToServer(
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
            updates.adminNotes !== undefined ||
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
    await this.saveSessionToServer(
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
    await this.saveSessionToServer(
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
    await this.saveSessionToServer(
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
    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }
}
