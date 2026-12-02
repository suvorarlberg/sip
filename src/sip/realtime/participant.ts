import { DEFAULT_SIP_SESSION, SipAntrag } from '../types';
import { pb } from '../../utils/pocketbaseSync';
import {
  buildParticipantOverlay,
  describeActionError,
  ParticipantAction,
  ParticipantData,
  PUBLIC_CONTENT_ID,
  PUBLIC_LIVE_ID,
  PUBLIC_MEMES_ID,
} from '../utils/participantSync';
import { SIP_SEEN_ACTIVE_KEY } from './shared';
import { RealtimeServerSync } from './server';

/** Mitglieder und Gäste: gefilterte Daten lesen und Aktionen über /api/sip/action senden. */
export abstract class RealtimeParticipants extends RealtimeServerSync {
  protected startParticipantSync() {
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
  protected refreshParticipant(): Promise<void> {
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

  protected async loadParticipantData(): Promise<void> {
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

  protected applyParticipantData() {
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
    } catch {
      // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
    }
    this.applyCloudSession(session, true);
  }

  /** Aktion eines Mitglieds oder Gasts. Ob sie erlaubt ist, entscheidet der Server. */
  protected async sendParticipantAction(action: ParticipantAction): Promise<void> {
    if (this.access !== 'participant') throw new Error('Dafür fehlen dir die Rechte.');
    try {
      await pb.send('/api/sip/action', { method: 'POST', body: action, requestKey: null });
    } catch (err) {
      void this.refreshParticipant();
      throw new Error(describeActionError(err));
    }
    await this.refreshParticipant();
  }

  protected async tryParticipantAction(action: ParticipantAction): Promise<void> {
    try {
      await this.sendParticipantAction(action);
    } catch (err) {
      this.triggerNotification({
        id: `action_failed_${Date.now()}`,
        title: 'Nicht gespeichert',
        message: err instanceof Error ? err.message : String(err),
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
}
