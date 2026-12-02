import React, { useRef } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { clampRatio, DIVIDER_WIDTH } from './splitView';

export type Side = 'left' | 'right';

export interface PaneOption {
  value: string;
  label: string;
}

interface SplitPanesProps {
  left: React.ReactNode;
  right: React.ReactNode;
  leftValue: string;
  rightValue: string;
  /** Was in der Auswahl oben in jedem Bereich steht */
  options: PaneOption[];
  ratio: number;
  /** Platz für beide Bereiche: genau der Bildschirm unter der Kopfzeile */
  top: number;
  activeSide: Side;
  onActivate: (side: Side) => void;
  onSelect: (side: Side, value: string) => void;
  onRatio: (ratio: number) => void;
  onSwap: () => void;
  onClose: (side: Side) => void;
}

/** Zwei Bereiche nebeneinander mit verschiebbarer Trennlinie. Jeder Bereich scrollt für sich. */
export const SplitPanes: React.FC<SplitPanesProps> = ({
  left,
  right,
  leftValue,
  rightValue,
  options,
  ratio,
  top,
  activeSide,
  onActivate,
  onSelect,
  onRatio,
  onSwap,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    const container = containerRef.current;
    if (!container) return;
    e.preventDefault();
    const divider = e.currentTarget;
    divider.setPointerCapture(e.pointerId);
    const rect = container.getBoundingClientRect();
    const move = (ev: PointerEvent) =>
      onRatio(clampRatio((ev.clientX - rect.left) / rect.width, rect.width));
    const end = () => {
      divider.removeEventListener('pointermove', move);
      divider.removeEventListener('pointerup', end);
      divider.removeEventListener('pointercancel', end);
    };
    divider.addEventListener('pointermove', move);
    divider.addEventListener('pointerup', end);
    divider.addEventListener('pointercancel', end);
  }

  function onKey(e: React.KeyboardEvent) {
    const width = containerRef.current?.clientWidth ?? 1000;
    const step = e.shiftKey ? 0.1 : 0.03;
    if (e.key === 'ArrowLeft') onRatio(clampRatio(ratio - step, width));
    else if (e.key === 'ArrowRight') onRatio(clampRatio(ratio + step, width));
    else if (e.key === 'Home') onRatio(clampRatio(0, width));
    else if (e.key === 'End') onRatio(clampRatio(1, width));
    else return;
    e.preventDefault();
  }

  const pane = (side: Side, value: string, content: React.ReactNode) => {
    const isActive = activeSide === side;
    return (
      <section
        aria-label={side === 'left' ? 'Linker Bereich' : 'Rechter Bereich'}
        onPointerDownCapture={() => onActivate(side)}
        onFocusCapture={() => onActivate(side)}
        className="flex min-w-0 flex-col overflow-hidden"
        style={
          side === 'left'
            ? { flex: `0 0 calc(${ratio * 100}% - ${DIVIDER_WIDTH / 2}px)` }
            : { flex: '1 1 0' }
        }
      >
        <div
          className={`flex items-center justify-between gap-2 border-b border-t-3 border-b-line bg-panel px-2 py-1.5 ${
            isActive
              ? side === 'left'
                ? 'border-t-accent-500'
                : 'border-t-role-strategie-line'
              : 'border-t-transparent'
          }`}
        >
          <select
            aria-label={side === 'left' ? 'Inhalt links' : 'Inhalt rechts'}
            value={value}
            onChange={(e) => onSelect(side, e.target.value)}
            className="min-h-11 max-w-[70%] min-w-0 rounded-lg border border-control bg-page px-2 text-[15px] text-fg"
          >
            {value === 'pick' && <option value="pick">Bereich wählen …</option>}
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <div className="flex gap-1">
            <Button
              variant="quiet"
              className="px-3"
              aria-label="Seiten tauschen"
              title="Seiten tauschen"
              onClick={onSwap}
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="quiet"
              className="px-3"
              aria-label={
                side === 'left' ? 'Linken Bereich schließen' : 'Rechten Bereich schließen'
              }
              title="Diesen Bereich schließen"
              onClick={() => onClose(side)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 [--pane-sticky-top:0.25rem]">
          {content}
        </div>
      </section>
    );
  };

  return (
    <div
      ref={containerRef}
      className="sticky flex border-t border-line"
      style={
        {
          top,
          height: `calc(100dvh - ${top}px)`,
          // Für klebende Spalten im Bereich: Höhe ohne Kopfzeile des Bereichs
          '--pane-sticky-max': `calc(100dvh - ${top}px - 6rem)`,
        } as React.CSSProperties
      }
    >
      {pane('left', leftValue, left)}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Breite der Bereiche"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
        tabIndex={0}
        title="Ziehen zum Ändern der Breite. Doppelklick: Mitte."
        onPointerDown={startDrag}
        onKeyDown={onKey}
        onDoubleClick={() => onRatio(0.5)}
        className="group flex shrink-0 cursor-col-resize touch-none items-center justify-center border-x border-line bg-page -outline-offset-2"
        style={{ width: DIVIDER_WIDTH }}
      >
        <span className="h-12 w-1 rounded-full bg-control transition-colors group-hover:bg-accent-500 group-focus-visible:bg-accent-500" />
      </div>
      {pane('right', rightValue, right)}
    </div>
  );
};

/** Steht im zweiten Bereich, bis dort ein Reiter gewählt ist */
export function PanePicker<T extends string>({
  tabs,
  label,
  onPick,
}: {
  tabs: T[];
  label: (tab: T) => string;
  onPick: (tab: T) => void;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-3 pt-6">
      <h2 className="text-[17px] font-semibold text-fg">Was soll hier stehen?</h2>
      <p className="text-[15px] text-muted">
        Du kannst einen Reiter auch von oben auf diese Seite ziehen.
      </p>
      <div className="flex flex-col gap-2">
        {tabs.map((tab) => (
          <Button
            key={tab}
            variant="secondary"
            className="justify-start"
            onClick={() => onPick(tab)}
          >
            {label(tab)}
          </Button>
        ))}
      </div>
    </div>
  );
}
