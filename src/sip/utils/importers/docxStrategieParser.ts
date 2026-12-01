import { AntragType, SipAntrag } from '../../types';
import {
  cleanSubMotionTitle,
  matchSubMotionToHauptantrag,
  parseSiPFileNameMeta,
} from './titleMatcher';

export interface ParsedSubAntrag {
  type: AntragType;
  title: string;
  content: string;
  text: string;
  lineOrParagraph?: string;
  claimedBy?: string;
  author?: string;
  begruendung?: string;
}

export interface ParsedStrategieSection {
  motionNumber?: number;
  motionTitle: string;
  author?: string;
  forderungspunkte?: string[];
  content?: string;
  subAntraege: ParsedSubAntrag[];
  notes?: string;
}

export interface ExtractedSubMotion {
  targetMotionNumber?: number;
  targetMotionTitle?: string;
  type: AntragType;
  title: string;
  content: string;
  text: string;
  lineOrParagraph?: string;
  author?: string;
  claimedBy?: string;
  begruendung?: string;
}

function isPlaceholderClaim(candidate: string): boolean {
  const cleaned = candidate.replace(/[\s\-_.?!]/g, '').toLowerCase();
  if (!cleaned || cleaned.length <= 1) return true;
  if (/^\d+$/.test(cleaned)) return true;
  if (/^x+$/i.test(cleaned)) return true;
  if (/^(?:tbd|offen|frei|niemand|none|null|n\/a|folgt|tba|alle|nichtamanfang)$/i.test(cleaned))
    return true;
  if (/^(?:fp|forderungspunkt|z|zeile)\d*$/i.test(cleaned)) return true;
  if (/zusammenmit/i.test(cleaned)) return true;
  return false;
}

const FULL_WORD_CODES: Record<string, string> = {
  abänderungsantrag: 'ÄA',
  änderungsantrag: 'ÄA',
  erweiterungsantrag: 'EA',
  streichungsantrag: 'SA',
  wortmeldung: 'WM',
};

