import { SipAntrag } from '../../types';
import { parseSiPFileNameMeta } from './titleMatcher';

export interface ParsedHauptAntrag {
  index: number;
  rawTitle: string;
  cleanTitle: string;
  author: string;
  lineOrParagraph?: string;
  content: string;
  text: string;
  forderungspunkte: string[];
}

export function isHeaderOrFooterLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^---\s*seite\s*\d+\s*---\s*$/i.test(trimmed)) return true;
  if (/^(?:vorarlberger\s+)?schüler(?:_|:|\*|\/)?innenparlament\s*$/i.test(trimmed)) return true;
  if (/^(?:sip\s+)?antragsmappe(?:\s+\d+[\.\/]\s*sip)?\s*$/i.test(trimmed)) return true;
  if (/^sip\s*$/i.test(trimmed)) return true;
  if (/^vorarlberg\s*$/i.test(trimmed)) return true;
  if (/^sip\s+vorarlberg\s*$/i.test(trimmed)) return true;
  if (/^\d{1,3}\s*$/.test(trimmed)) return true;
  if (/^seite\s+\d+(?:\s*(?:von|\/)\s*\d+)?\s*$/i.test(trimmed)) return true;
  return false;
}

function isTableOfContentsLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^inhaltsverzeichnis\s*[:.]?\s*$/i.test(trimmed)) return true;
  if (/\.{3,}\s*\d{1,3}\s*$/.test(trimmed)) return true;
  return false;
}

