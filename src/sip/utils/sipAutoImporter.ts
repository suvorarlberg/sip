import { SipAntrag } from '../types';
import { extractTextFromPdfArrayBuffer } from './pdfHelper';
import { extractTextFromDocxArrayBuffer } from './docxHelper';
import { matchSubMotionToHauptantrag } from './importers/titleMatcher';
import {
  parseAntragsmappeText,
  createHauptantraegeFromParsed,
} from './importers/pdfAntragsmappeParser';
import {
  parseStrategieSubMotions,
  createNebenantraegeFromExtracted,
} from './importers/docxStrategieParser';

export * from './importers/titleMatcher';
export * from './importers/pdfAntragsmappeParser';
export * from './importers/docxStrategieParser';

export interface AutoImportResult {
  success: boolean;
  message: string;
  antraege: SipAntrag[];
  hauptantraege: SipAntrag[];
  nebenantraege: SipAntrag[];
  strategyNotes: string;
  goFile?: {
    name: string;
    id: string;
    downloadUrl: string;
    mimeType?: string;
  } | null;
  localGoFile?: File | null;
  summary: {
    hauptAntraegeCount: number;
    subAntraegeCount: number;
    matchedSectionsCount: number;
    strategyFilesCount: number;
    goExcluded: boolean;
  };
}

export function mergeHauptAndNebenantraege(
  hauptantraegeInput: SipAntrag[],
  nebenantraegeInput: SipAntrag[],
  baseTimestamp: number = Date.now(),
): {
  finalMotions: SipAntrag[];
  hauptantraege: SipAntrag[];
  nebenantraege: SipAntrag[];
  matchedSectionsCount: number;
} {
  const hauptantraege = hauptantraegeInput.map((h, hIdx) => ({
    ...h,
    id: h.id || `antrag_${hIdx + 1}`,
    type: 'HAUPTANTRAG' as const,
    orderIndex: h.orderIndex ?? hIdx,
    text: h.text || h.content,
    content: h.content || h.text || '',
    isPreFab: false,
  }));

  const subCounterPerParent: Record<string, number> = {};
  let matchedCount = 0;

  const nebenantraege = nebenantraegeInput.map((sub, idx) => {
    const { parent, confidence } = matchSubMotionToHauptantrag(sub, hauptantraege);
    if (parent) {
      matchedCount++;
    }

    const parentId = parent?.id;
    const parentOrderIndex = parent?.orderIndex ?? 9999;
    const parentKey = parentId || 'global';
    const subIdx = (subCounterPerParent[parentKey] || 0) + 1;
    subCounterPerParent[parentKey] = subIdx;

    const fullText = sub.text || sub.content || '';
    return {
      ...sub,
      id: parentId ? `${parentId}_sub_${subIdx}` : sub.id || `antrag_sub_${idx + 1}`,
      parentAntragId: parentId,
      orderIndex: parentId
        ? parentOrderIndex + subIdx / 1000
        : (sub.orderIndex ?? 9999 + idx / 1000),
      content: fullText,
      text: fullText,
      lineOrParagraph: sub.lineOrParagraph || parent?.lineOrParagraph,
      matchConfidence: confidence,
      isPreFab: false,
      createdAt:
        sub.createdAt ||
        new Date(baseTimestamp + parentOrderIndex * 1000 + subIdx * 100).toISOString(),
    };
  });

  const finalMotions = [...hauptantraege, ...nebenantraege];

  return {
    finalMotions,
    hauptantraege,
    nebenantraege,
    matchedSectionsCount: matchedCount,
  };
}

export function combineAntragsmappeAndStrategie(
  antragsmappeText: string,
  strategieText: string,
  baseTimestamp: number = Date.now(),
): {
  antraege: SipAntrag[];
  hauptantraege: SipAntrag[];
  nebenantraege: SipAntrag[];
  strategyNotes: string;
  summary: {
    hauptAntraegeCount: number;
    subAntraegeCount: number;
    matchedSectionsCount: number;
    goExcluded: boolean;
  };
} {
  const { hauptAntraege, goExcluded } = parseAntragsmappeText(antragsmappeText);
  const hauptantraege = createHauptantraegeFromParsed(hauptAntraege, baseTimestamp);

  const { subMotions, generalStrategyNotes } = parseStrategieSubMotions(strategieText);
  const { nebenantraege: rawNebenantraege } = createNebenantraegeFromExtracted(
    subMotions,
    hauptantraege,
    baseTimestamp,
  );

  const { finalMotions, nebenantraege, matchedSectionsCount } = mergeHauptAndNebenantraege(
    hauptantraege,
    rawNebenantraege,
    baseTimestamp,
  );

  return {
    antraege: finalMotions,
    hauptantraege,
    nebenantraege,
    strategyNotes: generalStrategyNotes,
    summary: {
      hauptAntraegeCount: hauptantraege.length,
      subAntraegeCount: nebenantraege.length,
      matchedSectionsCount,
      goExcluded,
    },
  };
}