function matchSubMotionHeaderLine(line: string): {
  type: AntragType;
  numSuffix?: string;
  meta: string;
  inlineText: string;
} | null {
  let trimmed = line.trim();
  if (!trimmed) return null;

  // „1. EA: …“ ist ein Nebenantrag und keine Überschrift eines Hauptantrags. Ohne Doppelpunkt oder
  // Klammer bleibt es eine Überschrift, zum Beispiel „1. EA Projekte fördern“.
  trimmed = trimmed.replace(
    /^\d{1,2}[.)]\s*(?=\[?(?:AÄA|ÄA|AÄ|EA|SA|WM|Abänderungsantrag|Änderungsantrag|Erweiterungsantrag|Streichungsantrag|Wortmeldung)\s*\d*\]?\s*(?:\([^)]*\)\s*)?(?::|$))/i,
    '',
  );
  // Ausgeschriebene Wörter wie die Kürzel behandeln, aber nicht mitten in einem normalen Satz
  trimmed = trimmed.replace(
    /^((?:(?:→|->|•|-)\s*)?(?:mögliche[rs]?\s+)?)(abänderungsantrag|änderungsantrag|erweiterungsantrag|streichungsantrag|wortmeldung)(?=\s*\d*\s*(?:\([^)]*\)\s*)?(?:(?:zu\s+|zur\s+)?(?:fp|forderungspunkt|zeile)\s*\d+\s*)?(?::|$))/i,
    (_all, prefix: string, word: string) => prefix + FULL_WORD_CODES[word.toLowerCase()],
  );

  if (
    /^(?:(?:sa\s+)?unterstützende\s+wm|wm\s+(?:zu|von)\s+|allgemein\s+zum\s+fp)\b/i.test(trimmed)
  ) {
    return null;
  }

  const eddMatch = trimmed.match(
    /^(?:ende\s+der\s+debatte(?:\s*\/\s*letzte\s+minute)?|schluss\s+der\s+debatte)\s*(\([^)]*\))?\s*(?:[:\-]\s*(.*))?$/i,
  );
  if (eddMatch) {
    return {
      type: 'ENDE_DEBATTE',
      meta: (eddMatch[1] || '').trim(),
      inlineText: (eddMatch[2] || '').trim(),
    };
  }

  const subRegex =
    /^(?:(?:→|->|•|\-|\([xX\?\s\-]*\))\s*)?(?:(?:mögliche[rs]?|eventuell(?:er)?|spontaner|antwort|falls\s+[^:]{1,25}?|wenn\s+[^:]{1,25}?)\s*[:\-]?\s*)?(\[?(?:AÄA|ÄA|AÄ|EA|SA|WM)\s*(\d*)\]?)(?=\s|\(|:|\/|\-|$)(.*)$/i;
  const match = trimmed.match(subRegex);
  if (!match || !match[1]) return null;

  const rawTypeToken = match[1].toUpperCase().replace(/[\[\]\s\d]/g, '');
  const numSuffix = match[2] || undefined;
  const remainder = (match[3] || '').trim();

  const hasColon = remainder.includes(':');
  const startsWithParen = remainder.startsWith('(');
  const isEmptyRemainder = remainder.length === 0;
  const isShortNameWithoutColon =
    !hasColon &&
    !startsWithParen &&
    remainder.length > 0 &&
    remainder.length <= 28 &&
    /^(?:[\-\s]*df\b|[A-Za-zÄÖÜäöüß\s\(\)\-!?.]+)$/i.test(remainder);

  if (!hasColon && !startsWithParen && !isEmptyRemainder && !isShortNameWithoutColon) {
    return null;
  }

  let detectedType: AntragType = 'AAA';
  if (rawTypeToken.includes('EA')) detectedType = 'EA';
  else if (rawTypeToken.includes('SA')) detectedType = 'SA';
  else if (rawTypeToken.includes('WM')) detectedType = 'WM';
  else if (rawTypeToken.includes('ÄA') || rawTypeToken.includes('AÄ')) detectedType = 'AAA';

  let meta = '';
  let inlineText = '';

  if (hasColon) {
    const closeParenIdx = remainder.indexOf(')');
    const firstColonIdx = remainder.indexOf(':');
    let splitColonIdx = firstColonIdx;

    if (firstColonIdx === 0) {
      const afterFirstColon = remainder.slice(1).trim();
      const secondMatch = afterFirstColon.match(/^(\([^)]+\))\s*:\s*(.*)$/);
      if (secondMatch) {
        meta = secondMatch[1].trim();
        inlineText = secondMatch[2].trim();
        return { type: detectedType, numSuffix, meta, inlineText };
      }
    }

    if (closeParenIdx > firstColonIdx) {
      const colonAfterParen = remainder.indexOf(':', closeParenIdx);
      if (colonAfterParen !== -1) splitColonIdx = colonAfterParen;
    }

    meta = remainder.slice(0, splitColonIdx).trim();
    inlineText = remainder.slice(splitColonIdx + 1).trim();
  } else {
    meta = remainder;
    inlineText = '';
  }

  return {
    type: detectedType,
    numSuffix,
    meta,
    inlineText,
  };
}

