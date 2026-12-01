import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { CheckCircle2, AlertCircle, Radio, User, Play, UserCheck, X, Mic, Megaphone } from 'lucide-react';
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
import { Button } from '../../components/ui/Button';
import { VoteRecommendationPanel } from './VoteRecommendationPanel';
import { AntragCard, LeaderActions } from './AntragCard';
import { MotionTypeTag } from './MotionTypeTag';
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
import { SipTabNav } from './navigation/SipTabNav';
import { SipSessionBar, ViewMode } from './navigation/SipSessionBar';
import { ActiveMotionPanel } from './plenum/ActiveMotionPanel';
import { MainMotionSection } from './plenum/MainMotionSection';
import { SubMotionSection } from './plenum/SubMotionSection';
import { isUnassignedSubMotion, needsDecision } from '../utils/subMotions';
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
  const [viewMode, setViewMode] = useState<ViewMode>('strategy');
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
    return session.antraege
      .filter((item) => {
        if (item.type !== 'HAUPTANTRAG') return false;
        // In der Normalansicht sind ausgefadete/entschiedene Anträge nicht mehr sichtbar
        if (item.plenumResult) return false;
        return true;
      })
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  }, [session.antraege]);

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

  // Während kein Hauptantrag aufgerufen ist: eingereichte Hauptanträge und Einreichungen ohne Hauptantrag
  const unassignedAntraege = useMemo(
    () => session.antraege.filter(isUnassignedSubMotion),
    [session.antraege],
  );
  const warteraumAntraege = useMemo(
    () => [
      ...session.antraege.filter(
        (a) => !a.isPreFab && a.id.startsWith('antrag_custom_') && a.type === 'HAUPTANTRAG',
      ),
      ...unassignedAntraege,
    ],
    [session.antraege, unassignedAntraege],
  );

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

  const unfinishedSubAntraege = activeSubAntraege.filter(needsDecision);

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

  function openNewAntrag(defaultType: AntragType, parentAntrag?: SipAntrag) {
    setNewAntragPreset({ defaultType, parentAntrag });
    setShowNewAntragModal(true);
  }

  /** Sekunden bis zum Ausblenden, sobald „Schließen“ bestätigt ist */
  function getClosesIn(antrag: SipAntrag): number | null {
    if (!antrag.plenumResult || !antrag.plenumResultAt) return null;
    const elapsed = decisionNow - new Date(antrag.plenumResultAt).getTime();
    return Math.max(0, Math.ceil((DECISION_FADE_DURATION_MS - elapsed) / 1000));
  }

  const leaderActions: LeaderActions | undefined = isStrategyView
    ? {
        accounts: settings.memberAccounts,
        assignees: getManageableAccounts(settings.memberAccounts),
        onAssign: handleClaimAntrag,
        onActivate: setConfirmActivateAntrag,
        onEdit: setEditingAntrag,
        onDelete: handleDeleteAntrag,
        onApprove: handleApproveAntrag,
        onReject: handleRejectAntrag,
        onDecide: handleDecideAntrag,
        onUndo: handleUndoDecision,
        onSetNotCalled: (antragId, notCalled) =>
          void sipRealtime.updateOrApproveAntrag(antragId, { notCalled }, settings),
        onClose: (antragId) => {
          setCloseConfirmationAntragId(antragId);
          setShowCloseConfirmation(true);
        },
      }
    : undefined;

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
      <div>
        {/* Toast Notification for Claims / Recommendations / Submissions */}
        {activeToast && (
          <div
            className="fixed inset-x-4 bottom-4 z-50 sm:left-auto sm:w-96 bg-panel border border-line text-fg rounded-lg p-3.5"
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
            assignees={getManageableAccounts(settings.memberAccounts ?? [])}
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
                Nebenanträge sortieren
              </h2>
              <p className="mb-4 text-sm text-muted">
                Ziehen oder die Pfeile benutzen. Die neue Reihenfolge gilt erst nach dem Speichern.
              </p>

              <div className="max-h-[60vh] space-y-1.5 overflow-y-auto">
                {draftSubAntragOrder.map((antragId, index) => {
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
                      className={`relative flex cursor-grab items-center gap-2.5 rounded-lg border border-line bg-page px-3 py-2 text-fg active:cursor-grabbing ${
                        draggedSubAntragId === antrag.id ? 'opacity-40' : ''
                      } ${
                        dropTarget?.id === antrag.id
                          ? dropTarget.after
                            ? 'border-b-2 border-b-accent-500'
                            : 'border-t-2 border-t-accent-500'
                          : ''
                      }`}
                    >
                      <MotionTypeTag type={antrag.type} />
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        {cleanSubMotionTitle(antrag.title)}
                      </span>
                      {([-1, 1] as const).map((step) => {
                        const neighbour = draftSubAntragOrder[index + step];
                        return (
                          <Button
                            key={step}
                            className="w-11 shrink-0 px-0"
                            disabled={!neighbour}
                            aria-label={`${cleanSubMotionTitle(antrag.title)} nach ${step < 0 ? 'oben' : 'unten'}`}
                            onClick={() => moveSubAntragInDraft(antrag.id, neighbour, step > 0)}
                          >
                            {step < 0 ? '↑' : '↓'}
                          </Button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button onClick={() => setIsSubAntragOrderModalOpen(false)}>Abbrechen</Button>
                <Button variant="primary" onClick={() => void saveSubAntragOrder()}>
                  Reihenfolge speichern
                </Button>
              </div>
            </section>
          </div>
        )}

        <SipTabNav
          current={currentSubTab}
          canSeeTab={canSeeTab}
          onSelect={setCurrentSubTab}
          counts={{ past_antraege: pastHauptAntraege.length, memes: session.memes.length }}
        />
        <SipSessionBar
          title={session.title}
          acceptedCount={acceptedCount}
          rejectedCount={rejectedCount}
          leader={
            isStrategieLeader
              ? {
                  viewMode,
                  onSelectViewMode: (mode) => {
                    setViewMode(mode);
                    setCurrentSubTab('antraege');
                  },
                  onExport: () => downloadSipProtocol(session),
                }
              : undefined
          }
        />

        <div className="px-4 py-5 sm:px-5">
            {currentSubTab === 'antraege' && canSeeTab('antraege') && (
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(340px,1fr)_minmax(0,2.2fr)]">
                <div className="flex min-w-0 flex-col gap-4">
                  <VoteRecommendationPanel
                    recommendation={effectiveRecommendation}
                    canEdit={isStrategyView}
                    onUpdate={handleVoteRecommendationUpdate}
                  />
                  {activeAntrag ? (
                    <ActiveMotionPanel
                      key={activeAntrag.id}
                      motion={activeAntrag}
                      closesIn={getClosesIn(activeAntrag)}
                      leader={
                        isStrategyView
                          ? {
                              openCount: unfinishedSubAntraege.length,
                              onDecide: handleDecideAntrag,
                              onUndo: handleUndoDecision,
                              onClose: handleClearActiveAntrag,
                            }
                          : undefined
                      }
                    />
                  ) : (
                    <section className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-4 sm:p-[18px]">
                      <h1 className="text-[21px] font-bold">Gerade ist kein Antrag aufgerufen</h1>
                      <p className="text-muted">
                        {isStrategyView
                          ? 'Ruf den nächsten Hauptantrag aus der Liste auf.'
                          : 'Sobald die Strategieführung einen Antrag aufruft, erscheint er hier.'}
                      </p>
                    </section>
                  )}
                  {isStrategyView && canEditTab('antraege') && (
                    <Button
                      className="min-h-12"
                      onClick={() => {
                        setEditingDirectMessageDraft(null);
                        setShowDirectMessageModal(true);
                      }}
                    >
                      <Megaphone className="h-4 w-4" aria-hidden="true" /> Nachricht schreiben
                    </Button>
                  )}
                </div>

                <div className="flex min-w-0 flex-col gap-8">
                  {activeAntrag ? (
                    <SubMotionSection
                      key={`${activeAntrag.id}-${viewMode}`}
                      motions={activeSubAntraege}
                      currentUserName={currentUserName}
                      leader={leaderActions}
                      canSubmit={canSubmitAntrag}
                      onNewMotion={() => openNewAntrag('AAA', activeAntrag)}
                      onSort={
                        isStrategyView && canEditTab('antraege') && activeSubAntraege.length > 1
                          ? openSubAntragOrderModal
                          : undefined
                      }
                      onClaim={handleClaimAntrag}
                      onUnclaim={handleUnclaimAntrag}
                      getClosesIn={getClosesIn}
                    />
                  ) : (
                    !isStrategyView && (
                      <section className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="text-[21px] font-bold">Eingereichte Anträge</h2>
                          {canSubmitAntrag && (
                            <Button variant="primary" onClick={() => openNewAntrag('AAA')}>
                              Antrag oder WM einreichen
                            </Button>
                          )}
                        </div>
                        {warteraumAntraege.length === 0 && (
                          <p className="text-muted">Noch nichts eingereicht.</p>
                        )}
                        {warteraumAntraege.map((antrag) => (
                          <AntragCard
                            key={antrag.id}
                            antrag={antrag}
                            currentUserName={currentUserName}
                            onClaim={handleClaimAntrag}
                            onUnclaim={handleUnclaimAntrag}
                          />
                        ))}
                      </section>
                    )
                  )}

                  {leaderActions && unassignedAntraege.length > 0 && (
                    <section className="flex flex-col gap-3" aria-labelledby="unassigned-title">
                      <h2 id="unassigned-title" className="text-[21px] font-bold">
                        Ohne Hauptantrag ({unassignedAntraege.length})
                      </h2>
                      <p className="text-muted">
                        {activeAntrag
                          ? 'Beim Freigeben kommen sie zum gerade aufgerufenen Hauptantrag.'
                          : 'Ruf zuerst den passenden Hauptantrag auf. Danach kannst du sie freigeben.'}
                      </p>
                      {unassignedAntraege.map((antrag) => (
                        <AntragCard
                          key={antrag.id}
                          antrag={antrag}
                          currentUserName={currentUserName}
                          leader={{
                            ...leaderActions,
                            onApprove: activeAntrag ? leaderActions.onApprove : undefined,
                          }}
                          onClaim={handleClaimAntrag}
                          onUnclaim={handleUnclaimAntrag}
                        />
                      ))}
                    </section>
                  )}

                  {isStrategyView && (
                    <MainMotionSection
                      motions={hauptAntraege.filter((antrag) => antrag.id !== activeAntrag?.id)}
                      hasActiveMotion={Boolean(activeAntrag)}
                      currentUserName={currentUserName}
                      leader={leaderActions}
                      onNewMotion={
                        canEditTab('antraege') ? () => openNewAntrag('HAUPTANTRAG') : undefined
                      }
                      onClaim={handleClaimAntrag}
                      onUnclaim={handleUnclaimAntrag}
                    />
                  )}
                </div>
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
        </div>
      </div>
    </div>
  );
};
