import {
  ANTRAG_TYPE_CONFIG,
  SipActivityLogEntry,
  SipAntrag,
  SipSession,
  VoteType,
} from '../../types';
import { DocBlock, DocRun, para } from './docx';

/**
 * Inhalt der Word-Dateien beim Archivieren: offizielles Protokoll, internes Protokoll und die
 * Anträge. Reine Funktionen, damit sie getestet werden können.
 */

const SUB_TYPES = ['AAA', 'EA', 'SA'];
const SPEECH_TYPES = ['WM', 'DIREKTE_FRAGE'];
const GO_TYPES = ['ENDE_DEBATTE', 'ENDE_REDNER', 'SONSTIGES'];

export function formatSessionDate(value?: string): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('de-AT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatTime(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' });
}

function typeLabel(motion: SipAntrag): string {
  return ANTRAG_TYPE_CONFIG[motion.type]?.label ?? motion.type;
}

/** Ergebnis im Plenum, so wie es im Protokoll steht */
export function resultLabel(motion: SipAntrag): string {
  if (motion.plenumResult === 'ANGENOMMEN') return 'angenommen';
  if (motion.plenumResult === 'ABGELEHNT') return 'abgelehnt';
  if (motion.notCalled) return 'nicht aufgerufen';
  return 'ohne Ergebnis';
}

function resultWithTime(motion: SipAntrag): string {
  const time = motion.plenumResult ? formatTime(motion.plenumResultAt) : '';
  return time ? `${resultLabel(motion)} (${time} Uhr)` : resultLabel(motion);
}

const STATUS_LABELS: Record<SipAntrag['status'], string> = {
  pending_approval: 'wartet auf Freigabe',
  approved: 'zugelassen',
  rejected: 'nicht zugelassen',
  completed: 'erledigt',
};

const VOTE_LABELS: Record<VoteType, string> = {
  JA: 'Ja',
  NEIN: 'Nein',
  ENTHALTUNG: 'Enthaltung',
  FREI: 'Frei',
  KEINE: 'Keine',
};

/** Im Plenum behandelt: zugelassen oder erledigt */
const isAdmitted = (m: SipAntrag) => m.status === 'approved' || m.status === 'completed';

function byOrder(a: SipAntrag, b: SipAntrag): number {
  const oa = a.orderIndex ?? Number.MAX_SAFE_INTEGER;
  const ob = b.orderIndex ?? Number.MAX_SAFE_INTEGER;
  if (oa !== ob) return oa - ob;
  return String(a.createdAt).localeCompare(String(b.createdAt));
}

export function mainMotions(session: SipSession): SipAntrag[] {
  return session.antraege.filter((m) => m.type === 'HAUPTANTRAG').sort(byOrder);
}

function subsOf(session: SipSession, mainId: string, all: boolean): SipAntrag[] {
  return session.antraege
    .filter((m) => m.parentAntragId === mainId && (all || isAdmitted(m)))
    .sort(byOrder);
}

function standalone(session: SipSession, all: boolean): SipAntrag[] {
  const mainIds = new Set(mainMotions(session).map((m) => m.id));
  return session.antraege
    .filter(
      (m) =>
        m.type !== 'HAUPTANTRAG' &&
        (!m.parentAntragId || !mainIds.has(m.parentAntragId)) &&
        (all || isAdmitted(m)),
    )
    .sort(byOrder);
}

function motionText(m: SipAntrag): string {
  return (m.rede || m.text || m.content || '').trim();
}

function textBlocks(text: string): DocBlock[] {
  return text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => para(part));
}

interface Counts {
  total: number;
  accepted: number;
  rejected: number;
  open: number;
}

function count(list: SipAntrag[]): Counts {
  const accepted = list.filter((m) => m.plenumResult === 'ANGENOMMEN').length;
  const rejected = list.filter((m) => m.plenumResult === 'ABGELEHNT').length;
  return { total: list.length, accepted, rejected, open: list.length - accepted - rejected };
}

