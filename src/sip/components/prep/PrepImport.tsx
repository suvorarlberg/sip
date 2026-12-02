import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Field';
import { showMessage } from '../../../components/ui/dialogs';
import { AutoImportProgress, executeAutoSiPImport } from '../../utils/sipAutoImporter';
import {
  countText,
  fromImportedAntraege,
  importPrepItems,
  PrepImportItem,
  prepErrorText,
} from '../../utils/prep';

interface PrepImportProps {
  hasItems: boolean;
  /** Beim Hinzufügen kommen die neuen Anträge hinter die bisherigen */
  nextOrderIndex: number;
  onBack: () => void;
  onDone: () => Promise<void>;
}

/**
 * Antragsmappe (PDF) und auf Wunsch die Strategie (Word) einlesen, wie beim Start einer Sitzung.
 * Die Dateien bleiben im Browser, gespeichert werden nur die erkannten Anträge.
 */
export const PrepImport: React.FC<PrepImportProps> = ({
  hasItems,
  nextOrderIndex,
  onBack,
  onDone,
}) => {
  const [mappe, setMappe] = useState<File | null>(null);
  const [strategie, setStrategie] = useState<File[]>([]);
  const [progress, setProgress] = useState<AutoImportProgress | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [result, setResult] = useState<PrepImportItem[] | null>(null);
  const [replace, setReplace] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const mappeRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    folderRef.current?.setAttribute('webkitdirectory', '');
    folderRef.current?.setAttribute('directory', '');
  }, []);

  function pickStrategie(list: FileList | null) {
    const files = Array.from(list ?? []).filter((f) => {
      const n = f.name.toLowerCase();
      return (
        (n.endsWith('.docx') || n.endsWith('.doc')) &&
        !f.name.startsWith('~$') &&
        !f.name.startsWith('.')
      );
    });
    if (list && list.length && !files.length) showMessage('Dort sind keine Word-Dateien.', 'no');
    setStrategie(files);
    setResult(null);
  }

  async function read() {
    if (!mappe) return;
    setIsReading(true);
    setResult(null);
    try {
      const res = await executeAutoSiPImport({
        antragsmappeFile: mappe,
        files: strategie,
        onProgress: setProgress,
      });
      const items = fromImportedAntraege(res.antraege);
      if (!items.some((i) => i.kind === 'HAUPTANTRAG')) {
        showMessage(
          'In der Datei wurden keine Anträge gefunden. Ist es die Antragsmappe als PDF?',
          'no',
        );
        return;
      }
      setResult(items);
    } catch (err) {
      console.error('Import für die Vorbereitung fehlgeschlagen:', err);
      showMessage('Die Dateien konnten nicht eingelesen werden.', 'no');
    } finally {
      setIsReading(false);
      setProgress(null);
    }
  }

  async function save() {
    if (!result) return;
    setIsSaving(true);
    try {
      const add = hasItems && !replace;
      const items = add
        ? result.map((i) => ({ ...i, orderIndex: i.orderIndex + nextOrderIndex }))
        : result;
      const count = await importPrepItems(items, hasItems && replace);
      showMessage(`${count} Einträge übernommen.`, 'ok');
      await onDone();
    } catch (err) {
      showMessage(`Nicht übernommen: ${prepErrorText(err)}`, 'no');
    } finally {
      setIsSaving(false);
    }
  }

  const mains = result?.filter((i) => i.kind === 'HAUPTANTRAG') ?? [];
  const subsFor = (key?: string) => result?.filter((i) => i.parentKey === key).length ?? 0;
  const subTotal = (result?.length ?? 0) - mains.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="quiet" onClick={onBack}>
          ← Alle Anträge
        </Button>
        <span className="text-[15px] text-muted">Antragsmappe importieren</span>
      </div>

      <div className="grid gap-3 @2xl:grid-cols-2">
        <div className="flex flex-col items-start gap-2 rounded-lg border-2 border-dashed border-line p-4">
          <p className="font-semibold">Antragsmappe (PDF)</p>
          <p className="text-[15px] text-muted wrap-anywhere">
            {mappe ? `Ausgewählt: ${mappe.name}` : 'Die ganze Mappe, wie sie verschickt wird.'}
          </p>
          <input
            ref={mappeRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              setMappe(e.target.files?.[0] ?? null);
              setResult(null);
              e.target.value = '';
            }}
          />
          <Button onClick={() => mappeRef.current?.click()}>
            {mappe ? 'Andere Datei wählen' : 'PDF wählen'}
          </Button>
        </div>
        <div className="flex flex-col items-start gap-2 rounded-lg border-2 border-dashed border-line p-4">
          <p className="font-semibold">Strategie (Word, freiwillig)</p>
          <p className="text-[15px] text-muted">
            {strategie.length
              ? `Ausgewählt: ${strategie.length} Word-Dateien`
              : 'Daraus werden die Nebenanträge und Wortmeldungen übernommen.'}
          </p>
          <input
            ref={folderRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              pickStrategie(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={filesRef}
            type="file"
            multiple
            accept=".docx,.doc"
            className="hidden"
            onChange={(e) => {
              pickStrategie(e.target.files);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => folderRef.current?.click()}>Ordner wählen</Button>
            <Button onClick={() => filesRef.current?.click()}>Dateien wählen</Button>
            {strategie.length > 0 && (
              <Button variant="quiet" onClick={() => setStrategie([])}>
                Entfernen
              </Button>
            )}
          </div>
        </div>
      </div>

      <Notice>
        Erkannt wird das Format der Antragsmappe: Überschrift, Antragsteller:in, Antragstext und
        „Daher fordert das Vorarlberger Schüler:innenparlament:“ mit den Forderungspunkten. Die
        Dateien bleiben auf diesem Gerät.
      </Notice>

      <div>
        <Button
          variant={result ? 'secondary' : 'primary'}
          disabled={!mappe}
          isLoading={isReading}
          onClick={() => void read()}
        >
          Einlesen und prüfen
        </Button>
      </div>

      {isReading && progress && (
        <div role="status" className="flex flex-col gap-2">
          <p className="wrap-anywhere">{progress.statusText}</p>
          <progress
            value={progress.percent}
            max={100}
            aria-label="Fortschritt"
            className="w-full"
          />
        </div>
      )}

      {result && (
        <section className="flex flex-col gap-3">
          <h3 className="text-[17px] font-semibold">{countText(mains.length, subTotal)} erkannt</h3>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[560px] border-collapse text-left text-[15px]">
              <thead>
                <tr className="border-b border-line bg-panel">
                  <th className="p-3 font-semibold">Nr.</th>
                  <th className="p-3 font-semibold">Überschrift</th>
                  <th className="p-3 font-semibold">Antragsteller:in</th>
                  <th className="p-3 font-semibold">Forderungen</th>
                  <th className="p-3 font-semibold">Vorbereitet</th>
                </tr>
              </thead>
              <tbody>
                {mains.map((m, i) => (
                  <tr key={m.key} className="border-b border-line last:border-b-0 align-top">
                    <td className="p-3 tabular-nums">{i + 1}</td>
                    <td className="p-3 wrap-anywhere">{m.title}</td>
                    <td className={`p-3 wrap-anywhere ${m.author ? '' : 'text-no'}`}>
                      {m.author || 'fehlt'}
                    </td>
                    <td
                      className={`p-3 tabular-nums ${m.forderungspunkte.length ? '' : 'text-no'}`}
                    >
                      {m.forderungspunkte.length || 'keine'}
                    </td>
                    <td className="p-3 tabular-nums">{subsFor(m.key)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[15px] text-muted">
            Fehlendes kannst du danach im jeweiligen Antrag mit „Bearbeiten“ ergänzen.
          </p>
          {hasItems && (
            <fieldset className="flex flex-col gap-2 rounded-lg border border-line p-3">
              <legend className="px-1 text-[15px] text-muted">
                Es ist schon etwas vorbereitet
              </legend>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="prep-replace"
                  className="h-5 w-5"
                  checked={replace}
                  onChange={() => setReplace(true)}
                />
                Alles Bisherige ersetzen
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="prep-replace"
                  className="h-5 w-5"
                  checked={!replace}
                  onChange={() => setReplace(false)}
                />
                Dazu hinzufügen
              </label>
            </fieldset>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" isLoading={isSaving} onClick={() => void save()}>
              {mains.length} Anträge übernehmen
            </Button>
            <Button variant="quiet" onClick={onBack} disabled={isSaving}>
              Abbrechen
            </Button>
          </div>
        </section>
      )}
    </div>
  );
};