/** „GO 2026.pdf“ oder „Geschäftsordnung.pdf“, aber nicht „Logo.pdf“ oder eine Antragsmappe */
export function isGoFileName(fileName: string): boolean {
  const name = fileName.normalize('NFC').toLowerCase();
  if (!name.endsWith('.pdf') || name.includes('antragsmappe')) return false;
  return /gesch(?:ä|ae)ftsordnung/.test(name) || /(?:^|[^a-zäöüß])go(?:[^a-zäöüß]|$)/.test(name);
}

export function classifySiPFolderFiles(files: File[] | FileList): {
  antragsmappeFile?: File;
  strategieFiles: File[];
  unrecognizedFiles: File[];
  goFileFile?: File;
} {
  const fileArray = Array.from(files);
  const goFileFile = fileArray.find((file) => isGoFileName(file.name));
  let antragsmappeFile: File | undefined;
  const strategieFiles: File[] = [];
  const unrecognizedFiles: File[] = [];

  antragsmappeFile = fileArray.find((f) => {
    const name = f.name.normalize('NFC').toLowerCase();
    return (
      f !== goFileFile &&
      name.includes('antragsmappe') &&
      name.endsWith('.pdf') &&
      !name.includes('kommentierung')
    );
  });

  if (!antragsmappeFile) {
    antragsmappeFile = fileArray.find((f) => {
      const name = f.name.normalize('NFC').toLowerCase();
      return f !== goFileFile && name.includes('antragsmappe') && name.endsWith('.pdf');
    });
  }

  if (!antragsmappeFile) {
    antragsmappeFile = fileArray.find((f) => {
      const relPath = (f.webkitRelativePath || f.name).normalize('NFC').toLowerCase();
      return (
        f !== goFileFile &&
        f.name.toLowerCase().endsWith('.pdf') &&
        !relPath.includes('/strategie/')
      );
    });
  }

  for (const f of fileArray) {
    if (f === antragsmappeFile || f === goFileFile) continue;
    const name = f.name.normalize('NFC').toLowerCase();
    const relPath = (f.webkitRelativePath || f.name).normalize('NFC').toLowerCase();

    if (f.name.startsWith('~$') || f.name.startsWith('.')) continue;

    const isInStrategieFolder =
      relPath.includes('/strategie/') || relPath.includes('\\strategie\\');
    const isDocxOrTxt =
      name.endsWith('.docx') ||
      name.endsWith('.doc') ||
      name.endsWith('.txt') ||
      name.endsWith('.md');
    const isStrategieName = name.includes('strategie');

    if (
      isInStrategieFolder ||
      (isDocxOrTxt && (isStrategieName || isInStrategieFolder || !antragsmappeFile))
    ) {
      strategieFiles.push(f);
    } else if (isDocxOrTxt) {
      strategieFiles.push(f);
    } else {
      unrecognizedFiles.push(f);
    }
  }

  return { antragsmappeFile, strategieFiles, unrecognizedFiles, goFileFile };
}

async function extractTextFromSingleStrategieFile(
  file: File | ArrayBuffer,
  fileName: string = '',
): Promise<string> {
  let text = '';
  const lowerName = fileName.toLowerCase();
  const isDocx = lowerName.endsWith('.docx') || lowerName.endsWith('.doc');

  if (file instanceof ArrayBuffer) {
    if (isDocx) {
      text = await extractTextFromDocxArrayBuffer(file);
    } else {
      text = new TextDecoder('utf-8').decode(file);
    }
  } else {
    if (isDocx) {
      const buffer = await file.arrayBuffer();
      text = await extractTextFromDocxArrayBuffer(buffer);
    } else {
      text = await file.text();
    }
  }

  const cleanName = fileName.normalize('NFC').trim();
  if (cleanName) {
    return `--- Strategie: ${cleanName} ---\n${text}`;
  }
  return text;
}

export interface AutoImportProgress {
  percent: number;
  currentMotionNumber?: number;
  totalMotions?: number;
  motionTitle?: string;
  statusText: string;
}

export type AutoImportProgressCallback = (progress: AutoImportProgress) => void;

export interface AutoImportOptions {
  files?: File[] | FileList;
  antragsmappeFile?: File | ArrayBuffer;
  antragsmappeText?: string;
  strategieFile?: File | ArrayBuffer;
  strategieFiles?: (File | ArrayBuffer)[];
  strategieText?: string;
  goFile?: File;
  onProgress?: AutoImportProgressCallback;
}

