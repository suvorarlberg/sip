import React, { useState } from 'react';
import { X, Send, FilePlus, Info } from 'lucide-react';
import { ANTRAG_TYPE_CONFIG, AntragType, SipAntrag } from '../types';

interface NewAntragModalProps {
  currentUserName: string;
  isStrategieLeader: boolean;
  /** Gäste dürfen keine Hauptanträge einreichen */
  canSubmitMainMotion: boolean;
  parentAntrag?: SipAntrag | null;
  assigneeOptions: string[];
  defaultType?: AntragType;
  onClose: () => void;
  onSubmit: (antrag: Omit<SipAntrag, 'id' | 'isPreFab' | 'status' | 'createdAt'>) => Promise<void>;
}

export const NewAntragModal: React.FC<NewAntragModalProps> = ({
  currentUserName,
  isStrategieLeader,
  canSubmitMainMotion,
  parentAntrag,
  assigneeOptions,
  defaultType = 'AAA',
  onClose,
  onSubmit,
}) => {
  const [type, setType] = useState<AntragType>(defaultType);
  const [title, setTitle] = useState(
    parentAntrag
      ? `${defaultType === 'AAA' ? 'ÄA zu' : defaultType === 'EA' ? 'EA zu' : defaultType === 'SA' ? 'SA zu' : defaultType === 'WM' ? 'Wortmeldung zu' : defaultType === 'DIREKTE_FRAGE' ? 'Direkte Frage zu' : 'Antrag zu'} ${parentAntrag.title}`
      : '',
  );
  const [lineOrParagraph, setLineOrParagraph] = useState(parentAntrag?.lineOrParagraph || '');
  const [content, setContent] = useState('');
  const [claimedBy, setClaimedBy] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    if (!title.trim() || !content.trim()) {
      setErrorMsg('Bitte gib einen Titel und den genauen Antragstext ein.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSubmit({
        type,
        title: title.trim(),
        lineOrParagraph: lineOrParagraph.trim() || undefined,
        content: content.trim(),
        author: currentUserName,
        isActive: false,
        parentAntragId: parentAntrag?.id,
        ...(isStrategieLeader ? { claimedBy: claimedBy.trim() || null } : {}),
      });
    } catch (err: any) {
      // Fenster offen lassen, damit der Text nicht verloren geht
      setErrorMsg(err?.message || 'Der Antrag konnte nicht eingereicht werden.');
      setIsSaving(false);
      return;
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-graphite-950/80 backdrop-blur-md animate-in fade-in">
      <div className="relative w-full max-w-xl bg-graphite-900 border border-graphite-800 rounded-3xl p-6 sm:p-7 shadow-2xl text-white max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-graphite-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-accent-500/20 text-accent-400 border border-accent-500/30">
              <FilePlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold">Neuen Antrag einreichen</h2>
              <p className="text-xs text-graphite-400">Als {currentUserName} verfassen</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-graphite-400 hover:text-white hover:bg-graphite-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {parentAntrag && (
          <div className="mb-4 p-3 rounded-2xl bg-accent-500/10 border border-accent-500/30 flex items-center gap-2.5 text-xs text-accent-300">
            <Info className="w-4 h-4 shrink-0 text-accent-400" />
            <span>
              Bezieht sich auf aktuellen Antrag: <strong>{parentAntrag.title}</strong>
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Antragstyp Auswahl */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-graphite-300 mb-2">
              Antragstyp wählen
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(Object.keys(ANTRAG_TYPE_CONFIG) as AntragType[])
                .filter((t) => {
                  // GO-Anträge sind keine Nebenanträge und können nicht als Nebenantrag geschrieben werden
                  if (t === 'HAUPTANTRAG' && (parentAntrag || !canSubmitMainMotion)) {
                    return false;
                  }
                  return true;
                })
                .map((t) => {
                  const conf = ANTRAG_TYPE_CONFIG[t];
                  const isSelected = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`py-2 px-2.5 rounded-xl text-left border transition cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'bg-accent-500/20 border-accent-400 text-accent-200'
                          : 'bg-graphite-800/60 border-graphite-700 hover:border-graphite-600 text-graphite-300'
                      }`}
                    >
                      <span className="font-bold text-xs">{conf.shortLabel}</span>
                      <span className="text-[10px] text-graphite-400 line-clamp-1">{conf.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Zeile / Paragraf */}
          <div>
            <label className="block text-xs font-semibold text-graphite-300 mb-1">
              Bezug (Zeile, Absatz oder Paragraf)
            </label>
            <input
              type="text"
              value={lineOrParagraph}
              onChange={(e) => setLineOrParagraph(e.target.value)}
              placeholder="z.B. Zeile 45-48 oder § 4 Abs. 2 (optional)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-graphite-950 border border-graphite-800 text-white placeholder-graphite-500 text-sm focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
            />
          </div>

          {isStrategieLeader && (
            <div>
              <label className="block text-xs font-semibold text-graphite-300 mb-1">
                Optional zuweisen an
              </label>
              <select
                value={claimedBy}
                onChange={(e) => setClaimedBy(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-graphite-950 border border-graphite-800 text-white text-sm focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
              >
                <option value="">Ungeclaimt lassen</option>
                {assigneeOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Titel */}
          <div>
            <label className="block text-xs font-semibold text-graphite-300 mb-1">
              Antragstitel / Kurzbeschreibung *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="z.B. ÄA zu Antrag 3: Streichung der Pflichtklausel"
              className="w-full px-3.5 py-2.5 rounded-xl bg-graphite-950 border border-graphite-800 text-white placeholder-graphite-500 text-sm focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
            />
          </div>

          {/* Ausformulierung */}
          <div>
            <label className="block text-xs font-semibold text-graphite-300 mb-1">
              Genaue Formulierung / Text des Antrags *
            </label>
            <textarea
              required
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Formuliere hier den genauen Text, der geändert, ergänzt oder gestrichen werden soll, sowie die Begründung..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-graphite-950 border border-graphite-800 text-white placeholder-graphite-500 text-sm focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
            />
          </div>

          {/* Hinweis zur Freigabe */}
          <div className="p-3 rounded-2xl bg-graphite-800/80 border border-graphite-700/80 flex items-start gap-2.5 text-xs text-graphite-300">
            <Info className="w-4 h-4 text-accent-400 shrink-0 mt-0.5" />
            <span>
              {isStrategieLeader
                ? 'Du bist als Strategieführung eingeloggt: Der Antrag wird direkt freigegeben.'
                : 'Eingereichte Anträge werden zunächst der Strategieführung zur Prüfung & redaktionellen Bearbeitung vorgelegt, bevor sie im Plenum freigeschaltet werden.'}
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-graphite-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-graphite-400 hover:text-white hover:bg-graphite-800 transition"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-2 px-5 py-2.5 disabled:opacity-60 rounded-xl bg-accent-500 hover:bg-accent-400 text-on-accent font-bold text-sm transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{isSaving ? 'Wird eingereicht…' : 'Antrag einreichen'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
