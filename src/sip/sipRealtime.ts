// Synchronisation der Sitzung. Aufgeteilt in Schichten, jede baut auf der vorherigen auf:
// state → server → participant → motions → messages → session (Ordner ./realtime).
import { RealtimeSessionAdmin } from './realtime/session';

export * from './realtime/shared';

class SipRealtimeService extends RealtimeSessionAdmin {
  constructor() {
    super();
    this.initLocalChannel();
  }
}

export const sipRealtime = new SipRealtimeService();
