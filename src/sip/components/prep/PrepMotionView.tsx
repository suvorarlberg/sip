import React, { useMemo, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Field, fieldClass } from '../../../components/ui/Field';
import type { MemberAccount } from '../../../types';
import { AssigneeOptions } from '../AssignPicker';
import {
  emptyDraft,
  excerptFor,
  kindLabel,
  motionBlocks,
  placeLabel,
  PREP_SUB_KINDS,
  PrepDraft,
  PrepItem,
  PrepKind,
  rangeLabel,
} from '../../utils/prep';

const FORDERT = 'Daher fordert das Vorarlberger Schüler:innenparlament:';
const WITH_REASON: PrepKind[] = ['AAA', 'EA', 'SA'];

interface PrepMotionViewProps {
  motion: PrepItem;
  number: number;
  subs: PrepItem[];
  people: MemberAccount[];
  onBack: () => void;
  onEdit: () => void;
  onSave: (draft: PrepDraft) => Promise<PrepItem | null>;
  onDelete: (item: PrepItem) => Promise<void>;
}

interface Range {
  from: number;
  to: number;
}

/** Ein Hauptantrag: Abschnitte markieren und Nebenanträge oder Wortmeldungen dazu vorbereiten */
export const PrepMotionView: React.FC<PrepMotionViewProps> = ({
  motion,
  number,
  subs,
  people,
  onBack,
  onEdit,
  onSave,
  onDelete,
}) => {
  const blocks = useMemo(() => motionBlocks(motion), [motion]);
  const [range, setRange] = useState<Range | null>(null);
  const anchor = useRef<number | null>(null);
  // Offenes Formular: neu (ohne id) oder ein vorhandener Eintrag
  const [draft, setDraft] = useState<PrepDraft | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  const linked = useMemo(() => {
    const map: Record<number, PrepItem[]> = {};
    subs.forEach((s) => {
      if (!s.lineFrom) return;
      for (let n = s.lineFrom; n <= (s.lineTo || s.lineFrom); n++) (map[n] ??= []).push(s);
    });
    return map;
  }, [subs]);

  function select(n: number, extend: boolean) {
    setRange((current) => {
      if (extend && anchor.current !== null) {
        return { from: Math.min(anchor.current, n), to: Math.max(anchor.current, n) };
      }
      // Ein zweiter Abschnitt erweitert eine einzelne Markierung zum Bereich
      if (current && current.from === current.to && current.from !== n && anchor.current !== null) {
        return { from: Math.min(current.from, n), to: Math.max(current.from, n) };
      }
      if (current && current.from === n && current.to === n) {
        anchor.current = null;
        return null;
      }
      anchor.current = n;
      return { from: n, to: n };
    });
  }

  function openNew(kind: PrepKind) {
    setDraft({ ...emptyDraft(kind, motion.id) });
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  }

  function openExisting(sub: PrepItem) {
    setDraft({ ...sub });
    setRange(sub.lineFrom ? { from: sub.lineFrom, to: sub.lineTo || sub.lineFrom } : null);
    anchor.current = sub.lineFrom || null;
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  }

  function closeForm() {
    setDraft(null);
    setRange(null);
    anchor.current = null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setIsSaving(true);
    const saved = await onSave({
      ...draft,
      parent: motion.id,
      lineFrom: range?.from ?? 0,
      lineTo: range?.to ?? 0,
      excerpt: range ? excerptFor(blocks, range.from, range.to) : '',
      title: draft.title.trim(),
      text: draft.text.trim(),
      begruendung: WITH_REASON.includes(draft.kind) ? draft.begruendung.trim() : '',
      claimedBy: draft.claimedBy.trim(),
    });
    setIsSaving(false);
    if (saved) closeForm();
  }

  const rangeText = range ? rangeLabel(blocks, range.from, range.to) : '';
  const textBlocks = blocks.filter((b) => b.section === 'text');
  const pointBlocks = blocks.filter((b) => b.section === 'forderung');

  const renderBlock = (b: (typeof blocks)[number]) => {
    const isSelected = !!range && b.n >= range.from && b.n <= range.to;
    const links = linked[b.n] ?? [];
    return (
      <div
        key={b.n}
        role="button"
        tabIndex={0}
        aria-pressed={isSelected}
        onClick={(e) => select(b.n, e.shiftKey)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            select(b.n, e.shiftKey);
          }
        }}
        className={`grid cursor-pointer grid-cols-[2.5rem_minmax(0,1fr)] gap-2 border-l-3 py-1.5 pr-3 transition-colors select-none ${
          isSelected
            ? 'border-accent-500 bg-accent-500/15'
            : links.length
              ? 'border-role-strategie-line hover:bg-raised'
              : 'border-transparent hover:bg-raised'
        }`}
      >
        <span className="pt-0.5 text-right text-sm text-muted tabular-nums">
          {b.section === 'forderung' ? `${b.local}.` : b.local}
        </span>
        <span className="min-w-0">
          <span className="whitespace-pre-wrap wrap-anywhere">{b.text}</span>
          {links.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {links.map((s) => (
                <span
                  key={s.id}
                  className="rounded-md border border-role-strategie-line px-1.5 text-sm font-semibold"
                >
                  {kindLabel(s.kind)}
                </span>
              ))}
            </span>
          )}
        </span>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="quiet" onClick={onBack}>
          ← Alle Anträge
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button leftIcon={<Pencil className="h-4 w-4" />} onClick={onEdit}>
            Bearbeiten
          </Button>
          <Button
            variant="quiet"
            leftIcon={<Trash2 className="h-4 w-4" />}
            onClick={() => void onDelete(motion)}
          >
            Löschen
          </Button>
        </div>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <article className="flex flex-col gap-1 rounded-lg border border-line bg-panel py-4">
            <header className="px-4 pb-2">
              <p className="text-sm font-semibold tracking-wide text-muted uppercase">
                Antrag {number}
              </p>
              <h2 className="text-[21px] leading-snug font-bold text-balance wrap-anywhere">
                {motion.title}
              </h2>
              <p className="text-[15px] text-muted wrap-anywhere">
                Antragsteller:in: {motion.author || 'nicht eingetragen'}
              </p>
            </header>
            {textBlocks.length > 0 ? (
              textBlocks.map(renderBlock)
            ) : (
              <p className="px-4 text-muted">Kein Antragstext eingetragen.</p>
            )}
            {pointBlocks.length > 0 && (
              <>
                <p className="px-4 pt-3 pb-1 font-semibold">{FORDERT}</p>
                {pointBlocks.map(renderBlock)}
              </>
            )}
            {motion.begruendung && (
              <div className="px-4 pt-3">
                <p className="font-semibold">Begründung</p>
                <p className="whitespace-pre-wrap text-muted wrap-anywhere">{motion.begruendung}</p>
              </div>
            )}
          </article>

          {range && !draft ? (
            <div className="sticky bottom-[env(safe-area-inset-bottom,0px)] z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-raised p-3">
              <strong>{rangeText} markiert</strong>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => openNew('AAA')}>Nebenantrag</Button>
                <Button onClick={() => openNew('WM')}>Wortmeldung</Button>
                <Button variant="quiet" onClick={() => setRange(null)}>
                  Aufheben
                </Button>
              </div>
            </div>
          ) : (
            !draft && (
              <p className="text-[15px] text-muted">
                Abschnitt antippen markiert ihn. Ein zweiter Abschnitt (oder Umschalttaste und
                Klick) markiert alles dazwischen.
              </p>
            )
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-3">
          {draft && (
            <div ref={formRef}>
              <form
                onSubmit={(e) => void submit(e)}
                className="flex flex-col gap-3 rounded-lg border border-accent-500 bg-panel p-4"
              >
                <h3 className="text-[17px] font-semibold">
                  {draft.id ? 'Bearbeiten' : 'Neu'}
                  {rangeText ? ` zu ${rangeText}` : ' zum ganzen Antrag'}
                </h3>
                <div
                  role="group"
                  aria-label="Art"
                  className="flex flex-wrap gap-1 rounded-lg border border-line p-1"
                >
                  {PREP_SUB_KINDS.map(({ kind, label }) => (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={draft.kind === kind}
                      onClick={() => setDraft({ ...draft, kind })}
                      className={`min-h-10 cursor-pointer rounded-md px-2.5 text-[15px] ${
                        draft.kind === kind
                          ? 'bg-accent-500 font-semibold text-on-accent'
                          : 'text-muted hover:bg-raised hover:text-fg'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {range && (
                  <blockquote className="max-h-32 overflow-y-auto border-l-3 border-accent-500 pl-3 text-[15px] whitespace-pre-wrap text-muted wrap-anywhere">
                    {excerptFor(blocks, range.from, range.to)}
                  </blockquote>
                )}
                <Field
                  label="Titel (freiwillig)"
                  hint="Ohne Titel heißt er z. B. „ÄA zu Abschnitt 2“."
                >
                  <input
                    id="prep-sub-title"
                    className={fieldClass}
                    value={draft.title}
                    maxLength={300}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  />
                </Field>
                <Field label={draft.kind === 'WM' ? 'Inhalt der Wortmeldung' : 'Text'}>
                  <textarea
                    id="prep-sub-text"
                    className={`${fieldClass} min-h-28`}
                    value={draft.text}
                    placeholder={
                      draft.kind === 'AAA'
                        ? 'Ersetze „…“ durch „…“'
                        : draft.kind === 'SA'
                          ? 'Streiche „…“'
                          : draft.kind === 'EA'
                            ? 'Füge nach … ein: „…“'
                            : 'Stichworte'
                    }
                    onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                  />
                </Field>
                {WITH_REASON.includes(draft.kind) && (
                  <Field label="Begründung (freiwillig)">
                    <textarea
                      id="prep-sub-reason"
                      className={`${fieldClass} min-h-20`}
                      value={draft.begruendung}
                      onChange={(e) => setDraft({ ...draft, begruendung: e.target.value })}
                    />
                  </Field>
                )}
                <Field
                  label="Wer stellt ihn? (freiwillig)"
                  hint="Leer lassen, dann kann man ihn in der Sitzung claimen."
                >
                  <select
                    id="prep-sub-claim"
                    className={fieldClass}
                    value={draft.claimedBy}
                    onChange={(e) => setDraft({ ...draft, claimedBy: e.target.value })}
                  >
                    <option value="">Noch niemand</option>
                    {draft.claimedBy && !people.some((p) => p.name.trim() === draft.claimedBy) && (
                      <option value={draft.claimedBy}>{draft.claimedBy}</option>
                    )}
                    <AssigneeOptions people={people} />
                  </select>
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={isSaving}
                    disabled={!draft.text.trim() && !draft.title.trim()}
                  >
                    Speichern
                  </Button>
                  <Button variant="quiet" onClick={closeForm} disabled={isSaving}>
                    Abbrechen
                  </Button>
                </div>
              </form>
            </div>
          )}

          <section className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[17px] font-semibold">Vorbereitet ({subs.length})</h3>
              {!draft && (
                <Button variant="quiet" onClick={() => openNew('WM')}>
                  Ohne Markierung hinzufügen
                </Button>
              )}
            </div>
            {subs.length === 0 && (
              <p className="text-[15px] text-muted">
                Noch nichts. Markiere Abschnitte im Antrag und wähle „Nebenantrag“ oder
                „Wortmeldung“.
              </p>
            )}
            {subs.map((sub) => {
              const place = placeLabel(sub, motion);
              return (
                <div
                  key={sub.id}
                  className={`flex flex-col gap-1 rounded-lg border bg-page p-3 ${
                    draft?.id === sub.id ? 'border-accent-500' : 'border-line'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="rounded-md border border-role-strategie-line px-1.5 text-sm font-semibold">
                      {kindLabel(sub.kind)}
                    </span>
                    {place && <span className="text-sm text-muted">{place}</span>}
                    <span className="ml-auto text-sm text-muted">
                      {sub.claimedBy ? `Stellt: ${sub.claimedBy}` : 'Frei zum Claimen'}
                    </span>
                  </div>
                  {sub.title && <p className="font-semibold wrap-anywhere">{sub.title}</p>}
                  {sub.text && (
                    <p className="text-[15px] whitespace-pre-wrap wrap-anywhere">{sub.text}</p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button variant="quiet" onClick={() => openExisting(sub)}>
                      Bearbeiten
                    </Button>
                    <Button variant="quiet" onClick={() => void onDelete(sub)}>
                      Löschen
                    </Button>
                  </div>
                </div>
              );
            })}
          </section>
        </aside>
      </div>
    </div>
  );
};