function overviewTable(session: SipSession): DocBlock {
  const admitted = session.antraege.filter(isAdmitted);
  const row = (label: string, list: SipAntrag[], withResult = true): string[] => {
    const c = count(list);
    return withResult
      ? [label, String(c.total), String(c.accepted), String(c.rejected), String(c.open)]
      : [label, String(c.total), '–', '–', '–'];
  };
  return {
    kind: 'table',
    header: ['Art', 'Anzahl', 'angenommen', 'abgelehnt', 'ohne Ergebnis'],
    widths: [3, 1.2, 1.6, 1.6, 1.8],
    rows: [
      row(
        'Hauptanträge',
        admitted.filter((m) => m.type === 'HAUPTANTRAG'),
      ),
      row(
        'Abänderungs-, Erweiterungs- und Streichungsanträge',
        admitted.filter((m) => SUB_TYPES.includes(m.type)),
      ),
      row(
        'Geschäftsordnungsanträge',
        admitted.filter((m) => GO_TYPES.includes(m.type)),
      ),
      row(
        'Wortmeldungen und direkte Fragen',
        admitted.filter((m) => SPEECH_TYPES.includes(m.type)),
        false,
      ),
    ],
  };
}

function header(
  session: SipSession,
  heading: string,
  sessionDate: string | undefined,
  createdAt: Date,
  internal: boolean,
): DocBlock[] {
  const date = formatSessionDate(sessionDate);
  const blocks: DocBlock[] = [
    { kind: 'title', text: heading },
    { kind: 'subtitle', text: date ? `${session.title} · ${date}` : session.title },
  ];
  if (internal) {
    blocks.push(
      para({ text: 'Intern: nur für die Strategieführung, nicht weitergeben.', bold: true }),
    );
  }
  blocks.push(
    para({ text: `Datum der Sitzung: ${date || 'nicht angegeben'}`, muted: true }),
    para({ text: `Erstellt am ${formatDateTime(createdAt.toISOString())}`, muted: true }),
  );
  return blocks;
}

function labelled(label: string, value: string): DocBlock {
  return para({ text: `${label}: `, bold: true }, value);
}

function subBlocks(sub: SipAntrag, internal: boolean): DocBlock[] {
  const isSpeech = SPEECH_TYPES.includes(sub.type);
  const titleRuns: DocRun[] = [
    { text: `${typeLabel(sub)}: `, bold: true },
    { text: sub.title || '' },
  ];
  const blocks: DocBlock[] = [{ kind: 'p', runs: titleRuns }];
  const facts: string[] = [];
  if (sub.lineOrParagraph) facts.push(`Stelle: ${sub.lineOrParagraph}`);
  if (sub.author) facts.push(`Eingebracht von: ${sub.author}`);
  if (!isSpeech) facts.push(`Ergebnis: ${resultWithTime(sub)}`);
  if (internal && !isAdmitted(sub))
    facts.push(`Status: ${STATUS_LABELS[sub.status] ?? sub.status}`);
  if (internal && sub.claimedBy) facts.push(`Gestellt von: ${sub.claimedBy}`);
  if (facts.length)
    blocks.push({ kind: 'p', runs: [{ text: facts.join(' · '), muted: true }], indent: true });
  const text = (sub.text || sub.content || '').trim();
  if (text) blocks.push({ kind: 'p', runs: [{ text }], indent: true });
  if (sub.begruendung?.trim()) {
    blocks.push({
      kind: 'p',
      runs: [{ text: 'Begründung: ', italic: true }, { text: sub.begruendung.trim() }],
      indent: true,
    });
  }
  if (internal && sub.adminNotes?.trim()) {
    blocks.push({
      kind: 'p',
      runs: [{ text: 'Anmerkung der Leitung: ', italic: true }, { text: sub.adminNotes.trim() }],
      indent: true,
    });
  }
  return blocks;
}

