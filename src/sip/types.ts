
export type AntragType =
  | 'HAUPTANTRAG' // Hauptantrag (Beschlussantrag im Plenum)
  | 'DIREKTE_FRAGE'
  | 'WM' // Wortmeldung
  | 'AAA' // Abänderungsantrag (ÄA)
  | 'EA' // Erweiterungsantrag
  | 'SA' // Streichungsantrag
  | 'ENDE_DEBATTE' // Antrag auf Ende der Debatte
  | 'ENDE_REDNER' // Antrag auf Ende der Redner:innenliste
  | 'SONSTIGES'; // Sonstiger Antrag / Geschäftsordnungsantrag

export type VoteType = 'JA' | 'NEIN' | 'ENTHALTUNG' | 'FREI' | 'KEINE';

export interface VoteRecommendation {
  type: VoteType;
  note: string;
  updatedAt: string;
  updatedBy: string;
  isPublished?: boolean; // Ob die Strategieführung diese Empfehlung im Plenum an alle freigegeben hat
}

export type StrategyMatchConfidence =
  | 'EXACT_NUMBER'
  | 'EXACT_TITLE'
  | 'HIGH_SIMILARITY'
  | 'MANUAL'
  | 'UNMATCHED';

export interface SipAntrag {
  id: string;
  type: AntragType;
  title: string;
  content: string;
  text?: string; // Vollständiger mehrzeiliger Antragstext / Wortmeldungstext
  begruendung?: string; // Separat dargestellte Begründung eines Nebenantrags
  orderIndex?: number; // Parlamentarische Reihenfolge (basierend auf der PDF-Antragsmappe)
  rede?: string; // Antragstext (historischer Name, keine Rede)
  forderungspunkte?: string[]; // Konkrete Forderungspunkte des Antrags
  lineOrParagraph?: string; // z.B. "Antrag 1" oder "Zeile 45-48"
  targetMotionNumber?: number; // Ziel-Hauptantragsnummer aus Strategie-DOCX
  targetMotionTitle?: string; // Ziel-Hauptantragstitel aus Strategie-DOCX
  matchConfidence?: StrategyMatchConfidence; // Qualität der Verknüpfung zwischen Hauptantrag und Strategie
  strategyNotes?: string; // Spezifische Strategienotizen für diesen Hauptantrag
  strategyVoteType?: VoteType; // Vorbereitete Abstimmungsempfehlung für diesen Antrag
  author: string;
  authorId?: string; // Konto, das eingereicht hat (trägt der Server ein)
  isPreFab: boolean; // Vorgefertigt aus Dokument vs. selbst eingereicht
  status: 'pending_approval' | 'approved' | 'rejected' | 'completed';
  isEditedByAdmin?: boolean; // Von der Strategieführung angepasst / korrigiert
  claimedBy?: string | null;
  claimedAt?: string | null;
  isActive?: boolean; // Aktuell im Plenum aufgerufen
  parentAntragId?: string; // Verknüpfung zu übergeordnetem Antrag
  createdAt: string;
  approvedAt?: string;
  adminNotes?: string;
  notCalled?: boolean;
  plenumResult?: 'ANGENOMMEN' | 'ABGELEHNT' | null;
  plenumResultAt?: string | null;
}

export interface SipMemeReaction {
  emoji: string;
  users: string[];
}

export interface SipMeme {
  id: string;
  author: string;
  imageUrl: string;
  caption: string;
  createdAt: string;
  reactions: Record<string, string[]>; // emoji -> array of usernames
}

export type DirectMessagePriority = 'info' | 'important' | 'urgent';

export interface SipDirectMessage {
  id: string;
  title: string;
  content: string;
  author: string;
  createdBy?: string;
  publishedBy?: string;
  senderClientId?: string;
  priority: DirectMessagePriority;
  status: 'draft' | 'published';
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
}

export interface SipActivityLogEntry {
  id: string;
  timestamp: string;
  performedBy: string;
  action:
    | 'ANTRAG_ACTIVATED'
    | 'ANTRAG_CLEARED'
    | 'ANTRAG_CLAIMED'
    | 'ANTRAG_UNCLAIMED'
    | 'ANTRAG_SUBMITTED'
    | 'ANTRAG_APPROVED'
    | 'ANTRAG_REJECTED'
    | 'ANTRAG_DECIDED'
    | 'ANTRAG_EDITED'
    | 'ANTRAG_DELETED'
    | 'ANTRAG_IMPORTED'
    | 'VOTE_REC_SET'
    | 'MEME_ADDED'
    | 'SESSION_ARCHIVED'
    | 'NOTE_UPDATED'
    | 'DIRECT_MESSAGE_SENT'
    | 'DIRECT_MESSAGE_DRAFTED';
  antragId?: string;
  antragTitle?: string;
  details: string;
}