function cleanPdfKerningArtifacts(text: string): string {
  return text
    .replace(/([A-Za-zÄÖÜäöüß])\s+([ćčšžđĆČŠŽĐ])\s*,/g, '$1$2,')
    .replace(/([A-Za-zÄÖÜäöüß])\s+([ćčšžđĆČŠŽĐ])\b/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseAntragsmappeText(rawText: string): {
  hauptAntraege: ParsedHauptAntrag[];
  goExcluded: boolean;
} {
  if (!rawText || !rawText.trim()) {
    return { hauptAntraege: [], goExcluded: false };
  }

  const normalizedRaw = rawText.normalize('NFC');
  let cleanText = normalizedRaw;
  let goExcluded = false;

  const rawAllLines = normalizedRaw.split(/\r?\n/);
  let lastAuthorLineIdx = -1;
  for (let i = 0; i < rawAllLines.length; i++) {
    if (
      /^(?:antrags?stell(?:er(?:[_:*\/]?-?in(?:nen)?)?|ende[rn]?)|(?:eingereicht|eingebracht)\s*von|autor(?:[_:*\/]?-?in(?:nen)?)?)\s*[:\-]/i.test(
        rawAllLines[i].trim(),
      )
    ) {
      lastAuthorLineIdx = i;
    }
  }

  for (let i = Math.max(0, lastAuthorLineIdx + 1); i < rawAllLines.length; i++) {
    const t = rawAllLines[i].trim();
    if (!t || isTableOfContentsLine(t)) continue;
    if (/^(?:anhang\s*:?\s*)?geschäftsordnung(?:\s+des\s+vorarlberger|\s*\(go\)|\s*$)/i.test(t)) {
      cleanText = rawAllLines.slice(0, i).join('\n');
      goExcluded = true;
      break;
    }
  }

  if (!goExcluded) {
    const goAppendixRegex =
      /(?:\r?\n)\s*(?:---\s*seite\s*\d+\s*---\s*\r?\n\s*)?(?:anhang\s*:?\s*)?geschäftsordnung(?:\s+des\s+vorarlberger(?:\s+|\s*\r?\n\s*)schüler(?:_|:|\*|\/)?innenparlaments|\s*\(go\))?\s*(?:\r?\n)+\s*§\s*1\b/i;
    const goMatch = cleanText.match(goAppendixRegex);
    if (goMatch && typeof goMatch.index === 'number' && goMatch.index > 300) {
      cleanText = cleanText.slice(0, goMatch.index);
      goExcluded = true;
    }
  }

  let rawBlocks: string[] = [];

  if (/---\s*Antrag\s*:/i.test(cleanText)) {
    rawBlocks = cleanText
      .split(/(?=---\s*Antrag\s*:)/gi)
      .map((b) => b.trim())
      .filter((b) => b.length > 15);
  }

  if (rawBlocks.length <= 1) {
    const cleanedDocLines = cleanText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !isHeaderOrFooterLine(l) && !isTableOfContentsLine(l));

    const authorIndices: number[] = [];
    for (let i = 0; i < cleanedDocLines.length; i++) {
      if (
        /^(?:antrags?stell(?:er(?:[_:*\/]?-?in(?:nen)?)?|ende[rn]?)|(?:eingereicht|eingebracht)\s*von|autor(?:[_:*\/]?-?in(?:nen)?)?)\s*[:\-]/i.test(
          cleanedDocLines[i],
        )
      ) {
        authorIndices.push(i);
      }
    }

    if (authorIndices.length >= 1) {
      const blockStartIndices: number[] = [];
      const explicitMotionPrefixRegex =
        /^(?:(?:go[\s\-]*)?(?:haupt|initiativ)?antrag(?:\s+aus\s+dem\s+ausschuss|\s+zur\s+geschäftsordnung|\s*\d+)?\s*(?:[:\.]|$)|top\s*\d+)/i;

      for (let idx = 0; idx < authorIndices.length; idx++) {
        const aIdx = authorIndices[idx];
        const minAllowedIdx = idx === 0 ? 0 : authorIndices[idx - 1] + 2;
        let startIdx = Math.max(minAllowedIdx, aIdx - 1);

        for (let lookback = 3; lookback >= 1; lookback--) {
          const candIdx = aIdx - lookback;
          if (
            candIdx >= minAllowedIdx &&
            explicitMotionPrefixRegex.test(cleanedDocLines[candIdx])
          ) {
            startIdx = candIdx;
            break;
          }
        }

        if (startIdx === aIdx - 1 && aIdx - 2 >= minAllowedIdx) {
          const prevLine = cleanedDocLines[aIdx - 2];
          const isBulletOrDemand =
            /^(?:[0-9]+[\.\)]|[\u2022\u2023\u25CF\u25CB\u25AA\u25AB\u25E6\u2043\u2219\uF0B7\uF0A7\*\-–]|\([0-9]+\))\s*/.test(
              prevLine,
            ) || /fordert/i.test(prevLine);
          const endsLikeSentence = /[.;!”"']$/.test(prevLine);
          if (!isBulletOrDemand && !endsLikeSentence && prevLine.length < 95) {
            startIdx = aIdx - 2;
          }
        }

        blockStartIndices.push(startIdx);
      }

      for (let idx = 0; idx < blockStartIndices.length; idx++) {
        const start = blockStartIndices[idx];
        const end =
          idx + 1 < blockStartIndices.length ? blockStartIndices[idx + 1] : cleanedDocLines.length;
        const blockStr = cleanedDocLines.slice(start, end).join('\n').trim();
        if (blockStr.length > 15) {
          rawBlocks.push(blockStr);
        }
      }
    }
  }

  if (rawBlocks.length <= 1) {
    const primaryRegex =
      /(?=(?:^|\r?\n)(?:---\s*seite\s*\d+\s*---\s*\r?\n)?(?:(?:haupt)?antrag\s*\d+[:.]?|top\s*\d+[:.]?)\s*)/gi;
    const primarySplit = cleanText
      .split(primaryRegex)
      .map((b) => b.trim())
      .filter((b) => b.length > 15);
    if (primarySplit.length > 1) {
      rawBlocks = primarySplit;
    }
  }

  if (rawBlocks.length <= 1) {
    const fallbackRegex =
      /(?=(?:^|\r?\n)(?:---\s*seite\s*\d+\s*---\s*\r?\n)?\d{1,2}\.\s+[A-ZÄÖÜ][^\r\n]{3,100}(?:\r?\n)+[^\r\n]*(?:antrags?steller|schule|antragstext|daher fordert))/gi;
    const fallbackSplit = cleanText
      .split(fallbackRegex)
      .map((b) => b.trim())
      .filter((b) => b.length > 15);
    rawBlocks =
      fallbackSplit.length > 1 ? fallbackSplit : rawBlocks.length > 0 ? rawBlocks : [cleanText];
  }

  const hauptAntraege: ParsedHauptAntrag[] = [];
  let counter = 1;

  for (const block of rawBlocks) {
    let fileMetaTitle = '';
    let fileMetaAuthor = '';
    let fileMetaNum: number | undefined;

    const fileBannerMatch = block.match(/^---\s*Antrag\s*:\s*([^\r\n]+?)\s*---/i);
    if (fileBannerMatch) {
      const parsedMeta = parseSiPFileNameMeta(fileBannerMatch[1]);
      fileMetaTitle = parsedMeta.title;
      fileMetaAuthor = parsedMeta.author || '';
      fileMetaNum = parsedMeta.motionNumber;
    }

    const strippedBlock = block
      .replace(/^---\s*Antrag\s*:\s*[^\r\n]+?\s*---/gi, '')
      .replace(/---\s*seite\s*\d+\s*---\s*/gi, '')
      .trim();

    const lines = strippedBlock
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !isHeaderOrFooterLine(l) && !isTableOfContentsLine(l));

    if (lines.length === 0) continue;

    const authorLineIndex = lines.findIndex((l) =>
      /^(?:antrags?stell(?:er(?:[_:*\/]?-?in(?:nen)?)?|ende[rn]?)|(?:eingereicht|eingebracht)\s*von|autor(?:[_:*\/]?-?in(?:nen)?)?)\s*[:\-]/i.test(
        l,
      ),
    );

    let titleLines: string[] = [];
    if (authorLineIndex > 0) {
      titleLines = lines.slice(0, authorLineIndex);
    } else {
      const explicitHeaderIndex = lines.findIndex((l) => /(?:(?:haupt)?antrag|top)\s*\d+/i.test(l));
      const hIdx = explicitHeaderIndex >= 0 ? explicitHeaderIndex : 0;
      titleLines = [lines[hIdx] || fileMetaTitle || lines[0]];
    }

    const filteredTitleLines = titleLines.filter(
      (l, idx) =>
        !(
          titleLines.length > 1 &&
          idx === 0 &&
          /^(?:(?:go[\s\-]*)?(?:haupt|initiativ)?antrag|top)\s*\d*\s*[:.]?\s*$/i.test(l)
        ),
    );

    const headerLine =
      (filteredTitleLines.length > 0 ? filteredTitleLines : titleLines).join(' ').trim() ||
      fileMetaTitle ||
      lines[0];

    const hasMotionIndicators =
      /(?:(?:haupt|initiativ)?antrag|top)\s*\d*/i.test(titleLines.join(' ')) ||
      authorLineIndex !== -1 ||
      /antragstext|(?:daher|darum|deshalb)\s+fordert|forderungspunkt\s*\d+/i.test(strippedBlock) ||
      Boolean(fileBannerMatch);

    if (
      /^inhaltsverzeichnis|^geschäftsordnung\s+des\s+vorarlberger|vorab-kommentierung|liebe\s+schüler/i.test(
        headerLine,
      ) ||
      !hasMotionIndicators
    ) {
      continue;
    }

    const numMatch =
      titleLines[0]?.match(/\b(?:(?:haupt)?antrag|top)\s*(\d{1,2})\b/i) ||
      (lines[0] && /^\d{1,2}$/.test(lines[0]) ? [null, lines[0]] : null);
    const motionNum = fileMetaNum || (numMatch ? parseInt(numMatch[1], 10) : counter);
    const lineOrParagraph = `Antrag ${motionNum}`;

    let author = fileMetaAuthor || 'Schüler:innenparlament';
    let extraAuthorLineIndex = -1;
    if (authorLineIndex >= 0) {
      const match = lines[authorLineIndex].match(
        /^(?:antrags?stell(?:er(?:[_:*\/]?-?in(?:nen)?)?|ende[rn]?)|(?:eingereicht|eingebracht)\s*von|autor(?:[_:*\/]?-?in(?:nen)?)?)\s*[:\-]\s*(.+)$/i,
      );
      if (match && match[1]) {
        author = match[1].replace(/^[^\wÄÖÜäöüß]+/, '').trim();
        if (
          (/[,]$/.test(author) || /\bund$/i.test(author)) &&
          authorLineIndex + 1 < lines.length &&
          lines[authorLineIndex + 1].length < 60
        ) {
          author = `${author} ${lines[authorLineIndex + 1].trim()}`;
          extraAuthorLineIndex = authorLineIndex + 1;
        }
      }
    } else {
      const authorMatch = strippedBlock.match(
        /(?:antrags?stell(?:er(?:[_:*\/]?-?in(?:nen)?)?|ende[rn]?)|(?:eingereicht|eingebracht)\s*von|autor(?:[_:*\/]?-?in(?:nen)?)?)\s*[:\-]\s*([^\r\n]+)/i,
      );
      if (authorMatch && authorMatch[1]) {
        author = authorMatch[1].replace(/^[^\wÄÖÜäöüß]+/, '').trim();
      }
    }
    author = cleanPdfKerningArtifacts(author);

    let cleanTitle = cleanPdfKerningArtifacts(headerLine)
      .replace(
        /^(?:antrags?stell(?:er(?:[_:*\/]?-?in(?:nen)?)?|ende[rn]?)|(?:eingereicht|eingebracht)\s*von)\s*[:\-].*$/i,
        '',
      )
      .replace(
        /^(?:(?:go[\s\-]*)?(?:haupt)?antrag(?:\s+\d+\s*[:.]?|\s*[:.])|top\s+\d+\s*[:.]?|\d{1,2}\.\s*)/i,
        '',
      )
      .trim();

    if (!cleanTitle && fileMetaTitle) {
      cleanTitle = fileMetaTitle;
    }
    if (!cleanTitle) {
      cleanTitle = `Antrag ${motionNum}`;
    }

    const bodyStartIdx =
      authorLineIndex >= 0
        ? extraAuthorLineIndex >= 0
          ? extraAuthorLineIndex + 1
          : authorLineIndex + 1
        : filteredTitleLines.length;
    const bodyLines = lines.slice(bodyStartIdx);

    const forderungIntroRegex =
      /^(?:(?:daher|darum|deshalb|somit|hiermit)\s+fordert\s+.*[:\-]\s*|(?:das\s+)?(?:vorarlberger\s+)?(?:schüler(?:_|:|\*|\/)?innenparlament|sip[\s\-]*ausschuss)\s+fordert\s*[:\-]?\s*|fordert\s*[:\-]\s*)$/i;

    const forderungLineIdx = bodyLines.findIndex((l) => forderungIntroRegex.test(l));
    const forderungspunkte: string[] = [];
    let contentText = '';

    const bulletRegex =
      /^(?:[0-9]+[\.\)]|[\u2022\u2023\u25CF\u25CB\u25AA\u25AB\u25E6\u2043\u2219\uF0B7\uF0A7\*\-–]|\([0-9]+\))\s*/;

    if (forderungLineIdx >= 0) {
      const leadLines = bodyLines.slice(0, forderungLineIdx);
      const afterLines = bodyLines.slice(forderungLineIdx + 1);

      const leadInText = leadLines.join('\n\n').trim();
      let inDemands = true;
      const reasoningAfterLines: string[] = [];

      for (let i = 0; i < afterLines.length; i++) {
        const line = afterLines[i];
        if (/^[:\-–\s]+$/.test(line)) continue;

        if (/^(?:begründung|sachverhalt|erläuterung|anmerkung)\s*[:\-]?\s*$/i.test(line)) {
          inDemands = false;
          reasoningAfterLines.push(line);
          continue;
        }

        const isBullet = bulletRegex.test(line);

        if (inDemands) {
          if (isBullet) {
            const cleanFp = line.replace(bulletRegex, '').trim();
            if (cleanFp.length > 0) {
              forderungspunkte.push(cleanFp);
            }
          } else if (forderungspunkte.length > 0) {
            if (!/^(?:begründung|sachverhalt|erläuterung)\b/i.test(line)) {
              forderungspunkte[forderungspunkte.length - 1] += ' ' + line;
            } else {
              inDemands = false;
              reasoningAfterLines.push(line);
            }
          } else if (line.length > 3 && !/^(?:begründung|sachverhalt)\b/i.test(line)) {
            forderungspunkte.push(line);
          } else {
            inDemands = false;
            reasoningAfterLines.push(line);
          }
        } else {
          reasoningAfterLines.push(line);
        }
      }

      const afterDemandsText = reasoningAfterLines.join('\n\n').trim();
      const textParts = [leadInText, afterDemandsText].filter(Boolean);
      contentText = textParts.join('\n\n').trim();
    } else {
      contentText = bodyLines.join('\n\n').trim();
    }

    if (!contentText) contentText = strippedBlock;

    const finalIndex = counter++;
    const displayNum = fileMetaNum || finalIndex;
    const finalCleanTitle = /^antrag\s*\d+/i.test(cleanTitle)
      ? cleanTitle
      : `Antrag ${displayNum}: ${cleanTitle}`;

    hauptAntraege.push({
      index: displayNum,
      rawTitle: headerLine,
      cleanTitle: finalCleanTitle,
      author,
      lineOrParagraph,
      content: contentText,
      text: contentText,
      forderungspunkte,
    });
  }

  return { hauptAntraege, goExcluded };
}

export function createHauptantraegeFromParsed(
  hauptAntraege: ParsedHauptAntrag[],
  baseTimestamp: number = Date.now(),
): SipAntrag[] {
  return hauptAntraege.map((h, hIdx) => ({
    id: `antrag_${hIdx + 1}`,
    type: 'HAUPTANTRAG' as const,
    orderIndex: hIdx,
    title: h.cleanTitle,
    author: h.author || 'Schüler:innenparlament',
    rede: h.content,
    content: h.content,
    text: h.text || h.content,
    forderungspunkte: h.forderungspunkte || [],
    lineOrParagraph: h.lineOrParagraph || `Antrag ${hIdx + 1}`,
    targetMotionNumber: h.index || hIdx + 1,
    targetMotionTitle: h.cleanTitle,
    isPreFab: false,
    status: 'approved' as const,
    claimedBy: null,
    claimedAt: null,
    isActive: false,
    createdAt: new Date(baseTimestamp + hIdx * 1000).toISOString(),
  }));
}