export async function executeAutoSiPImport(options: AutoImportOptions): Promise<AutoImportResult> {
  let finalAntragsmappeText = options.antragsmappeText || '';
  let finalStrategieText = options.strategieText || '';

  let targetAntragsmappe = options.antragsmappeFile;
  let targetGoFile = options.goFile;
  const targetStrategieFiles: (File | ArrayBuffer)[] = [];

  options.onProgress?.({
    percent: 5,
    statusText: 'Dateien werden identifiziert und vorbereitet...',
  });

  if (options.files && options.files.length > 0) {
    const classified = classifySiPFolderFiles(options.files);
    if (!targetAntragsmappe && classified.antragsmappeFile) {
      targetAntragsmappe = classified.antragsmappeFile;
    }
    if (classified.strategieFiles.length > 0) {
      targetStrategieFiles.push(...classified.strategieFiles);
    }
    if (!targetGoFile && classified.goFileFile) {
      targetGoFile = classified.goFileFile;
    }
  }

  if (options.strategieFile) {
    targetStrategieFiles.push(options.strategieFile);
  }
  if (options.strategieFiles && options.strategieFiles.length > 0) {
    targetStrategieFiles.push(...options.strategieFiles);
  }

  options.onProgress?.({
    percent: 15,
    statusText: 'Extrahiere Antragsmappe (PDF) und Strategiedateien...',
  });

  if (targetAntragsmappe) {
    try {
      const buffer =
        targetAntragsmappe instanceof ArrayBuffer
          ? targetAntragsmappe
          : await targetAntragsmappe.arrayBuffer();
      finalAntragsmappeText = await extractTextFromPdfArrayBuffer(buffer);
    } catch (err) {
      console.warn('Konnte Antragsmappen-PDF nicht extrahieren:', err);
    }
  }

  if (targetStrategieFiles.length > 0) {
    const extractedSections: string[] = [];
    for (let i = 0; i < targetStrategieFiles.length; i++) {
      const f = targetStrategieFiles[i];
      const name = f instanceof File ? f.name : `Strategie_${i + 1}.docx`;
      try {
        const text = await extractTextFromSingleStrategieFile(f, name);
        if (text && text.trim()) {
          extractedSections.push(text.trim());
        }
      } catch (err) {
        console.warn(`Konnte Strategiedatei "${name}" nicht extrahieren:`, err);
      }
    }
    if (extractedSections.length > 0) {
      finalStrategieText =
        (finalStrategieText ? `${finalStrategieText}\n\n` : '') + extractedSections.join('\n\n');
    }
  }

  options.onProgress?.({
    percent: 25,
    statusText: 'Hauptanträge und Strategien werden analysiert...',
  });

  const combined = combineAntragsmappeAndStrategie(finalAntragsmappeText, finalStrategieText);
  const hauptAntraege = combined.antraege.filter((a) => a.type === 'HAUPTANTRAG');
  const total = hauptAntraege.length;

  for (let hIdx = 0; hIdx < hauptAntraege.length; hIdx++) {
    const h = hauptAntraege[hIdx];
    const motionNum = hIdx + 1;
    const progressPercent = Math.min(95, Math.round(25 + ((hIdx + 1) / Math.max(1, total)) * 70));

    if (options.onProgress) {
      options.onProgress({
        percent: progressPercent,
        currentMotionNumber: motionNum,
        totalMotions: total,
        motionTitle: h.title,
        statusText: `Lade ${motionNum}. Antrag & ${motionNum}. Strategie: "${h.title}"...`,
      });
      await new Promise((r) => setTimeout(r, 40));
    }
  }

  if (options.onProgress) {
    options.onProgress({
      percent: 100,
      currentMotionNumber: total,
      totalMotions: total,
      statusText: 'Alle Anträge hochgeladen! Das SiP ist nun einsatzbereit!',
    });
  }

  const message =
    combined.antraege.length > 0
      ? 'Alle Anträge hochgeladen! Das SiP ist nun einsatzbereit!'
      : 'Es konnten keine Anträge aus den bereitgestellten Dateien oder Texten extrahiert werden. Bitte prüfe, ob die PDF-Antragsmappe ausgewählt wurde.';

  return {
    success: combined.antraege.length > 0,
    message,
    antraege: combined.antraege,
    hauptantraege: combined.hauptantraege,
    nebenantraege: combined.nebenantraege,
    strategyNotes: combined.strategyNotes,
    localGoFile: targetGoFile ?? null,
    summary: {
      ...combined.summary,
      strategyFilesCount: targetStrategieFiles.length,
    },
  };
}
