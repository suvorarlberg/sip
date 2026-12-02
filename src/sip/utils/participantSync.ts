import type { SipLiveStateOverlay, SipMotionLivePatch } from '../sipRealtime';
import type { SipAntrag, SipMeme } from '../types';
import { errorStatus, responseField } from '../../utils/pocketbaseSync';

// Datensätze in `sip_public`, siehe server/pb_hooks/sip_rights_store.js
export const PUBLIC_CONTENT_ID = 'sippubliccont00';
export const PUBLIC_LIVE_ID = 'sippubliclive00';
export const PUBLIC_MEMES_ID = 'sippublicmemes0';

type PublicLive = Omit<
  SipLiveStateOverlay,
  'driveFolderUrl' | 'deletedAntragIds' | 'memes' | 'activityLog'
>;

export interface ParticipantData {
  content: { sessionId: string; antraege: SipAntrag[] } | null;
  live: PublicLive | null;
  /** Gäste bekommen diesen Datensatz nicht */
  memes: { sessionId: string; memes: SipMeme[] } | null;
  /** Eigene Anträge, die noch nicht freigegeben oder abgelehnt sind */
  personal: { sessionId: string; motions: SipAntrag[] } | null;
}

export const EMPTY_PARTICIPANT_DATA: ParticipantData = {
  content: null,
  live: null,
  memes: null,
  personal: null,
};

export type ParticipantAction =
  | { type: 'claim' | 'unclaim'; antragId: string }
  | {
      type: 'submit';
      antrag: Pick<SipAntrag, 'type' | 'title' | 'content' | 'lineOrParagraph' | 'parentAntragId'>;
    }
  | { type: 'meme'; imageUrl: string; caption: string }
  | { type: 'reaction'; memeId: string; emoji: string }
  | { type: 'broadcast'; title: string; content: string; priority: string }
  | { type: 'deleteBroadcast'; messageId: string }
  | { type: 'clearBroadcast' };

/**
 * Setzt die einzeln geladenen Teile zusammen. Teile einer anderen Sitzung werden weggelassen, weil
 * die Datensätze bei einem Sitzungswechsel kurz nacheinander ankommen können.
 */
export function buildParticipantOverlay(
  data: ParticipantData,
): { antraege: SipAntrag[]; overlay: SipLiveStateOverlay } | null {
  const { content, live, memes, personal } = data;
  if (!live || !live.updatedAt) return null;
  const sameSession = (part: { sessionId: string } | null) => part?.sessionId === live.sessionId;

  const visible = live.customAntraege || [];
  // Gerade freigegeben: Dann gilt der öffentliche Stand
  const own = (sameSession(personal) ? personal!.motions : []).filter(
    (motion) => !visible.some((item) => item.id === motion.id),
  );
  const patches: Record<string, SipMotionLivePatch> = { ...live.motionPatches };
  for (const motion of own) {
    // Ohne eigenen Eintrag würde die App den Antrag als freigegeben anzeigen
    const isMain = motion.type === 'HAUPTANTRAG';
    patches[motion.id] = {
      status: motion.status,
      claimedBy: isMain ? null : motion.author,
      claimedAt: isMain ? null : motion.createdAt,
      isActive: false,
    };
  }

  return {
    antraege: sameSession(content) ? content!.antraege : [],
    overlay: {
      ...live,
      motionPatches: patches,
      customAntraege: [...own, ...visible],
      memes: sameSession(memes) ? memes!.memes : [],
      driveFolderUrl: '',
      strategyNotes: '',
      uploadedDocuments: [],
      deletedAntragIds: [],
      activityLog: [],
    },
  };
}

const ACTION_ERRORS: Record<string, string> = {
  forbidden: 'Das darfst du mit deinem Konto nicht.',
  not_found: 'Das gibt es nicht mehr, oder es ist nicht mehr freigegeben.',
  taken: 'Jemand anderes hat diesen Antrag schon geclaimt.',
  closed: 'Dieser Antrag ist schon abgeschlossen.',
  not_yours: 'Du kannst nur deine eigenen Claims abgeben.',
  invalid: 'Die Angaben sind unvollständig oder nicht erlaubt.',
  too_many:
    'Von dir warten schon zu viele Anträge auf Freigabe. Bitte warte, bis die Strategieführung sie geprüft hat.',
  too_large: 'Das Bild ist zu groß. Bitte nimm ein kleineres.',
};

export function describeActionError(err: unknown): string {
  const known = ACTION_ERRORS[String(responseField(err, 'sipAction'))];
  if (known) return known;
  const status = errorStatus(err);
  if (status === 401) return 'Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.';
  if (status === 403) return ACTION_ERRORS.forbidden;
  if (status === 413) return ACTION_ERRORS.too_large;
  return 'Der Server ist gerade nicht erreichbar. Bitte prüfe deine Internetverbindung und versuche es noch einmal.';
}
