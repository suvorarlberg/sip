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
import { Modal, Button, Badge, GlassCard, Tabs } from '../../components/ui';
import { StrategyMatchingReviewTable } from './StrategyMatchingReviewTable';

interface MotionParserModalProps {
  onClose: () => void;
  onImport: (antraege: SipAntrag[], strategyNotes?: string) => void;
  initialDriveUrl?: string;
}

export const MotionParserModal: React.FC<MotionParserModalProps> = ({ onClose, onImport }) => {
  const [activeMode, setActiveMode] = useState<'local_files' | 'raw_text'>('local_files');
  const [antragsmappeFile, setAntragsmappeFile] = useState<File | null>(null);
  const [strategieFiles, setStrategieFiles] = useState<File[]>([]);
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
      title="Lokaler Antrags- & Strategie-Importer"
      subtitle="100% lokale Verarbeitung im Browser mit interaktiver Zuordnungs-Garantie"
      footer={
        activeMode === 'local_files' && hasAnalyzed ? (
          <div className="flex items-center justify-between w-full gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setHasAnalyzed(false);
                setImportProgress(null);
              }}
            >
              Zurück zur Dateiauswahl
            </Button>
            <div className="flex items-center gap-2.5">
              {unmatchedCount > 0 && (
                <span className="text-xs text-rose-400 font-medium hidden sm:inline">
                  Hinweis: {unmatchedCount} Einträge sind noch keinem Hauptantrag zugeordnet.
                </span>
              )}
              <Button
                variant="success"
                size="md"
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                onClick={handleConfirmImport}
              >
                Verknüpfung bestätigen & {hauptantraege.length + nebenantraege.length} Einträge importieren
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
                label: 'Lokaler Datei-Upload (PDF + DOCX)',
                icon: <FolderOpen className="w-4 h-4" />,
              },
              {
                id: 'raw_text',
                label: 'Freitext-Scanner',
                icon: <FileText className="w-4 h-4" />,
              },
            ]}
          />
          <Badge variant="emerald" dot>
            Offline-First • Kein Google-Drive-Proxy nötig
          </Badge>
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
              className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all ${
                isDragging
                  ? 'border-accent-400 bg-accent-500/10'
                  : 'border-graphite-800 bg-graphite-950/60 hover:border-graphite-700'
              }`}
            >
              <div className="w-14 h-14 rounded-2xl bg-accent-500/15 border border-accent-500/30 flex items-center justify-center mx-auto mb-3 text-accent-400">
                <Upload className="w-7 h-7" />
              </div>
              <h4 className="text-base font-bold text-white mb-1">
                Antragsmappe (PDF) & Strategie-Dateien (DOCX) hier hineinziehen
              </h4>
              <p className="text-xs text-graphite-400 max-w-lg mx-auto mb-5">
                Du kannst die PDF-Antragsmappe und alle Strategie-Word-Dateien gleichzeitig auswählen
                oder als kompletten Ordner hochladen.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-600 hover:bg-accent-500 text-on-accent text-xs sm:text-sm font-semibold cursor-pointer shadow-md transition-all">
                  <Upload className="w-4 h-4" />
                  <span>Dateien auswählen (PDF / DOCX)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.docx,.doc,.txt,.md"
                    className="hidden"
                    onChange={(e) => e.target.files && handleFilesAdded(e.target.files)}
                  />
                </label>

                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-graphite-800 hover:bg-graphite-700 text-graphite-200 border border-graphite-700 text-xs sm:text-sm font-semibold cursor-pointer transition-all">
                  <FolderOpen className="w-4 h-4 text-accent-400" />
                  <span>Ganzen SiP-Ordner wählen</span>
                  <input
                    type="file"
                    multiple
                    // @ts-expect-error webkitdirectory is standard
                    webkitdirectory="true"
                    className="hidden"
                    onChange={(e) => e.target.files && handleFilesAdded(e.target.files)}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <GlassCard padding="sm" glow={antragsmappeFile ? 'emerald' : 'none'}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-graphite-400">
                    1. Hauptanträge (PDF-Antragsmappe)
                  </span>
                  {antragsmappeFile ? (
                    <Badge variant="emerald">Bereit</Badge>
                  ) : (
                    <Badge variant="amber">Ausstehend</Badge>
                  )}
                </div>
                {antragsmappeFile ? (
                  <div className="flex items-center justify-between bg-graphite-950/70 border border-graphite-800 rounded-xl px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs font-medium text-white truncate">
                        {antragsmappeFile.name}
                      </span>
                    </div>
                    <button
                      onClick={() => setAntragsmappeFile(null)}
                      className="text-graphite-500 hover:text-rose-400 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-graphite-500 py-2">
                    Noch keine PDF-Antragsmappe ausgewählt.
                  </p>
                )}
              </GlassCard>

              <GlassCard padding="sm" glow={strategieFiles.length > 0 ? 'indigo' : 'none'}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-graphite-400">
                    2. Strategie-Dokumente ({strategieFiles.length} DOCX/TXT)
                  </span>
                  {strategieFiles.length > 0 && (
                    <button
                      onClick={() => setStrategieFiles([])}
                      className="text-[11px] text-rose-400 hover:underline cursor-pointer"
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
                        className="flex items-center justify-between bg-graphite-950/70 border border-graphite-800 rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate text-graphite-200">{file.name}</span>
                        <button
                          onClick={() =>
                            setStrategieFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-graphite-500 hover:text-rose-400 ml-2 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-graphite-500 py-2">
                    Noch keine Strategie-Dateien (.docx) ausgewählt.
                  </p>
                )}
              </GlassCard>
            </div>

            {importProgress && (
              <div className="bg-graphite-950 border border-graphite-800 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-accent-300 font-medium">{importProgress.statusText}</span>
                  <span className="text-white font-bold">{importProgress.percent}%</span>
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
                size="lg"
                isLoading={isProcessing}
                disabled={!antragsmappeFile && strategieFiles.length === 0}
                rightIcon={<ArrowRight className="w-4 h-4" />}
                onClick={handleRunLocalAnalysis}
              >
                Dokumente analysieren & Zuordnungs-Vorschau öffnen
              </Button>
            </div>
          </div>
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
              placeholder="Antragstext oder Strategie-Text hier einfügen..."
              className="w-full bg-graphite-950 border border-graphite-800 rounded-xl p-3.5 text-xs sm:text-sm text-white placeholder-graphite-500 focus:outline-none focus:border-accent-500"
            />
            <div className="flex justify-between items-center">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Sparkles className="w-4 h-4" />}
                onClick={handleScanRawText}
              >
                Text scannen
              </Button>
              {hasScanned && parsedItems.length > 0 && (
                <Button
                  variant="success"
                  size="sm"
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