export function parseStrategieSubMotions(rawText: string): {
  subMotions: ExtractedSubMotion[];
  generalStrategyNotes: string;
} {
  if (!rawText || !rawText.trim()) {
    return { subMotions: [], generalStrategyNotes: '' };
  }

  const normalizedRaw = rawText.normalize('NFC');
  const lines = normalizedRaw.split(/\r?\n/);
  const subMotions: ExtractedSubMotion[] = [];
  const generalNotesLines: string[] = [];

  let currentTargetMotionNumber: number | undefined;
  let currentTargetMotionTitle: string | undefined;
  let activeForderungspunkt: string | undefined;
  let expectingDocFirstHeading = false;

  let activeBuffer:
    | (ExtractedSubMotion & { numSuffix?: string; collectingReasoning?: boolean })
    | null = null;

  const flushActiveBuffer = () => {
    if (!activeBuffer) return;

    let finalText = (activeBuffer.text || '').trim();

    if (finalText) {
      finalText = finalText.replace(/^\([xX\?\s\-]+\)[:\s-]*/, '').trim();
      if (activeBuffer.claimedBy) {
        const escapedClaim = activeBuffer.claimedBy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        finalText = finalText
          .replace(new RegExp(`^\\(${escapedClaim}[\\-!\\s]*\\)[:\\s-]*`, 'i'), '')
          .trim();
      }
    }

    const fpOnlyMatch = finalText.match(/(?:(?:zu\s+|zur\s+)?(?:fp|forderungspunkt)\s*(\d+))/i);
    if (
      fpOnlyMatch &&
      (!activeBuffer.lineOrParagraph || activeBuffer.lineOrParagraph.length === 0)
    ) {
      activeBuffer.lineOrParagraph = `FP ${fpOnlyMatch[1]}`;
    }

    if (!finalText) {
      const typeDesc =
        activeBuffer.type === 'SA'
          ? 'Streichungsantrag'
          : activeBuffer.type === 'EA'
            ? 'Erweiterungsantrag'
            : activeBuffer.type === 'AAA'
              ? 'Abänderungsantrag'
              : activeBuffer.type === 'ENDE_DEBATTE'
                ? 'Antrag auf Ende der Debatte'
                : 'Wortmeldung';
      finalText = activeBuffer.lineOrParagraph
        ? `${typeDesc} zu ${activeBuffer.lineOrParagraph}`
        : `${typeDesc} zum vorliegenden Hauptantrag`;
    }

    const shortType =
      activeBuffer.type === 'AAA'
        ? 'ÄA'
        : activeBuffer.type === 'ENDE_DEBATTE'
          ? 'Ende der Debatte'
          : activeBuffer.type;
    const typeLabel = activeBuffer.numSuffix ? `${shortType} ${activeBuffer.numSuffix}` : shortType;
    const cleanFp = activeBuffer.lineOrParagraph
      ? activeBuffer.lineOrParagraph.replace(/^(?:zu|zur)\s+/i, '').trim()
      : undefined;
    const finalTitle = cleanSubMotionTitle(cleanFp ? `${typeLabel} (${cleanFp})` : typeLabel);

    subMotions.push({
      targetMotionNumber: activeBuffer.targetMotionNumber,
      targetMotionTitle: activeBuffer.targetMotionTitle,
      type: activeBuffer.type,
      title: finalTitle,
      text: finalText,
      content: finalText,
      lineOrParagraph: activeBuffer.lineOrParagraph,
      claimedBy: activeBuffer.claimedBy,
      begruendung:
        activeBuffer.type === 'WM' || activeBuffer.type === 'DIREKTE_FRAGE'
          ? undefined
          : activeBuffer.begruendung?.trim() || undefined,
      author: activeBuffer.author || activeBuffer.claimedBy || 'Delegierte:r',
    });

    activeBuffer = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const fileBannerMatch = line.match(/^---\s*Strategie\s*:\s*(.+?)\s*---$/i);
    if (fileBannerMatch) {
      flushActiveBuffer();
      const rawFileName = fileBannerMatch[1].trim();
      activeForderungspunkt = undefined;
      expectingDocFirstHeading = true;

      if (!/erweiterungs.*abänderungs|sammel|legende|formatierung/i.test(rawFileName)) {
        const meta = parseSiPFileNameMeta(rawFileName);
        currentTargetMotionNumber = meta.motionNumber;
        currentTargetMotionTitle = meta.title;
      } else {
        currentTargetMotionNumber = undefined;
        currentTargetMotionTitle = undefined;
      }
      continue;
    }

    if (expectingDocFirstHeading) {
      expectingDocFirstHeading = false;
      if (
        !matchSubMotionHeaderLine(line) &&
        !/^(?:strategie|gegenwehr|info|forderungspunkt)\b/i.test(line) &&
        line.length < 120
      ) {
        const docHeadingTitle = line.split(/\s+[\-–]\s+/)[0].trim();
        if (
          docHeadingTitle.length >= 5 &&
          (!currentTargetMotionTitle || currentTargetMotionTitle.length < docHeadingTitle.length)
        ) {
          currentTargetMotionTitle = docHeadingTitle;
        }
        continue;
      }
    }

    const headerMatch = line.match(
      /^(?:strategie\s+(?:für|zu)\s+)?(?:haupt)?antrag\s*(\d+)[:.]?\s*(.*)$/i,
    );
    if (headerMatch) {
      flushActiveBuffer();
      currentTargetMotionNumber = parseInt(headerMatch[1], 10);
      currentTargetMotionTitle = headerMatch[2]?.trim() || undefined;
      activeForderungspunkt = undefined;
      continue;
    }

    const numHeaderMatch = line.match(/^(\d{1,2})\.\s+([A-ZÄÖÜ].*)$/);
    if (numHeaderMatch && line.length < 120 && !matchSubMotionHeaderLine(line)) {
      flushActiveBuffer();
      currentTargetMotionNumber = parseInt(numHeaderMatch[1], 10);
      currentTargetMotionTitle = numHeaderMatch[2].trim();
      activeForderungspunkt = undefined;
      continue;
    }

    const fpSectionMatch = line.match(/^forderungspunkt\s*(\d+)\s*[:.]?\s*$/i);
    if (fpSectionMatch) {
      flushActiveBuffer();
      activeForderungspunkt = `FP ${fpSectionMatch[1]}`;
      continue;
    }

    const subHeader = matchSubMotionHeaderLine(line);
    if (subHeader) {
      flushActiveBuffer();
      const { type: detectedType, numSuffix, meta, inlineText } = subHeader;

      let lineOrParagraph: string | undefined;
      const fpMatch = (meta + ' ' + inlineText).match(
        /(?:(?:zu\s+|zur\s+)?(?:fp|forderungspunkt|zeile|z\.)\s*\d+|§\s*\d+)/i,
      );
      if (fpMatch) {
        lineOrParagraph = fpMatch[0].replace(/^(?:zu|zur)\s+/i, '').trim();
      } else if (activeForderungspunkt) {
        lineOrParagraph = activeForderungspunkt;
      }

      let claimedBy: string | undefined;
      const parenMatches = Array.from(
        (meta + ' ' + inlineText.slice(0, 50)).matchAll(/\(([^)]+)\)?/g),
      );
      for (const m of parenMatches) {
        const rawCandidate = m[1]
          .replace(/\b(?:zu|zur)?\s*(?:fp|forderungspunkt)\s*\d+\b/gi, '')
          .replace(/^x+(?=[a-zäöüß]{3,})/i, '')
          .replace(/[\-!\s]+$/g, '')
          .replace(/^[\-!\s]+/g, '')
          .trim();
        if (!isPlaceholderClaim(rawCandidate)) {
          claimedBy = rawCandidate;
          break;
        }
      }

      if (!claimedBy && meta) {
        const bareMeta = meta
          .replace(/[()\[\]]/g, '')
          .replace(/\b(?:zu|zur)?\s*(?:fp|forderungspunkt|df)\s*\d*\b/gi, '')
          .replace(/[\-!\s]+$/g, '')
          .replace(/^[\-!\s]+/g, '')
          .trim();
        if (
          bareMeta &&
          bareMeta.length >= 2 &&
          bareMeta.length <= 25 &&
          !isPlaceholderClaim(bareMeta)
        ) {
          claimedBy = bareMeta;
        }
      }

      activeBuffer = {
        targetMotionNumber: currentTargetMotionNumber,
        targetMotionTitle: currentTargetMotionTitle,
        type: detectedType,
        numSuffix,
        title: '',
        text: inlineText,
        content: inlineText,
        lineOrParagraph,
        claimedBy: claimedBy || undefined,
        author: claimedBy || 'Delegierte:r',
      };
      continue;
    }

    if (
      /^(?:(?:sa\s+)?unterstützende\s+wm|wm\s+(?:zu|von)\s+|allgemein\s+zum\s+fp)\b/i.test(line) ||
      /^(?:mögliche\s+gegenargumente|wichtige\s+bildungspolitische\s+infos|auszug\s+aus\s+der\s+lbvo|rechtliche\s+grundlagen|hilfreiche\s+strategien)\b/i.test(
        line,
      ) ||
      /^(?:antrags?stell(?:er(?:[_:*\/]?-?in(?:nen)?)?|ende[rn]?)|(?:eingereicht|eingebracht)\s*von|autor(?:[_:*\/]?-?in(?:nen)?)?|antragstext|siehe\s+sip-?antragsmappe|strategie(?:\s*\(extern\))?|gegenwehr|info(?:rmation|s)?)\s*[:\-]/i.test(
        line,
      ) ||
      /^(?:mögliche\s+df|interne\s+df|df|direktfrage|direkte\s+frage|mögliche\s+problemstellung|problem(?:stellung)?)\s*(?:\d+|\([^)]*\))?\s*[:\-]/i.test(
        line,
      )
    ) {
      flushActiveBuffer();
      if (/^strategie(?:\s*\(extern\))?\s*[:\-]/i.test(line)) {
        const prefix = currentTargetMotionTitle ? `[${currentTargetMotionTitle}] ` : '';
        generalNotesLines.push(`${prefix}${line}`);
      }
      continue;
    }

    if (activeBuffer) {
      const reasoningHeading = line.match(/^begründung\s*[:\-]?\s*(.*)$/i);

      if (reasoningHeading) {
        activeBuffer.collectingReasoning = true;
        const remainder = reasoningHeading[1].trim();
        if (remainder) {
          activeBuffer.begruendung = activeBuffer.begruendung
            ? `${activeBuffer.begruendung}\n${remainder}`
            : remainder;
        }
        continue;
      }

      if (activeBuffer.collectingReasoning) {
        activeBuffer.begruendung = activeBuffer.begruendung
          ? `${activeBuffer.begruendung}\n${line}`
          : line;
      } else {
        activeBuffer.text = activeBuffer.text ? `${activeBuffer.text}\n${line}` : line;
        activeBuffer.content = activeBuffer.text;
      }
    }
  }

  flushActiveBuffer();

  return {
    subMotions,
    generalStrategyNotes: generalNotesLines.join('\n').trim(),
  };
}

