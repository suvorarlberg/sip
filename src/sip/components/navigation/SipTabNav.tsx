import React, { useEffect, useRef, useState } from 'react';
import { Columns2 } from 'lucide-react';
import type { MainTab } from '../SipMainView';

const TABS: [MainTab, string][] = [
  ['antraege', 'Sitzung'],
  ['prep', 'Anträge vorbereiten'],
  ['past_antraege', 'Vergangene Anträge'],
  ['drive', 'Unterlagen'],
  ['go', 'Geschäftsordnung'],
  ['chats', 'Chats'],
  ['memes', 'Memes'],
  ['archive', 'Archiv'],
];

export function tabLabel(tab: MainTab): string {
  return TABS.find(([t]) => t === tab)?.[1] ?? tab;
}

export const TAB_ORDER = TABS.map(([tab]) => tab);

interface SipTabNavProps {
  current: MainTab;
  /** Reiter im rechten Bereich, wenn Split Screen offen ist */
  right?: MainTab | null;
  canSeeTab: (tab: MainTab) => boolean;
  onSelect: (tab: MainTab) => void;
  counts: Partial<Record<MainTab, number>>;
  /** Fehlt, wenn der Bildschirm für zwei Bereiche zu schmal ist */
  onSplit?: (tab: MainTab) => void;
  onDragTab?: (tab: MainTab | null) => void;
}

/**
 * Bereiche oben. Auf schmalen Bildschirmen lässt sich die Leiste seitlich schieben.
 * „Split Screen“ erscheint beim Darüberfahren mit der Maus, auf Touch-Geräten nach langem Drücken.
 * Reiter lassen sich außerdem auf eine Seite des Inhalts ziehen.
 */
export const SipTabNav: React.FC<SipTabNavProps> = ({
  current,
  right,
  canSeeTab,
  onSelect,
  counts,
  onSplit,
  onDragTab,
}) => {
  const currentRef = useRef<HTMLButtonElement>(null);
  // Wo „Split Screen“ gerade angeboten wird. Schwebt unter dem Reiter, damit nichts verrutscht.
  const [revealed, setRevealed] = useState<{ tab: MainTab; x: number; y: number } | null>(null);
  const hideTimer = useRef<number | null>(null);
  const reveal = (tab: MainTab, el: HTMLElement) => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    const rect = el.getBoundingClientRect();
    setRevealed({ tab, x: rect.left, y: rect.bottom });
  };
  const hideSoon = () => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setRevealed(null), 250);
  };
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current]);

  // Ein Tipp woanders oder Scrollen blendet „Split Screen“ wieder aus
  useEffect(() => {
    if (!revealed) return;
    const close = () => setRevealed(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    const hide = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.('[data-split-button]')) setRevealed(null);
    };
    const timer = window.setTimeout(() => document.addEventListener('pointerdown', hide), 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', hide);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [revealed]);

  const cancelPress = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  return (
    <nav
      aria-label="Bereiche"
      className="flex gap-1 overflow-x-auto border-b border-line px-2 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden"
    >
      {TABS.filter(([tab]) => canSeeTab(tab)).map(([tab, label]) => {
        const isCurrent = tab === current;
        const isRight = tab === right;
        return (
          <div
            key={tab}
            className="flex shrink-0 items-center"
            onMouseEnter={(e) => onSplit && reveal(tab, e.currentTarget)}
            onMouseLeave={hideSoon}
          >
            <button
              ref={isCurrent ? currentRef : undefined}
              type="button"
              aria-current={isCurrent ? 'page' : undefined}
              draggable={Boolean(onSplit)}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', tab);
                e.dataTransfer.effectAllowed = 'move';
                onDragTab?.(tab);
              }}
              onDragEnd={() => onDragTab?.(null)}
              onFocus={(e) => {
                if (onSplit && e.currentTarget.matches(':focus-visible'))
                  reveal(tab, e.currentTarget);
              }}
              onPointerDown={(e) => {
                if (!onSplit || e.pointerType === 'mouse') return;
                longPressed.current = false;
                const el = e.currentTarget;
                pressTimer.current = window.setTimeout(() => {
                  longPressed.current = true;
                  reveal(tab, el);
                }, 500);
              }}
              onPointerUp={cancelPress}
              onPointerLeave={cancelPress}
              onContextMenu={(e) => {
                if (longPressed.current) e.preventDefault();
              }}
              onClick={() => {
                if (longPressed.current) {
                  longPressed.current = false;
                  return;
                }
                onSelect(tab);
              }}
              className={`min-h-12 cursor-pointer border-b-3 px-3 py-2 text-[15px] whitespace-nowrap -outline-offset-2 transition-colors select-none ${
                isCurrent
                  ? 'border-accent-500 font-semibold text-fg'
                  : isRight
                    ? 'border-role-strategie-line font-semibold text-fg'
                    : 'border-transparent font-medium text-muted hover:text-fg'
              }`}
            >
              {label}
              {counts[tab] ? ` (${counts[tab]}${tab === 'chats' ? ' neu' : ''})` : ''}
            </button>
            {onSplit && revealed?.tab === tab && (
              <button
                type="button"
                data-split-button
                aria-label={`${label} im Split Screen öffnen`}
                title="Diesen Bereich links öffnen und einen zweiten daneben"
                onMouseEnter={() => hideTimer.current && window.clearTimeout(hideTimer.current)}
                onMouseLeave={hideSoon}
                onBlur={hideSoon}
                onClick={() => {
                  setRevealed(null);
                  onSplit(tab);
                }}
                style={{ left: revealed.x, top: revealed.y + 4 }}
                className="fixed z-30 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-control bg-panel px-3 text-[15px] font-medium text-fg shadow-lg hover:bg-raised"
              >
                <Columns2 className="h-4 w-4" aria-hidden="true" />
                Split Screen
              </button>
            )}
          </div>
        );
      })}
    </nav>
  );
};
