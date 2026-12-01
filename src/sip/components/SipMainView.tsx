import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  Gavel,
  Target,
  FolderOpen,
  Smile,
  Plus,
  Sparkles,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Radio,
  User,
  Play,
  UserCheck,
  X,
  Check,
  Copy,
  Mic,
  MicOff,
  Archive,
  Download,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  History,
  Search,
  Megaphone,
  Bookmark,
  Send,
  Edit3,
  Trash2,
  EyeOff,
  BookOpen,
  HelpCircle,
  MinusCircle,
  Square,
  MessageSquare,
} from 'lucide-react';
import {
  AppSettings,
  MemberAccount,
  defaultRoleTabAccess,
  getManageableAccounts,
} from '../../types';
import type { SipRoleKey } from '../../types';
import {
  ANTRAG_TYPE_CONFIG,
  AntragType,
  DirectMessagePriority,
  SipAntrag,
  SipDirectMessage,
  SipNotification,
  SipSession,
  VoteType,
} from '../types';
import { sipRealtime } from '../sipRealtime';
import { VoteRecommendationBanner } from './VoteRecommendationBanner';
import { AntragCard } from './AntragCard';
import { BlurryMotionModal } from './BlurryMotionModal';
import { DirectMessageOverlayModal, DirectMessageComposerModal } from './DirectMessageModal';
import { NewAntragModal } from './NewAntragModal';
import { EditAntragModal } from './EditAntragModal';
import { MotionParserModal } from './MotionParserModal';
import { MemeFeedTab } from './MemeFeedTab';
import { SipArchiveView } from './SipArchiveView';
import { PastMotionsTab, PastAntragCard } from './tabs/PastMotionsTab';
import { LocalDocumentsTab } from './tabs/LocalDocumentsTab';
import { GeschaeftsordnungTab } from './tabs/GeschaeftsordnungTab';
import { SipSidebarNav } from './navigation/SipSidebarNav';
import { SipTopControlBar } from './navigation/SipTopControlBar';
import { MemberPlenumView } from './plenum/MemberPlenumView';
import { downloadSipProtocol } from '../utils/protocolExporter';
import { cleanSubMotionTitle } from '../utils/sipAutoImporter';
import suLogo from '../../assets/su-logo.png';
import { comparePeopleByLastName } from '../utils/sortPeople';

export { PastAntragCard };

interface SipMainViewProps {
  settings: AppSettings;
  currentMember: MemberAccount | null;
  isAdminUnlocked: boolean;
}

