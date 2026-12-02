import {
  SipAntrag,
  SipMeme,
  SipSession,
  VoteRecommendation,
  SipActivityLogEntry,
  SipDirectMessage,
  SipUploadedDocument,
} from '../types';
import { SIP_DATABASE_TABLE, SIP_LIVE_ROW_ID } from '../../utils/pocketbaseSync';
import { SIP_ARCHIVE_STORAGE_KEY } from '../utils/archiveService';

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
export const CACHE_VERSION = 2;

export function dataOwner(userId: string, role: string): string {
  return `v${CACHE_VERSION}:${userId}:${role}`;
}

/** Zuletzt gezeigter aufgerufener Antrag (nur Kennungen), damit das Overlay nicht bei jedem Neuladen kommt */
export const SIP_SEEN_ACTIVE_KEY = 'sip_seen_active_v1';
export const SESSION_DATA_KEYS = [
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
  /** Nur für die Leitung. Der Server gibt es Mitgliedern und Gästen nicht weiter. */
  adminNotes?: string;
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

export function isManualOrder(orderIndex: number | undefined): orderIndex is number {
  return typeof orderIndex === 'number' && orderIndex >= 1000;
}