export interface SipArchivedSession {
  id: string;
  sessionTitle: string;
  archivedAt: string;
  archivedBy: string;
  antraegeCount: number;
  activityCount: number;
  sessionData: SipSession;
}

export interface SipUploadedDocument {
  id: string;
  title: string;
  doc_type: 'antragsmappe' | 'strategie' | 'general' | 'go';
  file: string;
  url: string;
  size?: number;
  session_id?: string;
  createdAt?: string;
}

export interface SipSession {
  id: string;
  title: string;
  driveFolderUrl: string;
  strategyNotes: string;
  activeAntragId: string | null;
  voteRecommendation: VoteRecommendation;
  antraege: SipAntrag[];
  memes: SipMeme[];
  directMessages?: SipDirectMessage[];
  activeDirectMessage?: SipDirectMessage | null;
  activityLog?: SipActivityLogEntry[];
  uploadedDocuments?: SipUploadedDocument[];
  updatedAt: string;
}

export interface SipNotification {
  id: string;
  title: string;
  message: string;
  type: 'claim' | 'motion' | 'vote' | 'system';
  timestamp: string;
  antragId?: string;
}

export const ANTRAG_TYPE_CONFIG: Record<
  AntragType,
  { label: string; shortLabel: string; badgeColor: string; description: string }
> = {
  HAUPTANTRAG: {
    label: 'Hauptantrag',
    shortLabel: 'Hauptantrag',
    badgeColor: 'bg-accent-500/20 text-accent-300 border-accent-500/40',
    description: 'Offizieller Hauptantrag / Beschlussantrag im Plenum',
  },

  DIREKTE_FRAGE: {
    label: 'direkte Frage',
    shortLabel: 'DF',
    badgeColor: 'bg-accent-500/20 text-accent-300 border-accent-500/40',
    description: 'direkte Frage an den/die Antragssteller/in',
  },

  WM: {
    label: 'Wortmeldung',
    shortLabel: 'WM',
    badgeColor: 'bg-graphite-700/60 text-graphite-100 border-graphite-500/60',
    description: 'Allgemeine Wortmeldung zur laufenden Debatte',
  },
  AAA: {
    label: 'Abänderungsantrag',
    shortLabel: 'ÄA',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    description: 'Änderung an einer bestimmten Textpassage / Zeile',
  },
  EA: {
    label: 'Erweiterungsantrag',
    shortLabel: 'EA',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    description: 'Ergänzung eines neuen Punktes oder Absatzes',
  },
  SA: {
    label: 'Streichungsantrag',
    shortLabel: 'SA',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    description: 'Vollständige Streichung eines Absatzes oder Satzes',
  },
  ENDE_DEBATTE: {
    label: 'Antrag auf Ende der Debatte',
    shortLabel: 'Ende Debatte',
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    description: 'Sofortige Beendigung der Debatte zur Abstimmung',
  },
  ENDE_REDNER: {
    label: 'Antrag auf Ende der Redner:innenliste',
    shortLabel: 'Schluss Redner:innen',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    description: 'Schließung der Redeliste, nur noch eingetragene Redner:innen',
  },
  SONSTIGES: {
    label: 'Sonstiger Antrag / GO-Antrag',
    shortLabel: 'GO / Sonst.',
    badgeColor: 'bg-graphite-700 text-graphite-300 border-graphite-600',
    description: 'Geschäftsordnungsantrag oder sonstiger Antrag',
  },
};

/**
 * Leerer Startzustand. Hier nie echte Anträge, Notizen oder Links eintragen: Alles im Code und in
 * `public/` ist öffentlich. Echte Daten kommen erst nach der Anmeldung vom Server.
 */
export const DEFAULT_SIP_SESSION: SipSession = {
  id: 'currentsession0',
  title: 'Schüler:innenparlament (SiP)',
  driveFolderUrl: '',
  strategyNotes: '',
  activeAntragId: null,
  voteRecommendation: {
    type: 'KEINE',
    note: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'Strategieführung',
    isPublished: false,
  },
  antraege: [],
  uploadedDocuments: [],
  memes: [],
  directMessages: [],
  activeDirectMessage: null,
  activityLog: [],
  updatedAt: '2026-01-01T00:00:00.000Z',
};