export type SipSubTab = 'antraege' | 'past_antraege' | 'drive' | 'memes' | 'archive' | 'go';
export const SipMainView: React.FC<SipMainViewProps> = ({
  settings,
  currentMember,
  isAdminUnlocked,
}) => {
  const [session, setSession] = useState<SipSession>(() => sipRealtime.getSession());
  const [currentSubTab, setCurrentSubTab] = useState<SipSubTab>('antraege');
  const [viewMode, setViewMode] = useState<'strategy' | 'member' | 'guest'>('strategy');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const isStrategieLeader =
    isAdminUnlocked || currentMember?.role === 'strategie' || currentMember?.role === 'admin';
  // Nur der echte Administrator (nicht Strategieführung, nicht Mitglieder, nicht Gäste)
  const isStrictAdmin = currentMember?.role === 'admin';
  const isStrategyView = isStrategieLeader && viewMode === 'strategy';
  const isMemberPreview = isStrategieLeader && viewMode === 'member';
  const isGuestPreview = isStrategieLeader && viewMode === 'guest';
  const isStrategieLeaderRef = useRef(isStrategieLeader);
  useEffect(() => {
    isStrategieLeaderRef.current = isStrategieLeader;
  }, [isStrategieLeader]);

  // Modals & Popups
  const [activeBlurAntrag, setActiveBlurAntrag] = useState<SipAntrag | null>(null);
  const [activeDirectMessagePopup, setActiveDirectMessagePopup] = useState<SipDirectMessage | null>(
    null,
  );
  const [showDirectMessageModal, setShowDirectMessageModal] = useState(false);
  const [editingDirectMessageDraft, setEditingDirectMessageDraft] =
    useState<SipDirectMessage | null>(null);
  const [confirmActivateAntrag, setConfirmActivateAntrag] = useState<SipAntrag | null>(null);
  const [showCloseConfirmation, setShowCloseConfirmation] = useState(false);
  const [closeConfirmationAntragId, setCloseConfirmationAntragId] = useState<string | null>(null);
  const [showNewAntragModal, setShowNewAntragModal] = useState(false);
  const [newAntragPreset, setNewAntragPreset] = useState<{
    defaultType?: AntragType;
    parentAntrag?: SipAntrag | null;
  } | null>(null);
  const [editingAntrag, setEditingAntrag] = useState<SipAntrag | null>(null);
  const [isSubAntragOrderModalOpen, setIsSubAntragOrderModalOpen] = useState(false);
  const [draftSubAntragOrder, setDraftSubAntragOrder] = useState<string[]>([]);
  const [draggedSubAntragId, setDraggedSubAntragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; after: boolean } | null>(null);
  const orderItemRefs = useRef(new Map<string, HTMLDivElement>());
  const previousOrderRects = useRef(new Map<string, DOMRect>());

  useLayoutEffect(() => {
    const previousRects = previousOrderRects.current;
    previousOrderRects.current = new Map();

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    for (const [id, element] of orderItemRefs.current) {
      const previous = previousRects.get(id);
      if (!previous) continue;

      const current = element.getBoundingClientRect();
      const deltaX = previous.left - current.left;
      const deltaY = previous.top - current.top;

      if (deltaX === 0 && deltaY === 0) continue;

      element.animate(
        [{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: 'translate(0, 0)' }],
        { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      );
    }
  }, [draftSubAntragOrder]);
  const [showParserModal, setShowParserModal] = useState(false);
  const [hasCopiedHeroRede, setHasCopiedHeroRede] = useState(false);
  const [isHeroTextExpanded, setIsHeroTextExpanded] = useState(false);

  // Filter
  const [subAntragTypeFilter, setSubAntragTypeFilter] = useState<AntragType | 'ALL' | 'UNCLAIMED'>(
    'ALL',
  );
  const [claimFilter, setClaimFilter] = useState<'ALL' | 'FREE' | 'MINE' | 'CLAIMED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Live Toast Notifications
  const [activeToast, setActiveToast] = useState<SipNotification | null>(null);

  const currentUserName =
    currentMember?.name || (isAdminUnlocked ? 'Administrator' : 'Gast-Mitglied');
  const currentUserIdentifier = currentMember?.username || currentUserName;

  const currentUserIdentityRef = useRef({
    username: currentMember?.username || '',
    name: currentUserName,
  });
  useEffect(() => {
    currentUserIdentityRef.current = {
      username: currentMember?.username || '',
      name: currentUserName,
    };
  }, [currentMember?.username, currentUserName]);

  function getDismissedMessageKeys(): Set<string> {
    try {
      const raw = localStorage.getItem('sip_dismissed_direct_messages_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed);
      }
    } catch (e) {}
    return new Set();
  }

  function markDirectMessageDismissed(msg: SipDirectMessage) {
    try {
      const set = getDismissedMessageKeys();
      const key = `${msg.id}_${msg.publishedAt || msg.updatedAt}`;
      set.add(key);
      const arr = Array.from(set).slice(-50);
      localStorage.setItem('sip_dismissed_direct_messages_v1', JSON.stringify(arr));
    } catch (e) {}
  }

  function shouldShowDirectMessageOverlay(msg: SipDirectMessage): boolean {
    const key = `${msg.id}_${msg.publishedAt || msg.updatedAt}`;
    const dismissed = getDismissedMessageKeys();
    if (dismissed.has(key)) return false;

    // Dem erstellenden/veröffentlichenden User diese Nachricht NIEMALS als Overlay anzeigen
    const myUsername = (currentUserIdentityRef.current.username || '').trim().toLowerCase();
    const myName = (currentUserIdentityRef.current.name || '').trim().toLowerCase();
    const createdBy = (msg.createdBy || '').trim().toLowerCase();
    const publishedBy = (msg.publishedBy || '').trim().toLowerCase();
    const author = (msg.author || '').trim().toLowerCase();

    if (myUsername && (createdBy === myUsername || publishedBy === myUsername)) {
      return false;
    }
    if (myName && (createdBy === myName || publishedBy === myName || author === myName)) {
      return false;
    }
    return true;
  }

  // Initialize Realtime & Pocketbase
  useEffect(() => {
    sipRealtime.init(settings);

    const unsubSession = sipRealtime.subscribe((newSession) => {
      setSession(newSession);
      if (newSession.activeDirectMessage) {
        if (shouldShowDirectMessageOverlay(newSession.activeDirectMessage)) {
          setActiveDirectMessagePopup(newSession.activeDirectMessage);
        } else {
          setActiveDirectMessagePopup(null);
        }
      } else {
        setActiveDirectMessagePopup(null);
      }
    });

    const unsubBlur = sipRealtime.onBlurPopup((antrag) => {
      // WICHTIG: Das Blurry Overlay soll NUR auf den Bildschirmen der Mitglieder aufploppen,
      // NIEMALS auf dem Bildschirm der Strategieführung!
      if (!isStrategieLeaderRef.current) {
        setActiveBlurAntrag(antrag);
      }
    });

    const unsubDirectMsg = sipRealtime.onDirectMessagePopup((msg) => {
      if (shouldShowDirectMessageOverlay(msg)) {
        setActiveDirectMessagePopup(msg);
      }
    });

    let toastTimer: any = null;
    const unsubNotif = sipRealtime.onNotification((notif) => {
      setActiveToast(notif);
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        setActiveToast((current) => (current?.id === notif.id ? null : current));
      }, 6000);
    });

    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      unsubSession();
      unsubBlur();
      unsubDirectMsg();
      unsubNotif();
    };
  }, [settings]);

  // Anträge filtern - Alle Mitglieder sehen alle Anträge und deren aktuellen Prüfstatus
  const filteredAntraege = useMemo(() => {
    return session.antraege.filter((item) => {
      if (claimFilter === 'FREE' && item.claimedBy) {
        return false;
      }
      if (claimFilter === 'MINE' && item.claimedBy !== currentUserName) {
        return false;
      }
      if (claimFilter === 'CLAIMED' && !item.claimedBy) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesContent = item.content.toLowerCase().includes(q);
        const matchesAuthor = item.author.toLowerCase().includes(q);
        const matchesClaimed = (item.claimedBy || '').toLowerCase().includes(q);
        const matchesLine = (item.lineOrParagraph || '').toLowerCase().includes(q);
        return matchesTitle || matchesContent || matchesAuthor || matchesClaimed || matchesLine;
      }

      return true;
    });
  }, [session.antraege, claimFilter, searchQuery, currentUserName]);

  // Aktuell im Plenum aufgerufener Antrag
  const activeAntrag = useMemo(() => {
    if (session.activeAntragId) {
      const found = session.antraege.find((a) => a.id === session.activeAntragId);
      if (found) return found;
    }
    return session.antraege.find((a) => a.isActive) || null;
  }, [session.activeAntragId, session.antraege]);

  const closeConfirmationAntrag =
    session.antraege.find((a) => a.id === closeConfirmationAntragId) ?? activeAntrag;

  // Timer & Fadeout für aktiven Antrag bei Entscheidung (ANGENOMMEN / ABGELEHNT)
  const [decisionNow, setDecisionNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const hasRunningDecisionTimer = session.antraege.some(
      (a) =>
        (a.id === activeAntrag?.id || a.parentAntragId === activeAntrag?.id) &&
        a.plenumResult &&
        a.plenumResultAt,
    );

    if (!hasRunningDecisionTimer) return;

    const interval = setInterval(() => setDecisionNow(Date.now()), 100);
    return () => clearInterval(interval);
  }, [session.antraege, activeAntrag?.id]);

  const DECISION_FADE_DURATION_MS = 3000; // 3 Sekunden (Fadeouttimer)
  const decisionElapsedMs =
    activeAntrag?.plenumResult && activeAntrag?.plenumResultAt
      ? Math.max(0, decisionNow - new Date(activeAntrag.plenumResultAt).getTime())
      : 0;
  const isDecisionExpired = decisionElapsedMs >= DECISION_FADE_DURATION_MS;
  const decisionRemainingSeconds = Math.max(
    0,
    Math.ceil((DECISION_FADE_DURATION_MS - decisionElapsedMs) / 1000),
  );
  // Linearer Übergang von 1 auf 0 über 3 Sekunden
  const decisionOpacity = 1;

  // Nach bestätigtem Timerstart den Hauptantrag nach 3 Sekunden schließen. Das übernimmt das Gerät,
  // das den Timer gestartet hat. Andere Leitungsgeräte springen erst 5 Sekunden später ein (z. B.
  // wenn es offline ist), damit nicht mehrere Geräte gleichzeitig speichern.
  const closeTimerStartedForRef = useRef<string | null>(null);
  const shouldCloseNow =
    isDecisionExpired &&
    (closeTimerStartedForRef.current === activeAntrag?.id ||
      decisionElapsedMs >= DECISION_FADE_DURATION_MS + 5000);
  useEffect(() => {
    if (
      isStrategieLeader &&
      activeAntrag?.plenumResult &&
      activeAntrag.plenumResultAt &&
      shouldCloseNow
    ) {
      void sipRealtime.clearActiveAntrag(settings, activeAntrag.id);
    }
  }, [
    isStrategieLeader,
    activeAntrag?.id,
    activeAntrag?.plenumResult,
    activeAntrag?.plenumResultAt,
    shouldCloseNow,
    settings,
  ]);

  // Sobald ein Antrag ausgefadet ist (oder kein aktiver Antrag vorhanden ist),
  // wird auch die Abstimmungsempfehlung sofort auf 'KEINE' zurückgesetzt.
  const effectiveRecommendation = useMemo(() => {
    if (activeAntrag?.plenumResult && isDecisionExpired) {
      return {
        type: 'KEINE' as const,
        note: '',
        updatedAt: new Date().toISOString(),
        updatedBy: 'Strategieführung',
        isPublished: false,
      };
    }
    return session.voteRecommendation;
  }, [activeAntrag?.plenumResult, isDecisionExpired, session.voteRecommendation]);

  const effectiveRoleTabAccess = settings.roleTabAccess ?? defaultRoleTabAccess;

  const activeRole: SipRoleKey = isGuestPreview
    ? 'gast'
    : isMemberPreview
      ? 'mitglied'
      : isAdminUnlocked || currentMember?.role === 'admin'
        ? 'admin'
        : isStrategyView || currentMember?.role === 'strategie'
          ? 'strategie'
          : currentMember?.isExternal
            ? 'gast'
            : currentMember?.role === 'mitglied'
              ? 'mitglied'
              : 'gast';

  const tabAccess = effectiveRoleTabAccess[activeRole];
  const canSeeTab = (tab: SipSubTab) => activeRole === 'admin' || !!tabAccess?.[tab]?.visible;

  const canEditTab = (tab: SipSubTab) => activeRole === 'admin' || !!tabAccess?.[tab]?.editable;

  // Gäste dürfen Nebenanträge und Wortmeldungen einreichen, aber keine Hauptanträge
  const canSubmitAntrag = activeRole === 'gast' || canEditTab('antraege');
  const canSubmitMainMotion = activeRole !== 'gast';

  const canViewPastAntraege = canSeeTab('past_antraege');
  const canViewMemes = canSeeTab('memes');

  useEffect(() => {
    if (canSeeTab(currentSubTab)) return;

    const firstVisibleTab = (
      ['antraege', 'past_antraege', 'drive', 'memes', 'archive', 'go'] as SipSubTab[]
    ).find(canSeeTab);

    setCurrentSubTab(firstVisibleTab ?? 'antraege');
  }, [currentSubTab, tabAccess]);

  useEffect(() => {
    if (currentSubTab === 'go') {
      const hasGo = session.uploadedDocuments?.some((doc) => doc.doc_type === 'go');
      if (!hasGo) {
        void sipRealtime.ensureDocumentsLoaded(session.id, settings);
      }
    }
  }, [currentSubTab, session.id, session.uploadedDocuments, settings]);

  // 1. Hauptanträge im Plenum (nur Typ HAUPTANTRAG, die noch nicht entschieden/ausgefadet sind)
  // Strikte parlamentarische Reihung nach orderIndex
  const hauptAntraege = useMemo(() => {
    return filteredAntraege
      .filter((item) => {
        if (item.type !== 'HAUPTANTRAG') return false;
        // In der Normalansicht sind ausgefadete/entschiedene Anträge nicht mehr sichtbar
        if (item.plenumResult) return false;
        return true;
      })
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  }, [filteredAntraege]);

  // Vergangene Hauptanträge (vom Plenum entschieden & ausgefadet)
  const pastHauptAntraege = useMemo(() => {
    return (session.antraege || [])
      .filter((a) => {
        if (a.type !== 'HAUPTANTRAG') return false;
        if (!a.plenumResult) return false;
        // Wenn noch im 3s-Fadeout und aktiv, bleibt er noch kurz im aktiven Live-Block der Normalansicht
        if (a.id === activeAntrag?.id && !isDecisionExpired) return false;
        return true;
      })
      .sort((a, b) => {
        const timeA = a.plenumResultAt ? new Date(a.plenumResultAt).getTime() : 0;
        const timeB = b.plenumResultAt ? new Date(b.plenumResultAt).getTime() : 0;
        return timeB - timeA;
      });
  }, [session.antraege, activeAntrag?.id, isDecisionExpired]);

  // Anträge zur Prüfung für Strategieführung (während der Pause keine Nebenanträge zu vergangenen Hauptanträgen)
  const pendingAntraege = useMemo(() => {
    return session.antraege.filter((a) => {
      if (a.status !== 'pending_approval') return false;
      // Während der Pause (kein aktiver Antrag) sollen Nebenanträge zu vergangenen Hauptanträgen nicht aufscheinen
      if (!activeAntrag && (a.parentAntragId || a.type !== 'HAUPTANTRAG')) {
        return false;
      }
      // Wenn ein Hauptantrag aktiv ist, keine Nebenanträge zu anderen (vergangenen) Hauptanträgen
      if (activeAntrag && a.parentAntragId && a.parentAntragId !== activeAntrag.id) {
        return false;
      }
      return true;
    });
  }, [session.antraege, activeAntrag]);

  // Zähler für Anträge zur Prüfung
  const pendingCount = pendingAntraege.length;

  // Im Warteraum während der Pause: Nebenanträge zu vergangenen Hauptanträgen nicht aufscheinen lassen
  const warteraumAntraege = useMemo(() => {
    return session.antraege.filter((a) => {
      if (a.isPreFab || !a.id.startsWith('antrag_custom_')) return false;
      // Nebenanträge zu vergangenen Hauptanträgen während der Pause ausblenden:
      if (a.parentAntragId || a.type !== 'HAUPTANTRAG') return false;
      return true;
    });
  }, [session.antraege]);

  const SUB_ANTRAG_CATEGORY_ORDER: AntragType[] = [
    'AAA',
    'EA',
    'SA',
    'ENDE_DEBATTE',
    'ENDE_REDNER',
    'DIREKTE_FRAGE',
    'WM',
    'SONSTIGES',
  ];

  // Spezifisch zu diesem aktiven Hauptantrag eingereichte Nebenanträge (ÄA, EA, SA, WM)
  const activeSubAntraege = useMemo(() => {
    if (!activeAntrag) return [];

    const subs = session.antraege.filter((a) => {
      if (a.parentAntragId !== activeAntrag.id || a.type === 'HAUPTANTRAG') {
        return false;
      }

      if (a.plenumResult && a.plenumResultAt) {
        const elapsed = decisionNow - new Date(a.plenumResultAt).getTime();
        if (elapsed >= DECISION_FADE_DURATION_MS) return false;
      }

      return true;
    });

    return [...subs].sort((a, b) => {
      // 1. Manuelle Reihung (über das Verschieben-Modal, Indizes >= 1000)
      const aIsManual = typeof a.orderIndex === 'number' && a.orderIndex >= 1000;
      const bIsManual = typeof b.orderIndex === 'number' && b.orderIndex >= 1000;
      if (aIsManual && bIsManual && a.orderIndex !== b.orderIndex) {
        return (a.orderIndex as number) - (b.orderIndex as number);
      }
      if (aIsManual !== bIsManual) {
        return aIsManual ? -1 : 1;
      }

      // 2. Eigene / frisch eingereichte Nebenanträge ganz oben anzeigen
      const aIsCustom = !a.isPreFab && a.id.startsWith('antrag_custom_');
      const bIsCustom = !b.isPreFab && b.id.startsWith('antrag_custom_');

      if (isStrategieLeader && aIsCustom !== bIsCustom) return aIsCustom ? -1 : 1;

      if (!isStrategieLeader) {
        const aIsMine = aIsCustom && a.author === currentUserName;
        const bIsMine = bIsCustom && b.author === currentUserName;
        if (aIsMine !== bIsMine) return aIsMine ? -1 : 1;
        if (aIsCustom !== bIsCustom) return aIsCustom ? -1 : 1;
      }

      // 3. Parlamentarische Priorisierung nach Antragstyp (AAA vor EA vor SA vor ENDE_DEBATTE ...)
      const catIdxA = SUB_ANTRAG_CATEGORY_ORDER.indexOf(a.type);
      const catIdxB = SUB_ANTRAG_CATEGORY_ORDER.indexOf(b.type);
      const rankA = catIdxA === -1 ? 999 : catIdxA;
      const rankB = catIdxB === -1 ? 999 : catIdxB;
      if (rankA !== rankB) {
        return rankA - rankB;
      }

      // 4. Innerhalb desselben Typs: bei Custom nach Erstellung, sonst nach importiertem Index
      if (aIsCustom && bIsCustom) {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }

      return (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
    });
  }, [activeAntrag, session.antraege, isStrategieLeader, currentUserName, decisionNow]);

  const unfinishedSubAntraege = activeSubAntraege.filter(
    (antrag) =>
      antrag.type !== 'WM' &&
      antrag.status === 'approved' &&
      !antrag.plenumResult &&
      !antrag.notCalled,
  );

  const visibleSubAntraege = useMemo(() => {
    if (subAntragTypeFilter === 'ALL') {
      return activeSubAntraege;
    }

    if (subAntragTypeFilter === 'UNCLAIMED') {
      return activeSubAntraege.filter((antrag) => !antrag.claimedBy?.trim());
    }

    return activeSubAntraege.filter((antrag) => antrag.type === subAntragTypeFilter);
  }, [activeSubAntraege, subAntragTypeFilter]);

  // Live Counters für Header: Angenommene und Abgelehnte Anträge
  const acceptedCount = useMemo(
    () =>
      session.antraege.filter(
        (antrag) => antrag.type === 'HAUPTANTRAG' && antrag.plenumResult === 'ANGENOMMEN',
      ).length,
    [session.antraege],
  );

  const rejectedCount = useMemo(
    () =>
      session.antraege.filter(
        (antrag) => antrag.type === 'HAUPTANTRAG' && antrag.plenumResult === 'ABGELEHNT',
      ).length,
    [session.antraege],
  );
  // Handlers
  async function handleActivateAntrag(antragId: string) {
    await sipRealtime.activateAntrag(antragId, settings);
  }

  function handleClearActiveAntrag() {
    setCloseConfirmationAntragId(activeAntrag?.id ?? null);
    setShowCloseConfirmation(true);
  }

  async function confirmClearActiveAntrag() {
    const target = session.antraege.find((a) => a.id === closeConfirmationAntragId) ?? activeAntrag;

    setShowCloseConfirmation(false);
    setCloseConfirmationAntragId(null);

    if (!target?.plenumResult) return;

    closeTimerStartedForRef.current = target.id;
    await sipRealtime.startAntragCloseTimer(target.id, settings);
  }

  function handleDecideAntrag(antragId: string, decision: 'ANGENOMMEN' | 'ABGELEHNT') {
    if (antragId === activeAntrag?.id && unfinishedSubAntraege.length > 0) {
      alert(
        `Die Abstimmung ist noch nicht möglich. ${unfinishedSubAntraege.length} Nebenantrag/-anträge müssen zuerst abgestimmt oder als „Nicht aufgerufen“ markiert werden.`,
      );
      return;
    }

    sipRealtime.decideAntrag(antragId, decision, settings);
  }

  function handleUndoDecision(antragId: string) {
    void sipRealtime.undoDecision(antragId, currentUserName, settings);
  }

  function openSubAntragOrderModal() {
    setDraftSubAntragOrder(activeSubAntraege.map((antrag) => antrag.id));
    setIsSubAntragOrderModalOpen(true);
  }

  function moveSubAntragInDraft(sourceId: string, targetId: string, after: boolean) {
    if (!sourceId || sourceId === targetId) return;

    const next = [...draftSubAntragOrder];
    const sourceIndex = next.indexOf(sourceId);
    if (sourceIndex < 0 || !next.includes(targetId)) return;

    next.splice(sourceIndex, 1);
    const targetIndex = next.indexOf(targetId);
    next.splice(targetIndex + (after ? 1 : 0), 0, sourceId);

    if (next.every((id, index) => id === draftSubAntragOrder[index])) return;

    previousOrderRects.current = new Map(
      [...orderItemRefs.current.entries()].map(([id, element]) => [
        id,
        element.getBoundingClientRect(),
      ]),
    );

    setDraftSubAntragOrder(next);
  }

  async function saveSubAntragOrder() {
    const currentIds = activeSubAntraege.map((antrag) => antrag.id);
    const orderedIds = [
      ...draftSubAntragOrder.filter((id) => currentIds.includes(id)),
      ...currentIds.filter((id) => !draftSubAntragOrder.includes(id)),
    ];

    try {
      for (const [index, antragId] of orderedIds.entries()) {
        await sipRealtime.updateOrApproveAntrag(
          antragId,
          { orderIndex: (index + 1) * 1000 },
          settings,
        );
      }

      setIsSubAntragOrderModalOpen(false);
      setDraggedSubAntragId(null);
    } catch (error) {
      console.error('Nebenantragsreihenfolge konnte nicht gespeichert werden:', error);
      alert('Die neue Reihenfolge konnte nicht gespeichert werden.');
    }
  }

  function handleClaimAntrag(antragId: string, memberName?: string) {
    const targetUser = memberName || currentUserName;
    sipRealtime.claimAntrag(antragId, targetUser, settings);
  }

  function handleUnclaimAntrag(antragId: string) {
    sipRealtime.unclaimAntrag(antragId, currentUserName, settings);
  }

  function handleVoteRecommendationUpdate(rec: {
    type: VoteType;
    note: string;
    isPublished: boolean;
  }) {
    sipRealtime.setVoteRecommendation(
      {
        type: rec.type,
        note: rec.note,
        isPublished: rec.isPublished,
        updatedBy: currentUserName,
      },
      settings,
    );
  }

  async function handleCreateAntrag(
    antragData: Omit<SipAntrag, 'id' | 'isPreFab' | 'status' | 'createdAt'>,
  ) {
    if (!isStrategieLeader) {
      await sipRealtime.submitForApproval(antragData);
      return;
    }
    const created = sipRealtime.submitCustomAntrag(
      { ...antragData, claimedBy: antragData.claimedBy ?? null },
      settings,
    );
    // Strategieführung: direkt freigeben. Nicht auf das Speichern warten, das wird selbst wiederholt.
    void sipRealtime.updateOrApproveAntrag(created.id, { status: 'approved' }, settings);
  }

  function handleApproveAntrag(antragId: string) {
    sipRealtime.updateOrApproveAntrag(antragId, { status: 'approved' }, settings);
  }

  function handleRejectAntrag(antragId: string) {
    sipRealtime.updateOrApproveAntrag(antragId, { status: 'rejected' }, settings);
  }

  function handleSaveEditedAntrag(antragId: string, updates: Partial<SipAntrag>) {
    sipRealtime.updateOrApproveAntrag(antragId, updates, settings);
  }

  function handleDeleteAntrag(antragId: string) {
    sipRealtime.deleteAntrag(antragId, settings);
  }

  function handleImportAntraege(imported: SipAntrag[], strategyNotes?: string) {
    sipRealtime.importCombinedAntraegeAndStrategy(imported, strategyNotes, settings);
  }

  function handleUpdateDriveUrl(url: string) {
    if (!isStrictAdmin) return;
    sipRealtime.updateSessionMetadata({ driveFolderUrl: url }, settings);
  }

  async function handleAddMeme(meme: { author: string; imageUrl: string; caption: string }) {
    const saved = sipRealtime.addMeme(meme, settings);
    // Nur bei Mitgliedern kann der Server ablehnen. Bei der Leitung wird das Speichern wiederholt.
    if (!isStrategieLeader) await saved;
  }

  function handleReactMeme(memeId: string, emoji: string) {
    sipRealtime.toggleMemeReaction(memeId, emoji, currentUserName, settings);
  }

  const directMessages = session.directMessages || [];
  const draftDirectMessages = directMessages.filter((m) => m.status === 'draft');

  async function handleSaveDirectMessageDraft(data: {
    id?: string;
    title: string;
    content: string;
    author: string;
    priority: DirectMessagePriority;
  }) {
    await sipRealtime.saveDirectMessageDraft(
      {
        ...data,
        createdBy: currentUserIdentifier,
      },
      settings,
    );
  }

  async function handlePublishDirectMessage(data: {
    id?: string;
    title: string;
    content: string;
    author: string;
    priority: DirectMessagePriority;
  }) {
    await sipRealtime.publishDirectMessage(
      {
        ...data,
        createdBy: currentUserIdentifier,
        publishedBy: currentUserIdentifier,
      },
      settings,
    );
  }

  async function handlePublishExistingDirectMessage(messageId: string) {
    await sipRealtime.publishExistingDirectMessage(
      messageId,
      currentUserName,
      settings,
      currentUserIdentifier,
    );
  }

  async function handleDeleteDirectMessage(messageId: string) {
    await sipRealtime.deleteDirectMessage(messageId, settings);
  }

  async function handleClearActiveDirectMessage() {
    await sipRealtime.clearActiveDirectMessage(settings);
  }

  async function handleRestoreHauptAntrag(antragId: string) {
    const subAntraege = session.antraege.filter(
      (antrag) => antrag.parentAntragId === antragId && antrag.type !== 'HAUPTANTRAG',
    );

    const resetSubAntraege =
      subAntraege.length > 0 &&
      window.confirm(
        `Sollen auch die ${subAntraege.length} zugehörigen Nebenanträge zurückgesetzt werden?\n\n` +
          '„OK“ setzt Abstimmungsergebnisse und „Nicht aufgerufen“-Status zurück. ' +
          '„Abbrechen“ stellt nur den Hauptantrag wieder her.',
      );

    if (resetSubAntraege) {
      for (const subAntrag of subAntraege) {
        await sipRealtime.updateOrApproveAntrag(
          subAntrag.id,
          {
            plenumResult: null,
            plenumResultAt: null,
            notCalled: false,
          },
          settings,
        );
      }
    }

    await sipRealtime.updateOrApproveAntrag(
      antragId,
      { plenumResult: null, plenumResultAt: null, isActive: false },
      settings,
    );

    setCurrentSubTab('antraege');
  }
  return (
    <div className="w-full min-h-full bg-page text-fg">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 space-y-6">
        {/* Toast Notification for Claims / Recommendations / Submissions */}
        {activeToast && (
          <div
            className="fixed bottom-5 right-5 z-50 max-w-sm w-full bg-panel border border-line text-fg rounded-lg p-3.5"
          >
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-md shrink-0 bg-raised text-muted">
                {activeToast.type === 'claim' ? (
                  <UserCheck className="w-4 h-4 text-ok" />
                ) : activeToast.type === 'vote' ? (
                  <CheckCircle2 className="w-4 h-4 text-ok" />
                ) : (
                  <Radio className="w-4 h-4 text-muted" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold leading-snug text-fg">
                  {activeToast.title}
                </h4>
                <p className="text-sm text-muted mt-0.5 leading-relaxed">{activeToast.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveToast(null)}
                className="p-1 rounded-md text-muted hover:text-fg hover:bg-raised transition-colors shrink-0 cursor-pointer"
                title="Schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Vollbild-Overlay für Direktnachrichten der Strategieführung auf allen Geräten */}
        {activeDirectMessagePopup && (
          <DirectMessageOverlayModal
            message={activeDirectMessagePopup}
            onDismiss={() => {
              markDirectMessageDismissed(activeDirectMessagePopup);
              setActiveDirectMessagePopup(null);
            }}
          />
        )}

        {/* Blurry Screen Modal: NUR für Mitglieder-Accounts, NIEMALS für die Strategieführung */}
        {activeBlurAntrag && !isStrategieLeader && (
          <BlurryMotionModal
            antrag={activeBlurAntrag}
            onViewNow={() => {
              setActiveBlurAntrag(null);
              setCurrentSubTab('antraege');
              // Scroll to antrag
              setTimeout(() => {
                const el = document.getElementById(`antrag-${activeBlurAntrag.id}`);
                if (el) {
                  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
              }, 100);
            }}
            onDismiss={() => setActiveBlurAntrag(null)}
          />
        )}

        {/* Bestätigungsfenster: Antrag im Plenum aufrufen */}
        {confirmActivateAntrag && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
            <div className="relative w-full max-w-lg bg-panel border border-line rounded-lg p-5 text-fg">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-9 h-9 rounded-md bg-raised text-fg flex items-center justify-center shrink-0">
                  <Play className="w-4 h-4 fill-current" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-fg">Antrag im Plenum aufrufen?</h3>
                  <p className="text-sm text-muted">
                    Wird auf allen Geräten der Delegierten live geschaltet
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-md bg-page space-y-1.5 mb-4">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-sm font-medium bg-raised text-muted">
                    {ANTRAG_TYPE_CONFIG[confirmActivateAntrag.type]?.shortLabel}
                  </span>
                  {confirmActivateAntrag.lineOrParagraph && (
                    <span className="text-sm text-muted font-mono">
                      {confirmActivateAntrag.lineOrParagraph}
                    </span>
                  )}
                  {confirmActivateAntrag.claimedBy && (
                    <span className="inline-flex items-center gap-1 text-sm text-muted font-medium ml-auto">
                      <Mic className="w-3 h-3 text-muted" />
                      <span>{confirmActivateAntrag.claimedBy}</span>
                    </span>
                  )}
                </div>
                <h4 className="font-semibold text-sm text-fg">
                  {confirmActivateAntrag.title}
                </h4>
                <p className="text-sm text-muted line-clamp-3">
                  "{confirmActivateAntrag.content}"
                </p>
              </div>

              <div className="p-3 rounded-md bg-page text-sm text-muted mb-5 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-muted" />
                <span className="leading-relaxed">
                  Soll dieser Antrag nun auf allen Geräten angezeigt werden? Das
                  Blurry-Vollbildoverlay öffnet sich sofort auf allen Bildschirmen im Plenum.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmActivateAntrag(null)}
                  className="px-3.5 py-2 rounded-md text-sm font-medium border border-control bg-transparent hover:bg-raised text-muted hover:text-fg transition-colors cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = confirmActivateAntrag;
                    setConfirmActivateAntrag(null);
                    if (target) {
                      await handleActivateAntrag(target.id);
                    }
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-accent-500 hover:bg-accent-400 text-on-accent font-semibold text-sm transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Ja, auf allen Geräten aufrufen</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {showCloseConfirmation && closeConfirmationAntrag && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
            <div className="w-full max-w-md rounded-lg border border-line bg-panel p-5 text-fg">
              <h3 className="mb-1.5 text-base font-semibold text-fg">Schließ-Timer starten?</h3>
              <p className="mb-5 text-sm text-muted">
                „{closeConfirmationAntrag.title}“ wird nach dem Timer geschlossen. Möchtest du den
                Timer starten?{' '}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCloseConfirmation(false);
                    setCloseConfirmationAntragId(null);
                  }}
                  className="rounded-md px-3.5 py-2 text-sm font-medium border border-control bg-transparent hover:bg-raised text-muted hover:text-fg transition-colors cursor-pointer"
                >
                  Nein, offen lassen
                </button>
                <button
                  type="button"
                  onClick={() => void confirmClearActiveAntrag()}
                  className="rounded-md bg-accent-500 hover:bg-accent-400 px-3.5 py-2 text-sm font-semibold text-on-accent transition-colors cursor-pointer"
                >
                  Ja, Timer starten
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modals for Custom Motion, Edit Motion, Parser */}
        {showNewAntragModal && (
          <NewAntragModal
            currentUserName={currentUserName}
            assigneeOptions={[
              ...new Set(
                getManageableAccounts(settings.memberAccounts ?? [])
                  .map((member) => member.name.trim())
                  .filter(Boolean),
              ),
            ].sort(comparePeopleByLastName)}
            isStrategieLeader={isStrategieLeader}
            canSubmitMainMotion={canSubmitMainMotion}
            parentAntrag={newAntragPreset?.parentAntrag}
            defaultType={newAntragPreset?.defaultType || 'AAA'}
            onClose={() => {
              setShowNewAntragModal(false);
              setNewAntragPreset({ defaultType: 'HAUPTANTRAG' });
            }}
            onSubmit={handleCreateAntrag}
          />
        )}

        {editingAntrag && (
          <EditAntragModal
            antrag={editingAntrag}
            onClose={() => setEditingAntrag(null)}
            onSave={handleSaveEditedAntrag}
            onDelete={handleDeleteAntrag}
          />
        )}

        {showParserModal && (
          <MotionParserModal
            onClose={() => setShowParserModal(false)}
            onImport={handleImportAntraege}
            initialDriveUrl={session.driveFolderUrl}
          />
        )}

        {showDirectMessageModal && (
          <DirectMessageComposerModal
            currentUserName={currentUserName}
            directMessages={directMessages}
            activeDirectMessage={session.activeDirectMessage || null}
            initialDraft={editingDirectMessageDraft}
            onClose={() => {
              setShowDirectMessageModal(false);
              setEditingDirectMessageDraft(null);
            }}
            onSaveDraft={handleSaveDirectMessageDraft}
            onPublishNow={handlePublishDirectMessage}
            onPublishExisting={handlePublishExistingDirectMessage}
            onDeleteMessage={handleDeleteDirectMessage}
            onClearActiveOverlay={handleClearActiveDirectMessage}
          />
        )}

        {isSubAntragOrderModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="subantrag-order-title"
              className="w-full max-w-xl rounded-lg border border-line bg-panel p-5 text-fg"
            >
              <h2 id="subantrag-order-title" className="mb-1 text-base font-semibold text-fg">
                Nebenanträge verschieben
              </h2>
              <p className="mb-4 text-sm text-muted">
                Ziehe die Überschriften in die gewünschte Reihenfolge.
              </p>

              <div className="max-h-[60vh] space-y-1.5 overflow-y-auto">
                {draftSubAntragOrder.map((antragId) => {
                  const antrag = activeSubAntraege.find((item) => item.id === antragId);
                  if (!antrag) return null;

                  return (
                    <div
                      key={antrag.id}
                      ref={(element) => {
                        if (element) orderItemRefs.current.set(antrag.id, element);
                        else orderItemRefs.current.delete(antrag.id);
                      }}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', antrag.id);
                        setDraggedSubAntragId(antrag.id);
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';

                        const sourceId =
                          draggedSubAntragId || event.dataTransfer.getData('text/plain');
                        if (!sourceId || sourceId === antrag.id) return;

                        const rect = event.currentTarget.getBoundingClientRect();
                        const after = event.clientY > rect.top + rect.height / 2;

                        setDropTarget({ id: antrag.id, after });
                        moveSubAntragInDraft(sourceId, antrag.id, after);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        setDraggedSubAntragId(null);
                        setDropTarget(null);
                      }}
                      onDragEnd={() => {
                        setDraggedSubAntragId(null);
                        setDropTarget(null);
                      }}
                      className={`relative cursor-grab rounded-md bg-page px-3.5 py-2.5 text-sm font-medium text-fg hover:bg-raised transition-colors active:cursor-grabbing ${
                        draggedSubAntragId === antrag.id ? 'opacity-40' : ''
                      } ${
                        dropTarget?.id === antrag.id
                          ? dropTarget.after
                            ? 'border-b-2 border-b-accent-500'
                            : 'border-t-2 border-t-accent-500'
                          : ''
                      }`}
                    >
                      {cleanSubMotionTitle(antrag.title)}
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsSubAntragOrderModalOpen(false)}
                  className="rounded-md px-3.5 py-2 text-sm font-medium border border-control bg-transparent hover:bg-raised text-muted hover:text-fg transition-colors cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  onClick={() => void saveSubAntragOrder()}
                  className="rounded-md bg-accent-500 hover:bg-accent-400 px-3.5 py-2 text-sm font-semibold text-on-accent transition-colors cursor-pointer"
                >
                  Speichern
                </button>
              </div>
            </section>
          </div>
        )}

        {/* Top Banner / SiP Control Bar */}
        <SipTopControlBar
          sessionTitle={session.title}
          acceptedCount={acceptedCount}
          rejectedCount={rejectedCount}
          currentUserName={currentUserName}
          isStrategyView={isStrategyView}
          isStrategieLeader={isStrategieLeader}
          viewMode={viewMode}
          onSelectViewMode={(mode) => {
            setViewMode(mode);
            setCurrentSubTab('antraege');
          }}
          onExportProtocol={() => downloadSipProtocol(session)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Prominent Vote Recommendation Banner (Always visible in Plenum) */}
        <VoteRecommendationBanner
          recommendation={effectiveRecommendation}
          isStrategieLeader={isStrategyView}
          onUpdateRecommendation={handleVoteRecommendationUpdate}
        />

        {isStrategyView && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              {canEditTab('antraege') && isStrategyView && (
                <button
                  type="button"
                  onClick={() => {
                    setNewAntragPreset(null);
                    setShowNewAntragModal(true);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-accent-500 hover:bg-accent-400 text-on-accent font-semibold text-sm transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Neuen Antrag schreiben</span>
                </button>
              )}

              {canEditTab('antraege') && isStrategyView && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDirectMessageDraft(null);
                    setShowDirectMessageModal(true);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-control bg-transparent hover:bg-panel text-muted hover:text-fg font-medium text-sm transition-colors cursor-pointer"
                >
                  <Megaphone className="w-4 h-4 text-muted" />
                  <span>Direktnachricht schreiben</span>
                </button>
              )}

              {activeAntrag && activeSubAntraege.length > 1 && canEditTab('antraege') && (
                <button
                  type="button"
                  onClick={openSubAntragOrderModal}
                  className="flex items-center gap-1.5 rounded-md border border-control bg-transparent hover:bg-panel px-3.5 py-2 text-sm font-medium text-muted hover:text-fg transition-colors cursor-pointer"
                >
                  <Edit3 className="h-4 w-4 text-muted" />
                  <span>Verschieben</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main Content Area with Collapsible Left Sidebar */}
        <div className="flex flex-col md:flex-row items-start gap-6">
          <SipSidebarNav
            currentSubTab={currentSubTab}
            onSelectTab={setCurrentSubTab}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            canSeeTab={canSeeTab}
            pastMotionsCount={pastHauptAntraege.length}
            memesCount={session.memes.length}
          />

          {/* Right Main Content Pane */}
          <main className="flex-1 min-w-0 w-full space-y-6">
            {/* Subtab 1: Anträge & Wortmeldungen */}
            {currentSubTab === 'antraege' && canSeeTab('antraege') && (
              <div className="space-y-6">
                {/* ========================================================================= */}
                {/* A: STRATEGIEFÜHRUNGS-VIEW (Alle Anträge untereinander sichtbar & aufrufbar) */}
                {/* ========================================================================= */}
                {isStrategyView ? (
                  <div className="space-y-6">
                    {/* Active Plenum Banner & Sub-Motions for Leadership */}
                    {activeAntrag && (
                      <div
                        style={{
                          opacity: decisionOpacity,
                          transition: 'opacity 0.1s linear',
                        }}
                        className="space-y-6"
                      >
                        <div
                          className={`border rounded-lg p-4 sm:p-5 bg-panel flex flex-col gap-3 transition-colors duration-150 ${
                            activeAntrag.plenumResult === 'ANGENOMMEN'
                              ? 'border-ok/40'
                              : activeAntrag.plenumResult === 'ABGELEHNT'
                                ? 'border-no/40'
                                : 'border-line'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start sm:items-center gap-3">
                              <span className="relative flex h-4 w-4 shrink-0 items-center justify-center mt-0.5 sm:mt-0">
                                {activeAntrag.plenumResult === 'ANGENOMMEN' ? (
                                  <Check className="w-4 h-4 text-ok stroke-[2.5]" />
                                ) : activeAntrag.plenumResult === 'ABGELEHNT' ? (
                                  <X className="w-4 h-4 text-no stroke-[2.5]" />
                                ) : (
                                  <span className="relative inline-flex rounded-full h-2 w-2 bg-ok"></span>
                                )}
                              </span>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-sm font-semibold uppercase tracking-wider ${
                                      activeAntrag.plenumResult === 'ANGENOMMEN'
                                        ? 'text-ok'
                                        : activeAntrag.plenumResult === 'ABGELEHNT'
                                          ? 'text-no'
                                          : 'text-muted'
                                    }`}
                                  >
                                    {activeAntrag.plenumResult === 'ANGENOMMEN'
                                      ? 'Antrag vom Plenum ANGENOMMEN'
                                      : activeAntrag.plenumResult === 'ABGELEHNT'
                                        ? 'Antrag vom Plenum ABGELEHNT'
                                        : 'Aktuell auf allen Geräten im Plenum aktiv'}
                                  </span>
                                </div>
                                <h3 className="text-base sm:text-lg font-semibold text-fg mt-0.5">
                                  {activeAntrag.title}
                                </h3>
                                {activeAntrag.claimedBy && (
                                  <p className="inline-flex items-center gap-1.5 text-sm text-muted font-medium mt-1">
                                    <Mic className="w-3.5 h-3.5 text-muted" />
                                    <span>Redner:in: {activeAntrag.claimedBy}</span>
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Action Buttons: ANGENOMMEN & ABGELEHNT oder Countdown */}
                            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                              {!activeAntrag.plenumResult ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDecideAntrag(activeAntrag.id, 'ANGENOMMEN')}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-ok/15 hover:bg-ok/25 text-ok border border-ok/35 font-semibold text-sm transition-colors cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5 text-ok stroke-[2.5]" />
                                    <span>ANGENOMMEN</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleDecideAntrag(activeAntrag.id, 'ABGELEHNT')}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-no/12 hover:bg-no/20 text-no border border-no/35 font-semibold text-sm transition-colors cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5 text-no stroke-[2.5]" />
                                    <span>ABGELEHNT</span>
                                  </button>
                                </>
                              ) : !activeAntrag.plenumResultAt ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleUndoDecision(activeAntrag.id)}
                                    title="Entscheidung zurücknehmen (z. B. nach einem Fehlklick)"
                                    className="rounded-md border border-control bg-transparent hover:bg-panel px-3 py-1.5 text-sm font-medium text-muted hover:text-fg transition-colors cursor-pointer"
                                  >
                                    Rückgängig
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleClearActiveAntrag}
                                    className="rounded-md border border-control bg-transparent hover:bg-raised px-3.5 py-1.5 text-sm font-semibold text-fg transition-colors cursor-pointer"
                                  >
                                    Schließen
                                  </button>
                                </>
                              ) : (
                                <span className="rounded-md bg-page px-3 py-1.5 text-sm font-medium text-muted">
                                  Schließt in {decisionRemainingSeconds}s...
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Nebenanträge zu diesem aktiven Hauptantrag (ohne zusätzlichen äußeren Kasten) */}
                        <div className="space-y-4 pt-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-line">
                            <div>
                              <h3 className="text-base font-semibold text-fg flex items-center gap-2">
                                <span>Nebenanträge zur laufenden Debatte</span>
                                <span className="px-2 py-0.5 rounded bg-panel border border-line text-muted text-sm font-medium">
                                  {visibleSubAntraege.length}
                                </span>
                              </h3>
                              <p className="text-sm text-muted mt-0.5">
                                Zusatzanträge & Wortmeldungen zu {activeAntrag.title} (ÄA, EA, SA,
                                WM)
                              </p>
                            </div>
                          </div>

                          {/* Option, eigene Nebenanträge zu erstellen (ohne verschachtelte graue Box) */}
                          {canEditTab('antraege') && !isGuestPreview && (
                            <div className="space-y-2">
                              <h4 className="text-sm font-semibold uppercase tracking-wider text-muted">
                                Eigenen Nebenantrag oder Wortmeldung erstellen
                              </h4>

                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewAntragPreset({
                                      defaultType: 'AAA',
                                      parentAntrag: activeAntrag,
                                    });
                                    setShowNewAntragModal(true);
                                  }}
                                  className="flex flex-col items-start justify-center p-3 rounded-md bg-panel hover:bg-raised border border-line hover:border-control text-fg transition-colors text-left cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                    <Edit3 className="w-3.5 h-3.5 text-muted" />
                                    <span>ÄA</span>
                                  </span>
                                  <span className="text-sm text-muted mt-0.5">
                                    Abänderungsantrag
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewAntragPreset({
                                      defaultType: 'DIREKTE_FRAGE',
                                      parentAntrag: activeAntrag,
                                    });
                                    setShowNewAntragModal(true);
                                  }}
                                  className="flex flex-col items-start justify-center p-3 rounded-md bg-panel hover:bg-raised border border-line hover:border-control text-fg transition-colors text-left cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                    <HelpCircle className="w-3.5 h-3.5 text-muted" />
                                    <span>Direkte Frage</span>
                                  </span>
                                  <span className="mt-0.5 text-sm text-muted">
                                    Frage zum Hauptantrag
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewAntragPreset({
                                      defaultType: 'EA',
                                      parentAntrag: activeAntrag,
                                    });
                                    setShowNewAntragModal(true);
                                  }}
                                  className="flex flex-col items-start justify-center p-3 rounded-md bg-panel hover:bg-raised border border-line hover:border-control text-fg transition-colors text-left cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                    <Plus className="w-3.5 h-3.5 text-muted" />
                                    <span>EA</span>
                                  </span>
                                  <span className="text-sm text-muted mt-0.5">
                                    Erweiterungsantrag
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewAntragPreset({
                                      defaultType: 'SA',
                                      parentAntrag: activeAntrag,
                                    });
                                    setShowNewAntragModal(true);
                                  }}
                                  className="flex flex-col items-start justify-center p-3 rounded-md bg-panel hover:bg-raised border border-line hover:border-control text-fg transition-colors text-left cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                    <MinusCircle className="w-3.5 h-3.5 text-muted" />
                                    <span>SA</span>
                                  </span>
                                  <span className="text-sm text-muted mt-0.5">
                                    Streichungsantrag
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewAntragPreset({
                                      defaultType: 'ENDE_DEBATTE',
                                      parentAntrag: activeAntrag,
                                    });
                                    setShowNewAntragModal(true);
                                  }}
                                  className="flex flex-col items-start justify-center p-3 rounded-md bg-panel hover:bg-raised border border-line hover:border-control text-fg transition-colors text-left cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                    <Square className="w-3.5 h-3.5 text-muted" />
                                    <span>Ende der Debatte</span>
                                  </span>
                                  <span className="text-sm text-muted mt-0.5">
                                    Debatte beenden
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewAntragPreset({
                                      defaultType: 'ENDE_REDNER',
                                      parentAntrag: activeAntrag,
                                    });
                                    setShowNewAntragModal(true);
                                  }}
                                  className="flex flex-col items-start justify-center p-3 rounded-md bg-panel hover:bg-raised border border-line hover:border-control text-fg transition-colors text-left cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                    <MicOff className="w-3.5 h-3.5 text-muted" />
                                    <span>Ende Redner:innenliste</span>
                                  </span>
                                  <span className="text-sm text-muted mt-0.5">
                                    Redeliste schließen
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewAntragPreset({
                                      defaultType: 'WM',
                                      parentAntrag: activeAntrag,
                                    });
                                    setShowNewAntragModal(true);
                                  }}
                                  className="flex flex-col items-start justify-center p-3 rounded-md bg-panel hover:bg-raised border border-line hover:border-control text-fg transition-colors text-left cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                    <MessageSquare className="w-3.5 h-3.5 text-muted" />
                                    <span>WM</span>
                                  </span>
                                  <span className="text-sm text-muted mt-0.5">
                                    Wortmeldung
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Filterleiste ohne zusätzlichen Kasten */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="mr-1.5 text-sm font-medium text-muted">
                              Nebenanträge filtern:
                            </span>

                            {(
                              [
                                'ALL',
                                'AAA',
                                'EA',
                                'SA',
                                'ENDE_DEBATTE',
                                'ENDE_REDNER',
                                'WM',
                                'UNCLAIMED',
                              ] as const
                            ).map((type) => {
                              const active = subAntragTypeFilter === type;

                              const colors = active
                                ? 'bg-raised text-fg border-control font-semibold'
                                : 'bg-transparent text-muted border-transparent hover:bg-panel hover:text-fg font-medium';

                              return (
                                <button
                                  key={type}
                                  type="button"
                                  onClick={() => setSubAntragTypeFilter(type)}
                                  aria-pressed={active}
                                  className={`rounded-md border px-2.5 py-1 text-sm transition-colors cursor-pointer ${colors}`}
                                >
                                  {type === 'ALL'
                                    ? 'Alle Typen'
                                    : type === 'UNCLAIMED'
                                      ? 'Ungeclaimt'
                                      : ANTRAG_TYPE_CONFIG[type]?.shortLabel || type}
                                </button>
                              );
                            })}
                          </div>

                          {/* Liste der Nebenanträge */}
                          {visibleSubAntraege.length === 0 ? (
                            <div className="py-6 text-center text-muted text-sm border-t border-line">
                              Keine Nebenanträge dieses Typs vorhanden
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {visibleSubAntraege.map((antrag) => (
                                <div key={antrag.id}>
                                  <AntragCard
                                    antrag={antrag}
                                    currentUserName={currentUserName}
                                    isStrategieLeader
                                    onClaim={handleClaimAntrag}
                                    onAssignClaim={(id, name) => handleClaimAntrag(id, name)}
                                    onUnclaim={handleUnclaimAntrag}
                                    onActivate={() => {}}
                                    onEdit={(a) => setEditingAntrag(a)}
                                    onDelete={handleDeleteAntrag}
                                    onApprove={handleApproveAntrag}
                                    onReject={handleRejectAntrag}
                                  />

                                  {isStrategyView &&
                                    antrag.status === 'approved' &&
                                    antrag.type !== 'WM' && (
                                      <div className="mt-1.5 flex items-center justify-end gap-1.5">
                                        {!antrag.plenumResult && !antrag.notCalled ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleDecideAntrag(antrag.id, 'ANGENOMMEN')
                                              }
                                              className="rounded-md bg-ok/15 hover:bg-ok/25 border border-ok/30 px-3 py-1.5 text-sm font-semibold text-ok transition-colors cursor-pointer"
                                            >
                                              Angenommen
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleDecideAntrag(antrag.id, 'ABGELEHNT')
                                              }
                                              className="rounded-md bg-no/12 hover:bg-no/20 border border-no/30 px-3 py-1.5 text-sm font-medium text-no transition-colors cursor-pointer"
                                            >
                                              Abgelehnt
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void sipRealtime.updateOrApproveAntrag(
                                                  antrag.id,
                                                  { notCalled: true },
                                                  settings,
                                                )
                                              }
                                              className="rounded-md border border-control bg-transparent hover:bg-panel px-3 py-1.5 text-sm font-medium text-muted hover:text-fg transition-colors cursor-pointer"
                                            >
                                              Nicht aufgerufen
                                            </button>
                                          </>
                                        ) : antrag.notCalled ? (
                                          <>
                                            <span className="px-2.5 py-1 text-sm font-medium text-muted">
                                              Nicht aufgerufen
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void sipRealtime.updateOrApproveAntrag(
                                                  antrag.id,
                                                  { notCalled: false },
                                                  settings,
                                                )
                                              }
                                              title="Markierung „Nicht aufgerufen“ zurücknehmen"
                                              className="rounded-md border border-control bg-transparent hover:bg-panel px-3 py-1.5 text-sm font-medium text-muted hover:text-fg transition-colors cursor-pointer"
                                            >
                                              Rückgängig
                                            </button>
                                          </>
                                        ) : !antrag.plenumResultAt ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => handleUndoDecision(antrag.id)}
                                              title="Entscheidung zurücknehmen (z. B. nach einem Fehlklick)"
                                              className="rounded-md border border-control bg-transparent hover:bg-panel px-3 py-1.5 text-sm font-medium text-muted hover:text-fg transition-colors cursor-pointer"
                                            >
                                              Rückgängig
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setCloseConfirmationAntragId(antrag.id);
                                                setShowCloseConfirmation(true);
                                              }}
                                              className="rounded-md border border-control bg-transparent hover:bg-raised px-3.5 py-1.5 text-sm font-semibold text-fg transition-colors cursor-pointer"
                                            >
                                              Schließen
                                            </button>
                                          </>
                                        ) : (
                                          <span className="text-sm font-medium text-muted">
                                            Schließt in{' '}
                                            {Math.max(
                                              0,
                                              Math.ceil(
                                                (DECISION_FADE_DURATION_MS -
                                                  (decisionNow -
                                                    new Date(antrag.plenumResultAt).getTime())) /
                                                  1000,
                                              ),
                                            )}
                                            s…
                                          </span>
                                        )}
                                      </div>
                                    )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {hauptAntraege.filter((antrag) => antrag.id !== activeAntrag?.id).length > 0 ? (
                      <div className="space-y-3 pt-2">
                        <div className="pb-2 border-b border-line">
                          <h3 className="text-sm font-semibold text-fg">
                            Weitere Hauptanträge ({hauptAntraege.filter((antrag) => antrag.id !== activeAntrag?.id).length})
                          </h3>
                        </div>
                        {hauptAntraege
                          .filter((antrag) => antrag.id !== activeAntrag?.id)
                          .map((antrag) => (
                            <AntragCard
                              key={antrag.id}
                              antrag={antrag}
                              currentUserName={currentUserName}
                              isStrategieLeader={true}
                              onClaim={handleClaimAntrag}
                              onAssignClaim={(id, name) => handleClaimAntrag(id, name)}
                              onUnclaim={handleUnclaimAntrag}
                              onActivate={() => setConfirmActivateAntrag(antrag)}
                              onEdit={(item) => setEditingAntrag(item)}
                              onDelete={handleDeleteAntrag}
                              onApprove={handleApproveAntrag}
                              onReject={handleRejectAntrag}
                            />
                          ))}
                      </div>
                    ) : (
                      <div className="py-6 text-center text-sm text-muted border-t border-line">
                        Keine weiteren offenen Hauptanträge.
                      </div>
                    )}
                  </div>
                ) : (
                  <MemberPlenumView
                    activeAntrag={activeAntrag}
                    decisionOpacity={decisionOpacity}
                    visibleSubAntraege={visibleSubAntraege}
                    warteraumAntraege={warteraumAntraege}
                    canSubmitAntrag={canSubmitAntrag}
                    currentUserName={currentUserName}
                    subAntragTypeFilter={subAntragTypeFilter}
                    onChangeSubAntragTypeFilter={setSubAntragTypeFilter}
                    onOpenNewAntragWithPreset={(preset) => {
                      setNewAntragPreset(preset);
                      setShowNewAntragModal(true);
                    }}
                    onClaimAntrag={handleClaimAntrag}
                    onUnclaimAntrag={handleUnclaimAntrag}
                    onEditAntrag={(a) => setEditingAntrag(a)}
                    onDeleteAntrag={handleDeleteAntrag}
                    onApproveAntrag={handleApproveAntrag}
                    onRejectAntrag={handleRejectAntrag}
                  />
                )}
              </div>
            )}

            {/* Subtab: Vergangene Anträge */}
            {currentSubTab === 'past_antraege' && canSeeTab('past_antraege') && (
              <PastMotionsTab
                pastHauptAntraege={pastHauptAntraege}
                allAntraege={session.antraege}
                canEditResults={isStrategyView}
                onSetResult={(id, result) =>
                  sipRealtime.updateOrApproveAntrag(id, { plenumResult: result }, settings)
                }
                onRestore={handleRestoreHauptAntrag}
              />
            )}

            {/* Subtab 3: Lokale Unterlagen & Importer (Nur für Admin zugänglich) */}
            {currentSubTab === 'drive' && canSeeTab('drive') && (
              <LocalDocumentsTab
                uploadedDocuments={session.uploadedDocuments || []}
                isStrictAdmin={isStrictAdmin}
                onOpenParser={() => setShowParserModal(true)}
              />
            )}

            {/* Subtab: Geschäftsordnung */}
            {currentSubTab === 'go' && canSeeTab('go') && (
              <GeschaeftsordnungTab
                uploadedDocuments={session.uploadedDocuments}
                onReloadDocuments={() => void sipRealtime.ensureDocumentsLoaded(session.id, settings)}
              />
            )}

            {/* Subtab 4: Meme-Feed */}
            {currentSubTab === 'memes' && canSeeTab('memes') && (
              <MemeFeedTab
                memes={session.memes}
                currentUserName={currentUserName}
                isStrategieLeader={isStrategieLeader}
                onAddMeme={handleAddMeme}
                onReactMeme={handleReactMeme}
                onDeleteMeme={(memeId) => sipRealtime.deleteMeme(memeId, settings)}
              />
            )}

            {/* Subtab 5: Archiv & Protokolle (nur Strategieführung & Admin) */}
            {currentSubTab === 'archive' && canSeeTab('archive') && (
              <SipArchiveView
                currentSession={session}
                settings={settings}
                currentUserName={currentUserName}
                onArchiveAndClearSession={async () => {
                  await sipRealtime.archiveAndClearCurrentSession(settings);
                }}
                onStartNewSession={async (options) => {
                  await sipRealtime.startNewSession(options, settings);
                }}
              />
            )}
          </main>
        </div>

        {/* Footer */}
        <footer className="pt-6 pb-2 text-center text-sm text-muted border-t border-line flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3">
          <span>Schüler:innenparlament (SiP)</span>
          <span className="hidden sm:inline text-muted">•</span>
          <span className="text-muted font-medium">© Elias Mathis</span>
        </footer>
      </div>
    </div>
  );
};
