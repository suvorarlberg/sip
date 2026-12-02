import { pb } from '../../utils/pocketbaseSync';
import type { AntragType, SipAntrag, VoteType } from '../types';

/**
 * „Anträge vorbereiten“: Hauptanträge, Nebenanträge und Wortmeldungen für die nächste Sitzung.
 * Liegen auf dem Server in `sip_prep`, getrennt von der laufenden Sitzung. Lesen und Schreiben nur
 * über die Routen in server/pb_hooks/sip_prep.pb.js, die das Recht „prepare“ prüfen.
 */

export type PrepKind = 'HAUPTANTRAG' | 'AAA' | 'EA' | 'SA' | 'WM' | 'DIREKTE_FRAGE' | 'SONSTIGES';
export type PrepVote = '' | Exclude<VoteType, 'KEINE'>;

export const PREP_SUB_KINDS: { kind: PrepKind; label: string }[] = [
  { kind: 'AAA', label: 'Abänderung' },
  { kind: 'EA', label: 'Erweiterung' },
  { kind: 'SA', label: 'Streichung' },
  { kind: 'WM', label: 'Wortmeldung' },
  { kind: 'DIREKTE_FRAGE', label: 'Direkte Frage' },
];

export interface PrepItem {
  id: string;
  kind: PrepKind;
  title: string;
  author: string;
  /** Antragstext beim Hauptantrag, sonst der Text des Nebenantrags oder der Wortmeldung */
  text: string;
  forderungspunkte: string[];
  begruendung: string;
  /** Hauptantrag, zu dem ein Nebenantrag gehört */
  parent: string;
  /** Markierte Abschnitte im Hauptantrag, 0 = nichts markiert */
  lineFrom: number;
  lineTo: number;
  /** Der markierte Text, damit man ihn auch nach Änderungen am Hauptantrag noch sieht */
  excerpt: string;
  /** Stelle aus dem Import, z. B. „FP 2“ */
  lineOrParagraph: string;
  voteType: PrepVote;
  claimedBy: string;
  orderIndex: number;
  updatedBy?: string;
  updated?: string;
}

export type PrepDraft = Omit<PrepItem, 'id' | 'updatedBy' | 'updated'> & { id?: string };

/** Für den Import: Nebenanträge verweisen mit parentKey auf den key ihres Hauptantrags */
export type PrepImportItem = Omit<PrepDraft, 'id' | 'parent'> & {
  key?: string;
  parentKey?: string;
};

export function emptyDraft(kind: PrepKind, parent = ''): PrepDraft {
  return {
    kind,
    title: '',
    author: '',
    text: '',
    forderungspunkte: [],
    begruendung: '',
    parent,
    lineFrom: 0,
    lineTo: 0,
    excerpt: '',
    lineOrParagraph: '',
    voteType: '',
    claimedBy: '',
    orderIndex: 0,
  };
}

// --- Server ---

export async function loadPrep(): Promise<PrepItem[]> {
  const res = await pb.send('/api/sip/prep', { requestKey: null });
  return Array.isArray(res?.items) ? res.items : [];
}

export async function savePrepItem(item: PrepDraft): Promise<PrepItem> {
  const res = await pb.send('/api/sip/prep/save', {
    method: 'POST',
    body: { item },
    requestKey: null,
  });
  return res.item;
}

export async function deletePrepItem(id: string): Promise<void> {
  await pb.send('/api/sip/prep/delete', { method: 'POST', body: { id }, requestKey: null });
}

export async function importPrepItems(items: PrepImportItem[], replace: boolean): Promise<number> {
  const res = await pb.send('/api/sip/prep/import', {
    method: 'POST',
    body: { items, replace },
    requestKey: null,
  });
  return Number(res?.imported) || 0;
}

export async function clearPrep(): Promise<void> {
  await pb.send('/api/sip/prep/clear', { method: 'POST', body: {}, requestKey: null });
}

/** Fehlermeldung des Servers oder ein allgemeiner Text */
export function prepErrorText(err: unknown): string {
  const anyErr = err as { status?: number; response?: { message?: string } };
  if (anyErr?.status === 403) return 'Dir fehlt das Recht „Anträge vorbereiten“.';
  if (anyErr?.status === 404 && !anyErr.response?.message?.includes('Eintrag')) {
    return 'Der Server kennt „Anträge vorbereiten“ noch nicht. Ist das Server-Update eingespielt?';
  }
  return (
    anyErr?.response?.message || 'Der Server hat nicht geantwortet. Bitte versuche es noch einmal.'
  );
}