export function parseStrategieText(rawText: string): {
  sections: ParsedStrategieSection[];
  generalStrategyNotes: string;
} {
  const { subMotions, generalStrategyNotes } = parseStrategieSubMotions(rawText);
  const sections: ParsedStrategieSection[] = [];
  const map = new Map<number | string, ParsedStrategieSection>();

  for (const sm of subMotions) {
    const key = sm.targetMotionTitle ?? sm.targetMotionNumber ?? 'global';
    let sec = map.get(key);
    if (!sec) {
      sec = {
        motionNumber: sm.targetMotionNumber,
        motionTitle:
          sm.targetMotionTitle ||
          (sm.targetMotionNumber
            ? `Antrag ${sm.targetMotionNumber}`
            : 'Allgemeine Strategieanträge'),
        subAntraege: [],
      };
      map.set(key, sec);
      sections.push(sec);
    }
    sec.subAntraege.push({
      type: sm.type,
      title: sm.title,
      content: sm.content,
      text: sm.text,
      lineOrParagraph: sm.lineOrParagraph,
      author: sm.author,
      claimedBy: sm.claimedBy,
      begruendung: sm.begruendung,
    });
  }

  return { sections, generalStrategyNotes };
}

export function createNebenantraegeFromExtracted(
  subMotions: ExtractedSubMotion[],
  hauptantraege: SipAntrag[] = [],
  baseTimestamp: number = Date.now(),
): {
  nebenantraege: SipAntrag[];
  matchedSectionsCount: number;
} {
  const nebenantraege: SipAntrag[] = [];
  const subCounterPerParent: Record<string, number> = {};
  let matchedCount = 0;

  for (let idx = 0; idx < subMotions.length; idx++) {
    const sub = subMotions[idx];
    const { parent, confidence } = matchSubMotionToHauptantrag(sub, hauptantraege);
    if (parent) {
      matchedCount++;
    }

    const parentId = parent?.id;
    const parentOrderIndex = parent?.orderIndex ?? 9999;
    const parentKey =
      parentId || sub.targetMotionTitle || `unlinked_${sub.targetMotionNumber ?? 0}`;
    const subIdx = (subCounterPerParent[parentKey] || 0) + 1;
    subCounterPerParent[parentKey] = subIdx;

    const fullText = sub.text || sub.content;
    nebenantraege.push({
      id: parentId ? `${parentId}_sub_${subIdx}` : `antrag_sub_${idx + 1}`,
      parentAntragId: parentId,
      orderIndex: parentId ? parentOrderIndex + subIdx / 1000 : 9999 + idx / 1000,
      type: sub.type,
      title: cleanSubMotionTitle(sub.title),
      content: fullText,
      text: fullText,
      lineOrParagraph: sub.lineOrParagraph || parent?.lineOrParagraph,
      targetMotionNumber: sub.targetMotionNumber,
      targetMotionTitle: sub.targetMotionTitle,
      matchConfidence: confidence,
      author: sub.author || 'Delegierte:r',
      claimedBy: sub.claimedBy || null,
      begruendung:
        sub.type === 'WM' || sub.type === 'DIREKTE_FRAGE'
          ? undefined
          : sub.begruendung?.trim() || undefined,
      claimedAt: sub.claimedBy ? new Date().toISOString() : null,
      isPreFab: false,
      status: 'approved' as const,
      isActive: false,
      createdAt: new Date(baseTimestamp + parentOrderIndex * 1000 + subIdx * 100).toISOString(),
    });
  }

  return { nebenantraege, matchedSectionsCount: matchedCount };
}
