import { SipAntrag, StrategyMatchConfidence } from '../../types';

/**
 * Entfernt Personennamen (z.B. "(Simon)", "- Simon") und Platzhalter (z.B. "(XX)", "(XXX)")
 * aus dem Titel einer Wortmeldung oder eines Nebenantrags, sodass der Name nur dort steht,
 * wo "geclaimed von" bzw. "noch nicht vergeben" angezeigt wird.
 */
export function cleanSubMotionTitle(rawTitle: string): string {
  if (!rawTitle) return '';
  let clean = rawTitle;
  clean = clean.replace(/\s*[\-–]\s*[A-ZÄÖÜa-zäöüß\s.\-]+$/, '');
  clean = clean.replace(/\s*\([xX\?\s\-]+\)/gi, '');
  clean = clean.replace(
    /\s*\((?!(?:zu\s+|zur\s+)?(?:fp|forderungspunkt|zeile|z\.|§)\b)[^)]+\)/gi,
    '',
  );
  clean = clean.replace(/\b(?:zu|zur)\s+(fp|forderungspunkt|zeile|z\.|§)\s*(\d+)\b/gi, '($1 $2)');
  clean = clean.replace(/[:\-–\s]+$/, '');
  return clean.replace(/\s+/g, ' ').trim();
}

/**
 * Normalisiert Antragstitel für den intelligenten Abgleich zwischen
 * SiP-Antragsmappe und Strategie-Dokument.
 */
export function normalizeTitleForMatching(title: string): string {
  if (!title) return '';
  return (
    title
      .normalize('NFC')
      .toLowerCase()
      .replace(/^---\s*(?:strategie|antrag)\s*:\s*/gi, '')
      .replace(/\s*---$/gi, '')
      .replace(/\.(?:pdf|docx|doc|txt|md)$/i, '')
      .replace(/_strategie$/i, '')
      .replace(/^strategie[\s_\-]*\d*[\s_\-]*/i, '')
      .replace(/^(?:(?:haupt)?antrag|top)\s+\d+\s*[\.:\-\s]+/gi, '')
      .replace(
        /^(?:(?:strategie\s+(?:für|zu)\s+)?(?:go[\s\-]*)?(?:haupt|initiativ)?antrag(?:\s+aus\s+dem\s+ausschuss)?|top)\s*\d*[\.:\-\s]*/gi,
        '',
      )
      .replace(/^\d{1,2}[\._:\-\s]+/g, '')
      .replace(/^\[[a-zäöü\s-]+\][:\s-]*/gi, '')
      .replace(/\([^)]+\)$/g, '')
      .replace(/[\u2013\u2014_]/g, ' ')
      .replace(/[.,:;!?'"„“”«»()\[\]{}\/\\-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const SIP_TITLE_STOPWORDS = new Set([
  'schule',
  'schulen',
  'schueler',
  'schüler',
  'schuelerinnen',
  'schülerinnen',
  'bildung',
  'antrag',
  'hauptantrag',
  'ausschuss',
  'vorarlberg',
  'vorarlberger',
  'mehr',
  'fuer',
  'für',
  'eine',
  'einer',
  'einem',
  'einen',
  'durch',
  'oder',
  'sowie',
  'nach',
  'beim',
  'jetzt',
  'unsere',
  'unseren',
  'unserer',
  'alle',
  'allen',
  'statt',
]);

export function calculateTitleSimilarityScore(titleA: string, titleB: string): number {
  const normA = normalizeTitleForMatching(titleA);
  const normB = normalizeTitleForMatching(titleB);

  if (!normA || !normB) return 0;
  if (normA === normB) return 1.0;
  if (normA.length >= 8 && normB.length >= 8 && (normA.includes(normB) || normB.includes(normA))) {
    return 0.9;
  }

  const extractSignificantWords = (norm: string) => {
    const allWords = norm.split(' ').filter((w) => w.length > 2);
    const coreWords = allWords.filter((w) => !SIP_TITLE_STOPWORDS.has(w));
    return new Set(coreWords.length > 0 ? coreWords : allWords);
  };

  const wordsA = extractSignificantWords(normA);
  const wordsB = extractSignificantWords(normB);
  if (wordsA.size === 0 || wordsB.size === 0) return 0;

  let common = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) common++;
  }

  return common / Math.min(wordsA.size, wordsB.size);
}

/**
 * Prüft, ob zwei Titel (Antragsmappe vs. Strategie) zum selben Hauptantrag gehören.
 */
export function isTitleMatching(titleA: string, titleB: string): boolean {
  return calculateTitleSimilarityScore(titleA, titleB) >= 0.65;
}

/**
 * Deterministische 5-Stufen-Zuordnung eines Strategie-Nebenantrags zum passenden Hauptantrag.
 * WICHTIG: Kein stiller Fallback auf `hauptantraege[0]`! Nicht zuordenbare Einträge erhalten `UNMATCHED`.
 */