// --- Abschnitte ---

export interface PrepBlock {
  /** Fortlaufend über Antragstext und Forderungen */
  n: number;
  section: 'text' | 'forderung';
  /** Nummer innerhalb des Teils: Abschnitt 3 oder Forderung 2 */
  local: number;
  text: string;
}

/** Ein Hauptantrag in Abschnitte geteilt: jede nicht leere Zeile des Antragstexts, dann die Forderungen */
export function motionBlocks(item: Pick<PrepItem, 'text' | 'forderungspunkte'>): PrepBlock[] {
  const blocks: PrepBlock[] = [];
  item.text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((text, i) =>
      blocks.push({ n: blocks.length + 1, section: 'text', local: i + 1, text }),
    );
  item.forderungspunkte
    .map((p) => p.trim())
    .filter(Boolean)
    .forEach((text, i) =>
      blocks.push({ n: blocks.length + 1, section: 'forderung', local: i + 1, text }),
    );
  return blocks;
}

function blockName(block: PrepBlock): string {
  return block.section === 'text' ? `Abschnitt ${block.local}` : `FP ${block.local}`;
}

/** „Abschnitt 2“, „Abschnitt 2–4“, „FP 1“ oder „Abschnitt 5 bis FP 1“ */
export function rangeLabel(blocks: PrepBlock[], from: number, to: number): string {
  const first = blocks.find((b) => b.n === from);
  const last = blocks.find((b) => b.n === to) ?? first;
  if (!first || !last) return '';
  if (first === last) return blockName(first);
  if (first.section === last.section) return `${blockName(first)}–${last.local}`;
  return `${blockName(first)} bis ${blockName(last)}`;
}

export function excerptFor(blocks: PrepBlock[], from: number, to: number): string {
  return blocks
    .filter((b) => b.n >= from && b.n <= to)
    .map((b) => b.text)
    .join('\n')
    .slice(0, 3000);
}

/** Stelle, die in der Sitzung beim Nebenantrag steht */
export function placeLabel(item: PrepItem, parent?: PrepItem): string {
  if (item.lineFrom && parent) {
    const label = rangeLabel(motionBlocks(parent), item.lineFrom, item.lineTo || item.lineFrom);
    if (label) return label;
  }
  return item.lineOrParagraph;
}

/** Mehrzeiliger Text zu einer Liste von Forderungen. Nummern am Anfang fallen weg. */
export function parsePoints(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-–•*])\s*/, '').trim())
    .filter(Boolean);
}

// --- Import und Übernahme ---

const KIND_OF: Partial<Record<AntragType, PrepKind>> = {
  HAUPTANTRAG: 'HAUPTANTRAG',
  AAA: 'AAA',
  EA: 'EA',
  SA: 'SA',
  WM: 'WM',
  DIREKTE_FRAGE: 'DIREKTE_FRAGE',
};

/** Ergebnis des bisherigen Imports (Antragsmappe und Strategie) für die Vorbereitung */
export function fromImportedAntraege(antraege: SipAntrag[]): PrepImportItem[] {
  const mains = antraege
    .filter((a) => a.type === 'HAUPTANTRAG')
    .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  const mainIds = new Set(mains.map((m) => m.id));
  const items: PrepImportItem[] = mains.map((m, i) => ({
    ...emptyDraft('HAUPTANTRAG'),
    key: m.id,
    title: m.title,
    author: m.author === 'Schüler:innenparlament' ? '' : m.author,
    text: m.text || m.content || '',
    forderungspunkte: m.forderungspunkte ?? [],
    begruendung: m.begruendung ?? '',
    lineOrParagraph: m.lineOrParagraph ?? '',
    voteType: toPrepVote(m.strategyVoteType),
    orderIndex: i,
  }));
  antraege
    .filter((a) => a.type !== 'HAUPTANTRAG' && a.parentAntragId && mainIds.has(a.parentAntragId))
    .forEach((s, i) => {
      items.push({
        ...emptyDraft(KIND_OF[s.type] ?? 'SONSTIGES'),
        parentKey: s.parentAntragId,
        title: s.title,
        author: s.author === 'Delegierte:r' ? '' : s.author,
        text: s.text || s.content || '',
        begruendung: s.begruendung ?? '',
        lineOrParagraph: s.lineOrParagraph ?? '',
        voteType: toPrepVote(s.strategyVoteType),
        claimedBy: s.claimedBy ?? '',
        orderIndex: s.orderIndex ?? i,
      });
    });
  return items;
}

