import React, { useState, useEffect, useMemo, useRef } from 'react';
import { X, Megaphone } from 'lucide-react';
import {
  AppSettings,
  MemberAccount,
  defaultRoleTabAccess,
  getManageableAccounts,
} from '../../types';
import type { SipRoleKey } from '../../types';
import {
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
import { Modal } from '../../components/ui/Modal';
import { VoteRecommendationPanel } from './VoteRecommendationPanel';
import { AntragCard, LeaderActions } from './AntragCard';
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
import { SipTabNav, TAB_ORDER, tabLabel } from './navigation/SipTabNav';
import { PanePicker, Side, SplitPanes } from './navigation/SplitPanes';
import {
  canSplit,
  clampRatio,
  loadSplit,
  saveSplit,
  SplitState,
  useElementWidth,
  useStickyHeaderHeight,
} from './navigation/splitView';
import { SipSessionBar, ViewMode } from './navigation/SipSessionBar';
import { ActiveMotionPanel } from './plenum/ActiveMotionPanel';
import { MainMotionSection } from './plenum/MainMotionSection';
import { SubMotionSection } from './plenum/SubMotionSection';
import { isUnassignedSubMotion, needsDecision } from '../utils/subMotions';
import { countMainMotionResults, sortSubMotions } from '../utils/motionLists';
import { markDirectMessageDismissed, shouldShowDirectMessage } from '../utils/dismissedMessages';
import { SubMotionOrderModal } from './SubMotionOrderModal';
import { ChatsTab } from './tabs/ChatsTab';
import { PrepTab } from './prep/PrepTab';
import { useChatRights } from '../../utils/useChatRights';
import { downloadWordFiles } from '../utils/export/sessionExport';
import { askConfirm, showMessage } from '../../components/ui/dialogs';
import { notifyInBackground } from '../../utils/systemNotifications';

export { PastAntragCard };

interface SipMainViewProps {
  settings: AppSettings;
  currentMember: MemberAccount | null;
  isAdminUnlocked: boolean;
}

export type SipSubTab = 'antraege' | 'past_antraege' | 'drive' | 'memes' | 'archive' | 'go';
/**
 * Bereiche oben. Chats und „Anträge vorbereiten“ richten sich nach den Rechten im Admin-Bereich
 * (Reiter „Rechte“), nicht nach den sichtbaren Bereichen.
 */
export type MainTab = SipSubTab | 'chats' | 'prep';
export const SipMainView: React.FC<SipMainViewProps> = ({
  settings,
  currentMember,
  isAdminUnlocked,
}) => {
  const [session, setSession] = useState<SipSession>(() => sipRealtime.getSession());
  const [currentSubTab, setCurrentSubTab] = useState<MainTab>('antraege');
  const chatRights = useChatRights(currentMember?.role ?? 'gast');
  const [unreadChats, setUnreadChats] = useState(0);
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

  function shouldShowDirectMessageOverlay(msg: SipDirectMessage): boolean {
    return shouldShowDirectMessage(msg, currentUserIdentityRef.current);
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
        notifyInBackground(msg.title || 'Nachricht an alle', msg.content, 'sip-broadcast');
      }
    });

    let toastTimer: any = null;
    const unsubNotif = sipRealtime.onNotification((notif) => {
      setActiveToast(notif);
      if (notif.id.startsWith('vote_')) notifyInBackground(notif.title, notif.message, 'sip-vote');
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

  const canSeeMainTab = (tab: MainTab) =>
    tab === 'chats'
      ? chatRights.chat
      : tab === 'prep'
        ? chatRights.prepare && !isMemberPreview && !isGuestPreview
        : canSeeTab(tab);

  // --- Split Screen ---
  const visibleTabs = TAB_ORDER.filter(canSeeMainTab);
  const [split, setSplit] = useState(() =>
    loadSplit<MainTab>((t): t is MainTab => (TAB_ORDER as string[]).includes(t)),
  );
  const updateSplit = (patch: Partial<SplitState<MainTab>>) =>
    setSplit((prev) => {
      const next = { ...prev, ...patch };
      saveSplit(next);
      return next;
    });
  const [activeSide, setActiveSide] = useState<Side>('left');
  const [areaEl, setAreaEl] = useState<HTMLDivElement | null>(null);
  const areaWidth = useElementWidth(areaEl);
  const headerHeight = useStickyHeaderHeight();
  const [dragTab, setDragTab] = useState<MainTab | null>(null);
  const [dropSide, setDropSide] = useState<Side | null>(null);
  const splitPossible = canSplit(areaWidth);
  // Was rechts steht, wenn es gerade erlaubt ist. Die Einstellung bleibt sonst gespeichert.
  const rightTab: MainTab | 'pick' | null =
    split.right === 'pick'
      ? 'pick'
      : split.right && split.right !== currentSubTab && canSeeMainTab(split.right)
        ? split.right
        : null;
  const isSplit = splitPossible && rightTab !== null;
  const shownTabs: MainTab[] =
    isSplit && rightTab !== 'pick' && rightTab ? [currentSubTab, rightTab] : [currentSubTab];

  function showInPane(side: Side, tab: MainTab) {
    if (side === 'left') {
      if (isSplit && tab === rightTab) swapPanes();
      else setCurrentSubTab(tab);
    } else if (tab === currentSubTab) {
      swapPanes();
    } else {
      updateSplit({ right: tab });
    }
  }

  function swapPanes() {
    if (!rightTab || rightTab === 'pick') return;
    updateSplit({ right: currentSubTab });
    setCurrentSubTab(rightTab);
  }

  function closePane(side: Side) {
    if (side === 'left' && rightTab && rightTab !== 'pick') setCurrentSubTab(rightTab);
    updateSplit({ right: null });
    setActiveSide('left');
  }

  /** „Split Screen“ an einem Reiter: Er kommt nach links, rechts wählt man den zweiten Bereich */
  function openSplit(tab: MainTab) {
    if (isSplit) {
      showInPane('left', tab);
    } else {
      setCurrentSubTab(tab);
      updateSplit({ right: 'pick' });
    }
    setActiveSide('right');
  }

  function dropOn(side: Side, tab: MainTab) {
    if (isSplit) {
      showInPane(side, tab);
    } else if (side === 'left') {
      updateSplit({ right: tab === currentSubTab ? 'pick' : currentSubTab });
      setCurrentSubTab(tab);
    } else {
      updateSplit({ right: tab === currentSubTab ? 'pick' : tab });
    }
    setActiveSide(side);
  }

  function selectFromNav(tab: MainTab) {
    // Schon offen: nur diese Seite aktiv machen. Sonst kommt er in die aktive Seite.
    if (isSplit && tab === currentSubTab) setActiveSide('left');
    else if (isSplit && tab === rightTab) setActiveSide('right');
    else showInPane(isSplit && activeSide === 'right' ? 'right' : 'left', tab);
  }

  useEffect(() => {
    if (canSeeMainTab(currentSubTab)) return;

    const firstVisibleTab = (
      ['antraege', 'past_antraege', 'drive', 'memes', 'archive', 'go'] as SipSubTab[]
    ).find(canSeeTab);

    setCurrentSubTab(firstVisibleTab ?? 'antraege');
  }, [currentSubTab, tabAccess, chatRights.chat]);

  const uploadGo =
    isStrategyView && canEditTab('go')
      ? (file: File) => sipRealtime.uploadGoDocument(file, settings)
      : undefined;

  // Nur auf hasGo achten, nicht auf die Liste: Sonst löst jedes Nachladen das nächste aus.
  const hasGo = Boolean(session.uploadedDocuments?.some((doc) => doc.doc_type === 'go'));
  useEffect(() => {
    if (currentSubTab === 'go' && !hasGo) {
      sipRealtime.ensureDocumentsLoaded(session.id, settings).catch((err) => {
        console.warn('Dokumente konnten nicht geladen werden:', err);
      });
    }
  }, [currentSubTab, session.id, hasGo, settings]);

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

  // Nebenanträge zum aufgerufenen Hauptantrag. Entschiedene verschwinden nach dem Ausblenden.
  const activeSubAntraege = useMemo(
    () =>
      activeAntrag
        ? sortSubMotions(
            session.antraege.filter(
              (a) =>
                a.parentAntragId === activeAntrag.id &&
                a.type !== 'HAUPTANTRAG' &&
                !(
                  a.plenumResult &&
                  a.plenumResultAt &&
                  decisionNow - new Date(a.plenumResultAt).getTime() >= DECISION_FADE_DURATION_MS
                ),
            ),
            { isLeader: isStrategieLeader, userName: currentUserName },
          )
        : [],
    [activeAntrag, session.antraege, isStrategieLeader, currentUserName, decisionNow],
  );

  const unfinishedSubAntraege = activeSubAntraege.filter(needsDecision);

  // Zähler in der Sitzungsleiste
  const { accepted: acceptedCount, rejected: rejectedCount } = useMemo(
    () => countMainMotionResults(session.antraege),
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

  function cancelClose() {
    setShowCloseConfirmation(false);
    setCloseConfirmationAntragId(null);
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
      showMessage(
        `Die Abstimmung ist noch nicht möglich. ${unfinishedSubAntraege.length} Nebenantrag/-anträge müssen zuerst abgestimmt oder als „Nicht aufgerufen“ markiert werden.`,
        'no',
      );
      return;
    }

    sipRealtime.decideAntrag(antragId, decision, settings);
  }

  function handleUndoDecision(antragId: string) {
    void sipRealtime.undoDecision(antragId, currentUserName, settings);
  }

  /** Speichert die Reihenfolge als 1000, 2000, … Wirft bei einem Fehler, das Fenster bleibt dann offen. */
  async function saveSubAntragOrder(orderedIds: string[]) {
    for (const [index, antragId] of orderedIds.entries()) {
      await sipRealtime.updateOrApproveAntrag(
        antragId,
        { orderIndex: (index + 1) * 1000 },
        settings,
      );
    }
    setIsSubAntragOrderModalOpen(false);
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

  async function handleAddMeme(meme: { author: string; imageUrl: string; caption: string }) {
    const saved = sipRealtime.addMeme(meme, settings);
    // Nur bei Mitgliedern kann der Server ablehnen. Bei der Leitung wird das Speichern wiederholt.
    if (!isStrategieLeader) await saved;
  }

  function handleReactMeme(memeId: string, emoji: string) {
    sipRealtime.toggleMemeReaction(memeId, emoji, currentUserName, settings);
  }

  const directMessages = session.directMessages || [];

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
      (await askConfirm({
        title: 'Nebenanträge zurücksetzen?',
        message: `Sollen auch die ${subAntraege.length} zugehörigen Nebenanträge zurückgesetzt werden? Dann gehen ihre Ergebnisse und „Nicht aufgerufen“ verloren.`,
        confirmLabel: 'Auch Nebenanträge zurücksetzen',
        cancelLabel: 'Nur den Hauptantrag',
      }));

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
  /** Inhalt eines Bereichs. Mit Split Screen gibt es ihn zweimal, links und rechts. */
  const renderTab = (tab: MainTab) => (
    <>
      {tab === 'antraege' && canSeeTab('antraege') && (
        <div className="grid grid-cols-1 items-start gap-5 @4xl:grid-cols-[minmax(340px,1fr)_minmax(0,2.2fr)]">
          {/* Bleibt ab Laptop-Breite beim Scrollen stehen. Ist der Block höher als der Bildschirm, scrollt er selbst.
                Der kleine Innenabstand lässt Platz für den Rahmen beim Bedienen mit der Tastatur. */}
          <div className="flex min-w-0 flex-col gap-4 @4xl:sticky @4xl:-m-1 @4xl:max-h-[var(--pane-sticky-max,calc(100dvh-6rem))] @4xl:overflow-y-auto @4xl:p-1 @4xl:top-[var(--pane-sticky-top,5rem)]">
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
            {/* Leitung in ihrer Ansicht, alle anderen nur mit diesem Recht in der eigenen */}
            {((isStrategyView && canEditTab('antraege')) ||
              (!isStrategieLeader && chatRights.broadcast)) &&
              chatRights.broadcast && (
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
                    ? () => setIsSubAntragOrderModalOpen(true)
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
      {tab === 'past_antraege' && canSeeTab('past_antraege') && (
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
      {tab === 'drive' && canSeeTab('drive') && (
        <LocalDocumentsTab
          uploadedDocuments={session.uploadedDocuments || []}
          isStrictAdmin={isStrictAdmin}
          onOpenParser={() => setShowParserModal(true)}
          onUploadGo={uploadGo}
        />
      )}

      {/* Subtab: Geschäftsordnung */}
      {tab === 'go' && canSeeTab('go') && (
        <GeschaeftsordnungTab
          uploadedDocuments={session.uploadedDocuments}
          onReloadDocuments={() => sipRealtime.ensureDocumentsLoaded(session.id, settings)}
          onUpload={uploadGo}
        />
      )}

      {/* Subtab 4: Meme-Feed */}
      {tab === 'memes' && canSeeTab('memes') && (
        <MemeFeedTab
          memes={session.memes}
          currentUserName={currentUserName}
          isStrategieLeader={isStrategieLeader}
          onAddMeme={handleAddMeme}
          onReactMeme={handleReactMeme}
          onDeleteMeme={(memeId) => sipRealtime.deleteMeme(memeId, settings)}
        />
      )}

      {tab === 'chats' && chatRights.chat && currentMember && (
        <ChatsTab
          myId={currentMember.id}
          rights={chatRights}
          visible
          onUnreadChange={setUnreadChats}
        />
      )}

      {tab === 'prep' && canSeeMainTab('prep') && (
        <PrepTab
          people={getManageableAccounts(settings.memberAccounts ?? [])}
          sessionTitle={session.title}
          onTransfer={isStrategieLeader ? (antraege) => handleImportAntraege(antraege) : undefined}
        />
      )}

      {tab === 'archive' && canSeeTab('archive') && (
        <SipArchiveView
          currentSession={session}
          settings={settings}
          currentUserName={currentUserName}
          onArchiveAndClearSession={(sessionDate) =>
            sipRealtime.archiveAndClearCurrentSession(settings, { sessionDate })
          }
          onStartNewSession={async (options) => {
            await sipRealtime.startNewSession(options, settings);
          }}
        />
      )}
    </>
  );

  return (
    <div className="w-full min-h-full bg-page text-fg">
      <div>
        {activeToast && (
          <div
            role="status"
            className="fixed inset-x-4 bottom-4 z-40 flex items-start gap-2 rounded-lg border border-control bg-panel py-2 pr-2 pl-4 sm:left-auto sm:w-96"
          >
            <div className="min-w-0 flex-1 py-1.5">
              <p className="font-semibold wrap-anywhere">{activeToast.title}</p>
              <p className="mt-0.5 text-[15px] text-muted wrap-anywhere">{activeToast.message}</p>
            </div>
            <Button
              variant="quiet"
              className="px-2.5"
              aria-label="Hinweis schließen"
              onClick={() => setActiveToast(null)}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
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

        {confirmActivateAntrag && (
          <Modal
            title="Antrag aufrufen?"
            maxWidth="lg"
            onClose={() => setConfirmActivateAntrag(null)}
            footer={
              <>
                <Button onClick={() => setConfirmActivateAntrag(null)}>Abbrechen</Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setConfirmActivateAntrag(null);
                    void handleActivateAntrag(confirmActivateAntrag.id);
                  }}
                >
                  Ja, aufrufen
                </Button>
              </>
            }
          >
            <h3 className="text-[19px] font-semibold wrap-anywhere">
              {confirmActivateAntrag.title}
            </h3>
            <p className="mt-2 text-muted">
              Der Antrag erscheint sofort auf allen Geräten. Die bisherige Empfehlung wird
              zurückgesetzt.
            </p>
          </Modal>
        )}

        {showCloseConfirmation && closeConfirmationAntrag && (
          <Modal
            title="Antrag schließen?"
            maxWidth="lg"
            onClose={cancelClose}
            footer={
              <>
                <Button onClick={cancelClose}>Offen lassen</Button>
                <Button variant="primary" onClick={() => void confirmClearActiveAntrag()}>
                  Ja, schließen
                </Button>
              </>
            }
          >
            <p className="wrap-anywhere">
              „{closeConfirmationAntrag.title}“ wird nach 3 Sekunden geschlossen. Das Ergebnis
              bleibt gespeichert.
            </p>
          </Modal>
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
            hasGo={hasGo}
            onUploadGo={uploadGo}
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
            onSaveDraft={isStrategieLeader ? handleSaveDirectMessageDraft : undefined}
            onPublishNow={handlePublishDirectMessage}
            onPublishExisting={isStrategieLeader ? handlePublishExistingDirectMessage : undefined}
            onDeleteMessage={chatRights.deleteBroadcast ? handleDeleteDirectMessage : undefined}
            onClearActiveOverlay={handleClearActiveDirectMessage}
            defaultTitle={isStrategieLeader ? undefined : `Mitteilung von ${currentUserName}`}
          />
        )}

        {isSubAntragOrderModalOpen && (
          <SubMotionOrderModal
            motions={activeSubAntraege}
            onClose={() => setIsSubAntragOrderModalOpen(false)}
            onSave={saveSubAntragOrder}
          />
        )}

        <SipTabNav
          current={currentSubTab}
          right={isSplit && rightTab !== 'pick' ? rightTab : null}
          canSeeTab={canSeeMainTab}
          onSelect={selectFromNav}
          onSplit={splitPossible ? openSplit : undefined}
          onDragTab={(tab) => {
            setDragTab(tab);
            setDropSide(null);
          }}
          counts={{
            past_antraege: pastHauptAntraege.length,
            memes: session.memes.length,
            chats: unreadChats,
          }}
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
                  onExport: () => void downloadWordFiles(session, true),
                }
              : undefined
          }
        />

        <div
          ref={setAreaEl}
          className="relative"
          onDragOver={(e) => {
            if (!dragTab) return;
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            setDropSide(e.clientX < rect.left + rect.width / 2 ? 'left' : 'right');
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropSide(null);
          }}
          onDrop={(e) => {
            if (!dragTab) return;
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            dropOn(e.clientX < rect.left + rect.width / 2 ? 'left' : 'right', dragTab);
            setDragTab(null);
            setDropSide(null);
          }}
        >
          {isSplit ? (
            <SplitPanes
              left={renderTab(currentSubTab)}
              right={
                rightTab === 'pick' ? (
                  <PanePicker
                    tabs={visibleTabs.filter((t) => t !== currentSubTab)}
                    label={tabLabel}
                    onPick={(tab) => updateSplit({ right: tab })}
                  />
                ) : (
                  renderTab(rightTab as MainTab)
                )
              }
              leftValue={currentSubTab}
              rightValue={rightTab as string}
              options={visibleTabs.map((t) => ({ value: t, label: tabLabel(t) }))}
              ratio={clampRatio(split.ratio, areaWidth)}
              top={headerHeight}
              activeSide={activeSide}
              onActivate={setActiveSide}
              onSelect={(side, value) => showInPane(side, value as MainTab)}
              onRatio={(ratio) => updateSplit({ ratio })}
              onSwap={swapPanes}
              onClose={closePane}
            />
          ) : (
            <div className="@container px-4 py-5 sm:px-5">{renderTab(currentSubTab)}</div>
          )}
          {/* Bleibt geladen, damit die Zahl neuer Nachrichten auch in anderen Bereichen stimmt */}
          {chatRights.chat && currentMember && !shownTabs.includes('chats') && (
            <div hidden>
              <ChatsTab
                myId={currentMember.id}
                rights={chatRights}
                visible={false}
                onUnreadChange={setUnreadChats}
              />
            </div>
          )}
          {dragTab && (
            <div className="pointer-events-none absolute inset-0 z-20 grid grid-cols-2 gap-2 p-2">
              {(['left', 'right'] as const).map((side) => (
                <div
                  key={side}
                  className={`flex items-start justify-center rounded-lg border-2 border-dashed pt-24 text-[17px] font-semibold ${
                    dropSide === side
                      ? 'border-accent-500 bg-accent-500/15 text-fg'
                      : 'border-control bg-page/70 text-muted'
                  }`}
                >
                  {side === 'left' ? 'Hier loslassen: links' : 'Hier loslassen: rechts'}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