function mainBlocks(
  session: SipSession,
  main: SipAntrag,
  number: number,
  internal: boolean,
  withText: boolean,
): DocBlock[] {
  const blocks: DocBlock[] = [{ kind: 'h2', text: `Antrag ${number}: ${main.title}` }];
  if (main.author) blocks.push(labelled('Antragsteller:in', main.author));
  blocks.push(labelled('Ergebnis', resultWithTime(main)));
  if (internal) {
    blocks.push(
      labelled(
        'Rede',
        main.claimedBy
          ? `${main.claimedBy}${main.claimedAt ? ` (übernommen um ${formatTime(main.claimedAt)} Uhr)` : ''}`
          : 'nicht übernommen',
      ),
    );
    if (main.strategyVoteType && main.strategyVoteType !== 'KEINE') {
      blocks.push(
        labelled(
          'Empfehlung der Strategie',
          VOTE_LABELS[main.strategyVoteType] ?? main.strategyVoteType,
        ),
      );
    }
    if (main.strategyNotes?.trim()) blocks.push(labelled('Strategie', main.strategyNotes.trim()));
    if (main.adminNotes?.trim())
      blocks.push(labelled('Anmerkung der Leitung', main.adminNotes.trim()));
  }
  if (main.forderungspunkte?.length) {
    blocks.push({ kind: 'h3', text: 'Forderungen' });
    main.forderungspunkte.forEach((point) =>
      blocks.push({ kind: 'bullet', runs: [{ text: point }] }),
    );
  }
  if (withText) {
    const text = motionText(main);
    if (text) blocks.push({ kind: 'h3', text: 'Antragstext' }, ...textBlocks(text));
    if (main.begruendung?.trim())
      blocks.push({ kind: 'h3', text: 'Begründung' }, ...textBlocks(main.begruendung));
  }
  const subs = subsOf(session, main.id, internal);
  if (subs.length) {
    blocks.push({ kind: 'h3', text: `Nebenanträge und Wortmeldungen (${subs.length})` });
    subs.forEach((sub) => blocks.push(...subBlocks(sub, internal)));
  }
  return blocks;
}

export interface ProtocolOptions {
  sessionDate?: string;
  createdAt?: Date;
}

/** Protokoll. Intern zusätzlich: Reden, Strategie, Anmerkungen, nicht zugelassene Anträge, Ablauf. */
export function protocolBlocks(
  session: SipSession,
  internal: boolean,
  log: SipActivityLogEntry[] = [],
  options: ProtocolOptions = {},
): DocBlock[] {
  const createdAt = options.createdAt ?? new Date();
  const mains = mainMotions(session).filter((m) => internal || isAdmitted(m));
  const blocks = header(
    session,
    internal ? 'Internes Protokoll' : 'Protokoll',
    options.sessionDate,
    createdAt,
    internal,
  );

  blocks.push({ kind: 'h1', text: 'Übersicht' }, overviewTable(session));
  if (internal) {
    const submitted = session.antraege.filter((m) => !m.isPreFab && m.type !== 'HAUPTANTRAG');
    const notAdmitted = session.antraege.filter((m) => m.status === 'rejected').length;
    const waiting = session.antraege.filter((m) => m.status === 'pending_approval').length;
    const speeches = session.antraege.filter((m) => m.claimedBy).length;
    blocks.push(
      { kind: 'bullet', runs: [{ text: `Während der Sitzung eingereicht: ${submitted.length}` }] },
      {
        kind: 'bullet',
        runs: [{ text: `Nicht zugelassen: ${notAdmitted}, noch offen: ${waiting}` }],
      },
      { kind: 'bullet', runs: [{ text: `Übernommene Reden und gestellte Anträge: ${speeches}` }] },
    );
  }

  if (mains.length) {
    blocks.push(
      { kind: 'h1', text: 'Beschlüsse' },
      {
        kind: 'table',
        header: ['Nr.', 'Hauptantrag', 'Ergebnis'],
        widths: [0.7, 5, 1.8],
        rows: mains.map((m, i) => [String(i + 1), m.title, resultLabel(m)]),
      },
    );
  }

  blocks.push({ kind: 'h1', text: 'Anträge im Einzelnen' });
  if (!mains.length) blocks.push(para({ text: 'Keine Hauptanträge.', muted: true }));
  mains.forEach((main, i) => blocks.push(...mainBlocks(session, main, i + 1, internal, true)));

  const others = standalone(session, internal);
  if (others.length) {
    blocks.push({ kind: 'h1', text: 'Weitere Anträge aus dem Plenum' });
    others.forEach((m) => blocks.push(...subBlocks(m, internal)));
  }

  if (internal) {
    if (session.strategyNotes?.trim()) {
      blocks.push(
        { kind: 'h1', text: 'Notizen der Strategie' },
        ...textBlocks(session.strategyNotes),
      );
    }
    blocks.push({ kind: 'h1', text: 'Ablauf' });
    const entries = [...log].sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
    if (!entries.length) {
      blocks.push(para({ text: 'Keine Einträge.', muted: true }));
    } else {
      const days = new Set(entries.map((e) => new Date(e.timestamp).toDateString()));
      blocks.push({
        kind: 'table',
        header: ['Zeit', 'Wer', 'Was'],
        widths: days.size > 1 ? [2, 2, 5] : [1, 2, 6],
        rows: entries.map((e) => [
          days.size > 1 ? formatDateTime(e.timestamp) : formatTime(e.timestamp),
          e.performedBy,
          e.details,
        ]),
      });
    }
  }
  return blocks;
}