function toPrepVote(vote?: VoteType): PrepVote {
  return vote && vote !== 'KEINE' ? vote : '';
}

/** Anträge in der Reihenfolge der Liste: Hauptanträge, darunter ihre Nebenanträge */
export function sortedMains(items: PrepItem[]): PrepItem[] {
  return items
    .filter((i) => i.kind === 'HAUPTANTRAG')
    .sort(
      (a, b) => a.orderIndex - b.orderIndex || (a.updated ?? '').localeCompare(b.updated ?? ''),
    );
}

export function subsOf(items: PrepItem[], parentId: string): PrepItem[] {
  return items
    .filter((i) => i.parent === parentId)
    .sort((a, b) => (a.lineFrom || 1e9) - (b.lineFrom || 1e9) || a.orderIndex - b.orderIndex);
}

/** Die Vorbereitung als Anträge einer Sitzung, so wie sie sonst der Import liefert */
export function toSessionAntraege(items: PrepItem[], now = Date.now()): SipAntrag[] {
  const result: SipAntrag[] = [];
  sortedMains(items).forEach((main, index) => {
    const mainId = `antrag_prep_${main.id}`;
    const number = index + 1;
    result.push({
      id: mainId,
      type: 'HAUPTANTRAG',
      orderIndex: index,
      title: main.title,
      author: main.author || 'Schüler:innenparlament',
      content: main.text,
      text: main.text,
      rede: main.text,
      forderungspunkte: main.forderungspunkte,
      begruendung: main.begruendung || undefined,
      lineOrParagraph: main.lineOrParagraph || `Antrag ${number}`,
      targetMotionNumber: number,
      targetMotionTitle: main.title,
      strategyVoteType: main.voteType || undefined,
      isPreFab: false,
      status: 'approved',
      claimedBy: null,
      claimedAt: null,
      isActive: false,
      createdAt: new Date(now + index * 1000).toISOString(),
    });
    subsOf(items, main.id).forEach((sub, subIndex) => {
      const kind = sub.kind as AntragType;
      const place = placeLabel(sub, main);
      result.push({
        id: `${mainId}_sub_${subIndex + 1}`,
        parentAntragId: mainId,
        type: kind,
        orderIndex: index + (subIndex + 1) / 1000,
        title: sub.title || defaultSubTitle(sub.kind, place),
        content: sub.text,
        text: sub.text,
        begruendung:
          sub.kind === 'WM' || sub.kind === 'DIREKTE_FRAGE'
            ? undefined
            : sub.begruendung || undefined,
        lineOrParagraph: place || undefined,
        targetMotionNumber: number,
        targetMotionTitle: main.title,
        strategyVoteType: sub.voteType || undefined,
        author: sub.author || 'Delegierte:r',
        claimedBy: sub.claimedBy || null,
        claimedAt: sub.claimedBy ? new Date(now).toISOString() : null,
        isPreFab: false,
        status: 'approved',
        isActive: false,
        createdAt: new Date(now + index * 1000 + (subIndex + 1) * 100).toISOString(),
      });
    });
  });
  return result;
}

const SHORT: Record<PrepKind, string> = {
  HAUPTANTRAG: 'Hauptantrag',
  AAA: 'ÄA',
  EA: 'EA',
  SA: 'SA',
  WM: 'Wortmeldung',
  DIREKTE_FRAGE: 'Direkte Frage',
  SONSTIGES: 'Antrag',
};

/** „1 Hauptantrag und 3 Nebenanträge und Wortmeldungen“ */
export function countText(mains: number, subs: number, joiner = ' und '): string {
  const m = `${mains} ${mains === 1 ? 'Hauptantrag' : 'Hauptanträge'}`;
  const s = `${subs} ${subs === 1 ? 'Nebenantrag oder Wortmeldung' : 'Nebenanträge und Wortmeldungen'}`;
  return `${m}${joiner}${s}`;
}

export function kindLabel(kind: PrepKind): string {
  return SHORT[kind];
}

export function defaultSubTitle(kind: PrepKind, place: string): string {
  return place ? `${SHORT[kind]} zu ${place}` : SHORT[kind];
}
