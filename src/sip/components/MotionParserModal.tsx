import React, { useState } from 'react';
import {
  Sparkles,
  FileText,
  Check,
  CheckCircle2,
  FolderOpen,
  Upload,
  Trash2,
  ArrowRight,
} from 'lucide-react';
import { SipAntrag } from '../types';
import { convertParsedToSipAntraege, parseAntraegeFromText, ParsedRawAntrag } from '../sipParser';
import {
  AutoImportProgress,
  classifySiPFolderFiles,
  executeAutoSiPImport,
  mergeHauptAndNebenantraege,
} from '../utils/sipAutoImporter';
import { Modal, Button, Badge, GlassCard, Notice, Tabs } from '../../components/ui';
import { GoUpload } from './GoUpload';
import { StrategyMatchingReviewTable } from './StrategyMatchingReviewTable';

interface MotionParserModalProps {
  onClose: () => void;
  onImport: (antraege: SipAntrag[], strategyNotes?: string) => void;
  initialDriveUrl?: string;
  hasGo: boolean;
  onUploadGo?: (file: File) => Promise<void>;
}

export const MotionParserModal: React.FC<MotionParserModalProps> = ({
  onClose,
  onImport,
  hasGo,
  onUploadGo,
}) => {
  const [activeMode, setActiveMode] = useState<'local_files' | 'raw_text'>('local_files');
  const [antragsmappeFile, setAntragsmappeFile] = useState<File | null>(null);
  const [strategieFiles, setStrategieFiles] = useState<File[]>([]);
  const [goFile, setGoFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [importProgress, setImportProgress] = useState<AutoImportProgress | null>(null);
  const [hauptantraege, setHauptantraege] = useState<SipAntrag[]>([]);
  const [nebenantraege, setNebenantraege] = useState<SipAntrag[]>([]);
  const [strategyNotes, setStrategyNotes] = useState<string>('');
  const [hasAnalyzed, setHasAnalyzed] = useState(false);

  const [inputText, setInputText] = useState('');
  const [parsedItems, setParsedItems] = useState<ParsedRawAntrag[]>([]);
  const [hasScanned, setHasScanned] = useState(false);

  function handleFilesAdded(files: FileList | File[]) {
    const classified = classifySiPFolderFiles(files);
    if (classified.antragsmappeFile) {
      setAntragsmappeFile(classified.antragsmappeFile);
    }
    if (classified.goFileFile) {
      setGoFile(classified.goFileFile);
    }
    if (classified.strategieFiles.length > 0) {
      setStrategieFiles((prev) => {
        const existingNames = new Set(prev.map((f) => f.name));
        const added = classified.strategieFiles.filter((f) => !existingNames.has(f.name));
        return [...prev, ...added];
      });
    }
  }

  async function handleRunLocalAnalysis() {
    if (!antragsmappeFile && strategieFiles.length === 0) {
      alert('Bitte wähle zuerst die Antragsmappe (PDF) und/oder Strategie-Dateien (DOCX) aus.');
      return;
    }

    setIsProcessing(true);
    setImportProgress({ percent: 5, statusText: 'Lokale Dateien werden eingelesen...' });

    try {
      const res = await executeAutoSiPImport({
        antragsmappeFile: antragsmappeFile || undefined,
        strategieFiles,
        onProgress: (p) => setImportProgress(p),
      });

      setHauptantraege(res.hauptantraege);
      setNebenantraege(res.nebenantraege);
      setStrategyNotes(res.strategyNotes || '');
      setHasAnalyzed(true);
    } catch (err: any) {
      alert(`Fehler bei der lokalen Dokumentenanalyse: ${err?.message || 'Unbekannter Fehler'}`);
    } finally {
      setIsProcessing(false);
    }
  }

  function handleConfirmImport() {
    const merged = mergeHauptAndNebenantraege(hauptantraege, nebenantraege);
    onImport(merged.finalMotions, strategyNotes);
    onClose();
  }

  function handleScanRawText() {
    if (!inputText.trim()) return;
    setParsedItems(parseAntraegeFromText(inputText));
    setHasScanned(true);
  }

  function handleImportRawText() {
    const selected = parsedItems.filter((item) => item.selected);
    if (selected.length === 0) return;
    onImport(convertParsedToSipAntraege(selected));
    onClose();
  }

  const unmatchedCount = nebenantraege.filter(
    (n) => !n.parentAntragId || n.matchConfidence === 'UNMATCHED',
  ).length;

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      maxWidth="6xl"
      icon={<Upload className="w-5 h-5" />}
      title="Unterlagen importieren"
      subtitle="Die Dateien werden in deinem Browser eingelesen. Du prüfst die Zuordnung vor dem Import."
      footer={
        activeMode === 'local_files' && hasAnalyzed ? (
          <div className="flex items-center justify-between w-full gap-3">
            <Button
              variant="quiet"
              onClick={() => {
                setHasAnalyzed(false);
                setImportProgress(null);
              }}
            >
              Zurück zur Dateiauswahl
            </Button>
            <div className="flex items-center gap-2.5">
              {unmatchedCount > 0 && (
                <span className="text-sm text-no font-medium hidden sm:inline">
                  Noch ohne Hauptantrag: {unmatchedCount}
                </span>
              )}
              <Button
                variant="primary"
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                onClick={handleConfirmImport}
              >
                {hauptantraege.length + nebenantraege.length} Einträge importieren
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <Tabs
            activeTab={activeMode}
            onChange={(t) => setActiveMode(t)}
            options={[
              {
                id: 'local_files',
                label: 'Dateien',
                icon: <FolderOpen className="w-4 h-4" />,
              },
              {
                id: 'raw_text',
                label: 'Text einfügen',
                icon: <FileText className="w-4 h-4" />,
              },
            ]}
          />
        </div>

        {activeMode === 'local_files' && !hasAnalyzed && (
          <div className="space-y-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) {
                  handleFilesAdded(e.dataTransfer.files);
                }
              }}
              className={`border-2 border-dashed rounded-lg p-8 text-center transition-all ${
                isDragging
                  ? 'border-accent-400 bg-raised'
                  : 'border-graphite-800 bg-graphite-950/60 hover:border-graphite-700'
              }`}
            >
              <div className="w-14 h-14 rounded-lg bg-raised border border-control flex items-center justify-center mx-auto mb-3 text-fg">
                <Upload className="w-7 h-7" />
              </div>
              <h4 className="text-base font-bold text-fg mb-1">
                Antragsmappe und Strategie-Dateien hier hineinziehen
              </h4>
              <p className="text-sm text-graphite-400 max-w-lg mx-auto mb-5">
                Die Antragsmappe ist ein PDF, die Strategie sind Word-Dateien. Du kannst alles
                zusammen oder einen ganzen Ordner auswählen.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <label className="inline-flex min-h-11 items-center gap-2 px-4 py-2 rounded-lg focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-fg border border-control text-fg hover:bg-raised text-sm font-semibold cursor-pointer transition-all">
                  <Upload className="w-4 h-4" />
                  <span>Dateien auswählen</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.docx,.doc,.txt,.md"
                    className="sr-only"
                    onChange={(e) => e.target.files && handleFilesAdded(e.target.files)}
                  />
                </label>

                <label className="inline-flex min-h-11 items-center gap-2 px-4 py-2 rounded-lg focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-fg bg-graphite-800 hover:bg-graphite-700 text-graphite-200 border border-graphite-700 text-sm font-semibold cursor-pointer transition-all">
                  <FolderOpen className="w-4 h-4 text-fg" />
                  <span>Ordner auswählen</span>
                  <input
                    type="file"
                    multiple
                    // @ts-expect-error webkitdirectory is standard
                    webkitdirectory="true"
                    className="sr-only"
                    onChange={(e) => e.target.files && handleFilesAdded(e.target.files)}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <GlassCard padding="sm" glow={antragsmappeFile ? 'emerald' : 'none'}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[17px] font-semibold text-fg">
                    Antragsmappe
                  </span>
                  {antragsmappeFile ? (
                    <Badge variant="emerald">Bereit</Badge>
                  ) : (
                    <Badge variant="amber">Ausstehend</Badge>
                  )}
                </div>
                {antragsmappeFile ? (
                  <div className="flex items-center justify-between bg-graphite-950/70 border border-graphite-800 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-ok shrink-0" />
                      <span className="text-sm font-medium text-fg truncate">
                        {antragsmappeFile.name}
                      </span>
                    </div>
                    <button
                      aria-label="Antragsmappe entfernen"
                      onClick={() => setAntragsmappeFile(null)}
                      className="text-graphite-500 hover:text-no p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-graphite-500 py-2">
                    Nichts ausgewählt.
                  </p>
                )}
              </GlassCard>

              <GlassCard padding="sm" glow={strategieFiles.length > 0 ? 'indigo' : 'none'}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[17px] font-semibold text-fg">
                    Strategie ({strategieFiles.length})
                  </span>
                  {strategieFiles.length > 0 && (
                    <button
                      onClick={() => setStrategieFiles([])}
                      className="text-sm text-no hover:underline cursor-pointer"
                    >
                      Alle entfernen
                    </button>
                  )}
                </div>
                {strategieFiles.length > 0 ? (
                  <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                    {strategieFiles.map((file, idx) => (
                      <div
                        key={`${file.name}_${idx}`}
                        className="flex items-center justify-between bg-graphite-950/70 border border-graphite-800 rounded-lg px-2.5 py-1.5 text-sm"
                      >
                        <span className="truncate text-graphite-200">{file.name}</span>
                        <button
                          aria-label={`${file.name} entfernen`}
                          onClick={() =>
                            setStrategieFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-graphite-500 hover:text-no ml-2 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-graphite-500 py-2">
                    Nichts ausgewählt.
                  </p>
                )}
              </GlassCard>
            </div>

            {onUploadGo && (
              <GlassCard padding="sm">
                <p className="text-[17px] font-semibold text-fg">Geschäftsordnung</p>
                <p className="mt-1 mb-3 text-[15px] text-muted">
                  Lade die GO mit dem Knopf hier hoch. Sie gehört nicht zum Import, die Anträge
                  ändern sich dadurch nicht.
                </p>
                <GoUpload
                  key={goFile?.name}
                  hasGo={hasGo}
                  onUpload={onUploadGo}
                  file={goFile}
                />
              </GlassCard>
            )}

            {importProgress && (
              <div className="bg-graphite-950 border border-graphite-800 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-fg font-medium">{importProgress.statusText}</span>
                  <span className="text-fg font-bold">{importProgress.percent}%</span>
                </div>
                <div className="w-full h-2 bg-graphite-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-accent-500 transition-all duration-200"
                    style={{ width: `${importProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                variant="primary"
                isLoading={isProcessing}
                disabled={!antragsmappeFile && strategieFiles.length === 0}
                rightIcon={<ArrowRight className="w-4 h-4" />}
                onClick={handleRunLocalAnalysis}
              >
                Einlesen und prüfen
              </Button>
            </div>
          </div>
        )}

        {activeMode === 'local_files' && hasAnalyzed && hauptantraege.length > 0 && (
          <Notice tone="no">
            Der Import ersetzt alle bisherigen Anträge dieser Sitzung. Auch ihre Claims und Ergebnisse
            werden gelöscht.
          </Notice>
        )}

        {activeMode === 'local_files' && hasAnalyzed && unmatchedCount > 0 && (
          <Notice tone="no">
            Noch ohne Hauptantrag: {unmatchedCount}. Ordne diese Einträge vor dem Import zu, sonst
            erscheinen sie nicht in der Sitzung.
          </Notice>
        )}

        {activeMode === 'local_files' && hasAnalyzed && (
          <StrategyMatchingReviewTable
            hauptantraege={hauptantraege}
            nebenantraege={nebenantraege}
            onChange={({ hauptantraege: nextH, nebenantraege: nextN }) => {
              setHauptantraege(nextH);
              setNebenantraege(nextN);
            }}
          />
        )}

        {activeMode === 'raw_text' && (
          <div className="space-y-4">
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              rows={8}
              aria-label="Text"
              placeholder="Antragstext oder Strategie-Text hier einfügen"
              className="w-full bg-graphite-950 border border-graphite-800 rounded-lg p-3.5 text-sm text-fg placeholder-graphite-500 focus:outline-none focus:border-accent-500"
            />
            <div className="flex justify-between items-center">
              <Button
                variant="secondary"
                leftIcon={<Sparkles className="w-4 h-4" />}
                onClick={handleScanRawText}
              >
                Text einlesen
              </Button>
              {hasScanned && parsedItems.length > 0 && (
                <Button
                  variant="primary"
                  leftIcon={<Check className="w-4 h-4" />}
                  onClick={handleImportRawText}
                >
                  {parsedItems.filter((i) => i.selected).length} erkannte Anträge importieren
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