/** Alle Anträge der Sitzung mit Text, wie eine Antragsmappe */
export function motionsBlocks(session: SipSession, options: ProtocolOptions = {}): DocBlock[] {
  const date = formatSessionDate(options.sessionDate);
  const blocks: DocBlock[] = [
    { kind: 'title', text: 'Anträge' },
    { kind: 'subtitle', text: date ? `${session.title} · ${date}` : session.title },
  ];
  const mains = mainMotions(session).filter(isAdmitted);
  if (!mains.length) blocks.push(para({ text: 'Keine Hauptanträge.', muted: true }));
  mains.forEach((main, i) => {
    if (i > 0) blocks.push({ kind: 'pagebreak' });
    blocks.push({ kind: 'h1', text: `Antrag ${i + 1}: ${main.title}` });
    if (main.author) blocks.push(labelled('Antragsteller:in', main.author));
    if (main.forderungspunkte?.length) {
      blocks.push({ kind: 'h3', text: 'Forderungen' });
      main.forderungspunkte.forEach((point) =>
        blocks.push({ kind: 'bullet', runs: [{ text: point }] }),
      );
    }
    const text = motionText(main);
    if (text) blocks.push({ kind: 'h3', text: 'Antragstext' }, ...textBlocks(text));
    if (main.begruendung?.trim())
      blocks.push({ kind: 'h3', text: 'Begründung' }, ...textBlocks(main.begruendung));
    const subs = subsOf(session, main.id, false);
    if (subs.length) {
      blocks.push({ kind: 'h2', text: 'Nebenanträge und Wortmeldungen' });
      subs.forEach((sub) => {
        blocks.push({
          kind: 'p',
          runs: [{ text: `${typeLabel(sub)}: `, bold: true }, { text: sub.title || '' }],
        });
        const facts = [
          sub.lineOrParagraph && `Stelle: ${sub.lineOrParagraph}`,
          sub.author && `Eingebracht von: ${sub.author}`,
        ].filter(Boolean);
        if (facts.length)
          blocks.push({
            kind: 'p',
            runs: [{ text: facts.join(' · '), muted: true }],
            indent: true,
          });
        const t = (sub.text || sub.content || '').trim();
        if (t) blocks.push({ kind: 'p', runs: [{ text: t }], indent: true });
        if (sub.begruendung?.trim()) {
          blocks.push({
            kind: 'p',
            runs: [{ text: 'Begründung: ', italic: true }, { text: sub.begruendung.trim() }],
            indent: true,
          });
        }
      });
    }
  });
  return blocks;
}
