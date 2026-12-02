import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, FileUp, PenLine, Send, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Field';
import { askConfirm, showMessage } from '../../../components/ui/dialogs';
import type { MemberAccount } from '../../../types';
import { loadPeople } from '../../../utils/chats';
import type { SipAntrag } from '../../types';
import {
  clearPrep,
  countText,
  deletePrepItem,
  kindLabel,
  loadPrep,
  PrepDraft,
  PrepItem,
  prepErrorText,
  savePrepItem,
  sortedMains,
  subsOf,
  toSessionAntraege,
} from '../../utils/prep';
import { PrepImport } from './PrepImport';
import { PrepMotionForm } from './PrepMotionForm';
import { PrepMotionView } from './PrepMotionView';

type View =
  | { name: 'list' }
  | { name: 'motion'; id: string }
  | { name: 'form'; id?: string }
  | { name: 'import' };

interface PrepTabProps {
  people: MemberAccount[];
  /** Nur die Leitung kann die laufende Sitzung ändern */
  onTransfer?: (antraege: SipAntrag[]) => void;
  sessionTitle: string;
}

/** Reiter „Anträge vorbereiten“: Anträge für die nächste Sitzung sammeln und vorbereiten */
export const PrepTab: React.FC<PrepTabProps> = ({ people, onTransfer, sessionTitle }) => {
  const [items, setItems] = useState<PrepItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ name: 'list' });
  // Mitglieder bekommen die Kontenliste nicht: dann die Namen wie bei den Chats
  const [chatPeople, setChatPeople] = useState<MemberAccount[]>([]);
  useEffect(() => {
    if (people.length) return;
    loadPeople()
      .then((res) =>
        setChatPeople(
          res.people.map((p) => ({
            id: p.id,
            name: p.name,
            username: '',
            role: p.role as MemberAccount['role'],
          })),
        ),
      )
      .catch(() => setChatPeople([]));
  }, [people.length]);
  const assignable = people.length ? people : chatPeople;

  const reload = useCallback(async () => {
    try {
      setItems(await loadPrep());
      setLoadError(null);
    } catch (err) {
      console.warn('Vorbereitung konnte nicht geladen werden:', err);
      setLoadError(prepErrorText(err));
    }
  }, []);

  // Andere können gleichzeitig vorbereiten: regelmäßig und beim Zurückkommen neu laden
  useEffect(() => {
    void reload();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, 20_000);
    window.addEventListener('focus', reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);

  async function save(draft: PrepDraft): Promise<PrepItem | null> {
    try {
      const saved = await savePrepItem(draft);
      setItems((prev) => {
        const list = prev ?? [];
        return list.some((i) => i.id === saved.id)
          ? list.map((i) => (i.id === saved.id ? saved : i))
          : [...list, saved];
      });
      return saved;
    } catch (err) {
      showMessage(`Nicht gespeichert: ${prepErrorText(err)}`, 'no');
      return null;
    }
  }

  async function remove(item: PrepItem): Promise<boolean> {
    const isMain = item.kind === 'HAUPTANTRAG';
    const subCount = isMain ? subsOf(items ?? [], item.id).length : 0;
    const ok = await askConfirm({
      title: isMain ? 'Hauptantrag löschen?' : 'Eintrag löschen?',
      message: isMain
        ? `„${item.title}“${subCount ? ` und ${subCount} vorbereitete ${subCount === 1 ? 'Eintrag' : 'Einträge'}` : ''} werden gelöscht.`
        : `„${item.title || kindLabel(item.kind)}“ wird gelöscht.`,
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return false;
    try {
      await deletePrepItem(item.id);
      setItems((prev) => (prev ?? []).filter((i) => i.id !== item.id && i.parent !== item.id));
      return true;
    } catch (err) {
      showMessage(`Nicht gelöscht: ${prepErrorText(err)}`, 'no');
      return false;
    }
  }

  async function transfer() {
    if (!items || !onTransfer) return;
    const antraege = toSessionAntraege(items);
    const mains = antraege.filter((a) => a.type === 'HAUPTANTRAG').length;
    const ok = await askConfirm({
      title: 'In die Sitzung übernehmen?',
      message: `${countText(mains, antraege.length - mains)} ersetzen alle Anträge in „${sessionTitle}“. Claims und Ergebnisse dort gehen verloren. Die Vorbereitung bleibt erhalten.`,
      confirmLabel: 'Übernehmen',
      danger: true,
    });
    if (!ok) return;
    onTransfer(antraege);
    showMessage('Die vorbereiteten Anträge sind jetzt in der Sitzung.', 'ok');
  }

  async function clearAll() {
    const ok = await askConfirm({
      title: 'Ganze Vorbereitung löschen?',
      message:
        'Alle vorbereiteten Hauptanträge, Nebenanträge und Wortmeldungen werden gelöscht. Was schon in einer Sitzung ist, bleibt dort.',
      confirmLabel: 'Alles löschen',
      danger: true,
    });
    if (!ok) return;
    try {
      await clearPrep();
      setItems([]);
      showMessage('Die Vorbereitung ist leer.', 'ok');
    } catch (err) {
      showMessage(`Nicht gelöscht: ${prepErrorText(err)}`, 'no');
    }
  }

  const mains = useMemo(() => sortedMains(items ?? []), [items]);

  if (loadError && !items) {
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="no">{loadError}</Notice>
        <div>
          <Button onClick={() => void reload()}>Noch einmal versuchen</Button>
        </div>
      </div>
    );
  }
  if (!items) return <p className="text-muted">Die Vorbereitung wird geladen …</p>;

  if (view.name === 'import') {
    return (
      <PrepImport
        hasItems={items.length > 0}
        nextOrderIndex={mains.length ? mains[mains.length - 1].orderIndex + 1 : 0}
        onBack={() => setView({ name: 'list' })}
        onDone={async () => {
          await reload();
          setView({ name: 'list' });
        }}
      />
    );
  }

  if (view.name === 'form') {
    const existing = view.id ? items.find((i) => i.id === view.id) : undefined;
    return (
      <PrepMotionForm
        existing={existing}
        nextOrderIndex={mains.length ? mains[mains.length - 1].orderIndex + 1 : 0}
        onCancel={() => setView(existing ? { name: 'motion', id: existing.id } : { name: 'list' })}
        onSave={async (draft) => {
          const saved = await save(draft);
          if (saved) {
            showMessage(existing ? 'Gespeichert.' : 'Der Antrag ist angelegt.', 'ok');
            setView({ name: 'motion', id: saved.id });
          }
        }}
      />
    );
  }

  if (view.name === 'motion') {
    const motion = items.find((i) => i.id === view.id);
    if (motion) {
      return (
        <PrepMotionView
          motion={motion}
          number={mains.indexOf(motion) + 1}
          subs={subsOf(items, motion.id)}
          people={assignable}
          onBack={() => setView({ name: 'list' })}
          onEdit={() => setView({ name: 'form', id: motion.id })}
          onSave={save}
          onDelete={async (item) => {
            const deleted = await remove(item);
            if (deleted && item.id === motion.id) setView({ name: 'list' });
          }}
        />
      );
    }
  }

  const subCount = items.length - mains.length;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[21px] font-bold">Anträge vorbereiten</h2>
          <p className="text-[15px] text-muted">{countText(mains.length, subCount, ' · ')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            leftIcon={<FileUp className="h-4 w-4" />}
            onClick={() => setView({ name: 'import' })}
          >
            Antragsmappe importieren
          </Button>
          <Button
            variant="primary"
            leftIcon={<PenLine className="h-4 w-4" />}
            onClick={() => setView({ name: 'form' })}
          >
            Manuell einpflegen
          </Button>
        </div>
      </div>

      {loadError && <Notice tone="no">{loadError}</Notice>}

      {mains.length === 0 ? (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed border-line p-5 text-muted">
          <p className="font-semibold text-fg">Noch keine Anträge vorbereitet</p>
          <p className="max-w-[65ch]">
            Importiere die Antragsmappe (und auf Wunsch die Strategie-Dateien) oder pflege einen
            Antrag mit „Manuell einpflegen“ ein. Danach kannst du jeden Antrag öffnen, Abschnitte
            markieren und Nebenanträge oder Wortmeldungen dazu schreiben.
          </p>
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {mains.map((motion, index) => {
            const subs = subsOf(items, motion.id);
            return (
              <li key={motion.id}>
                <button
                  type="button"
                  onClick={() => setView({ name: 'motion', id: motion.id })}
                  className="grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-line bg-panel p-3.5 text-left transition-colors hover:bg-raised"
                >
                  <span className="min-w-8 font-bold text-muted tabular-nums">{index + 1}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold wrap-anywhere">{motion.title}</span>
                    <span className="block text-[15px] text-muted wrap-anywhere">
                      {motion.author || 'Antragsteller:in fehlt'}
                      {subs.length > 0 &&
                        ` · ${subs.length} ${subs.length === 1 ? 'Eintrag' : 'Einträge'} vorbereitet`}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-muted" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
        <h3 className="text-[17px] font-semibold">Ab in die Sitzung</h3>
        <p className="max-w-[70ch] text-[15px] text-muted">
          Beim Start einer neuen Sitzung kannst du „Vorbereitete Anträge übernehmen“ wählen.
          Mitglieder sehen die Anträge erst ab dann. Vorbereitete Nebenanträge und Wortmeldungen
          stehen dort zum Claimen bereit, oder schon bei der Person, die du eingetragen hast.
        </p>
        <div className="flex flex-wrap gap-2">
          {onTransfer && (
            <Button
              leftIcon={<Send className="h-4 w-4" />}
              disabled={mains.length === 0}
              onClick={() => void transfer()}
            >
              In laufende Sitzung übernehmen
            </Button>
          )}
          <Button
            variant="quiet"
            leftIcon={<Trash2 className="h-4 w-4" />}
            disabled={items.length === 0}
            onClick={() => void clearAll()}
          >
            Ganze Vorbereitung löschen
          </Button>
        </div>
      </div>
    </div>
  );
};