export function matchSubMotionToHauptantrag(
  sub: {
    parentAntragId?: string;
    targetMotionNumber?: number;
    targetMotionTitle?: string;
    matchConfidence?: StrategyMatchConfidence;
  },
  hauptantraege: SipAntrag[],
): { parent?: SipAntrag; confidence: StrategyMatchConfidence } {
  if (hauptantraege.length === 0) {
    return { parent: undefined, confidence: 'UNMATCHED' };
  }

  // 0. Manuelle Zuordnung durch Benutzer im Review-Modal hat immer Vorrang
  if (sub.matchConfidence === 'MANUAL' && sub.parentAntragId) {
    const manualParent = hauptantraege.find((h) => h.id === sub.parentAntragId);
    if (manualParent) {
      return { parent: manualParent, confidence: 'MANUAL' };
    }
  }

  // Stufe 1: Exakter normalisierter Titel-Slug
  if (sub.targetMotionTitle) {
    const normTarget = normalizeTitleForMatching(sub.targetMotionTitle);
    if (normTarget) {
      const exactTitleParent = hauptantraege.find(
        (h) => normalizeTitleForMatching(h.title) === normTarget,
      );
      if (exactTitleParent) {
        return { parent: exactTitleParent, confidence: 'EXACT_TITLE' };
      }
    }
  }

  // Stufe 2: Kanonische Antragsnummer (100% deterministisch bei Antragsnummer)
  if (sub.targetMotionNumber !== undefined) {
    const numberParent = hauptantraege.find(
      (h, hIdx) => (h.targetMotionNumber ?? hIdx + 1) === sub.targetMotionNumber,
    );
    if (numberParent) {
      return { parent: numberParent, confidence: 'EXACT_NUMBER' };
    }
  }

  // Stufe 3: Stoppwort-bereinigter Kern-Schlagwort-Abgleich (höchster Score >= 0.65)
  if (sub.targetMotionTitle) {
    let bestCandidate: SipAntrag | undefined;
    let bestScore = 0;
    for (const h of hauptantraege) {
      const score = calculateTitleSimilarityScore(sub.targetMotionTitle, h.title);
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = h;
      }
    }
    if (bestCandidate && bestScore >= 0.65) {
      return { parent: bestCandidate, confidence: 'HIGH_SIMILARITY' };
    }
  }

  // Stufe 4: Falls bereits eine gültige parentAntragId gesetzt war
  if (sub.parentAntragId) {
    const existingParent = hauptantraege.find((h) => h.id === sub.parentAntragId);
    if (existingParent) {
      return { parent: existingParent, confidence: sub.matchConfidence || 'EXACT_NUMBER' };
    }
  }

  // Stufe 5: Kein stiller Mülleimer-Fallback auf Antrag 1!
  return { parent: undefined, confidence: 'UNMATCHED' };
}

/**
 * Extrahiert Nummer, Titel und Autor aus einem typischen Vorarlberger SiP-Dateinamen
 * z.B. "1_Bildung muss bewegen - Schulen ins 21. Jahrhundert bringen_Anna Huwe.docx"
 * oder "Strategie_10_Schule als Werkstatt der Zukunft_Nick_Klein.docx"
 */
export function parseSiPFileNameMeta(fileName: string): {
  motionNumber?: number;
  title: string;
  author?: string;
} {
  const clean = fileName
    .normalize('NFC')
    .replace(/^---\s*(?:Strategie|Antrag)\s*:\s*/i, '')
    .replace(/\s*---$/i, '')
    .replace(/\.(?:pdf|docx|doc|txt|md)$/i, '')
    .replace(/_strategie$/i, '')
    .trim();

  let rest = clean.replace(/^strategie[\s_\-]+/i, '').trim();
  let motionNumber: number | undefined;

  const numMatch = rest.match(/^(\d{1,2})[\._\-\s]+(.*)$/);
  if (numMatch) {
    motionNumber = parseInt(numMatch[1], 10);
    rest = numMatch[2].trim();
  }

  const parts = rest
    .split('_')
    .map((p) => p.trim())
    .filter(Boolean);
  let author: string | undefined;
  let title = rest;

  if (parts.length >= 2) {
    const lastPart = parts[parts.length - 1];
    const secondLastPart = parts.length >= 3 ? parts[parts.length - 2] : undefined;
    const looksLikeFullPersonName = (s: string) =>
      /^[A-ZÄÖÜ][a-zäöüß]+(?:\s+[A-ZÄÖÜ][a-zäöüß\-]+){1,2}$/.test(s);
    const looksLikeSingleNameToken = (s: string) => /^[A-ZÄÖÜ][a-zäöüß\-]{1,20}$/.test(s);

    if (
      secondLastPart &&
      looksLikeFullPersonName(lastPart) &&
      looksLikeFullPersonName(secondLastPart)
    ) {
      author = `${secondLastPart}, ${lastPart}`;
      title = parts.slice(0, -2).join(': ').trim();
    } else if (looksLikeFullPersonName(lastPart)) {
      author = lastPart;
      title = parts.slice(0, -1).join(': ').trim();
    } else if (
      secondLastPart &&
      looksLikeSingleNameToken(secondLastPart) &&
      looksLikeSingleNameToken(lastPart)
    ) {
      author = `${secondLastPart} ${lastPart}`;
      title = parts.slice(0, -2).join(': ').trim();
    } else if (motionNumber !== undefined && looksLikeSingleNameToken(lastPart)) {
      author = lastPart;
      title = parts.slice(0, -1).join(': ').trim();
    } else {
      title = parts.join(': ').trim();
    }
  }

  return { motionNumber, title: title || clean, author };
}
