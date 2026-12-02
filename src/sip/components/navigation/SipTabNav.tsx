import React, { useEffect, useRef } from 'react';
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

interface SipTabNavProps {
  current: MainTab;
  canSeeTab: (tab: MainTab) => boolean;
  onSelect: (tab: MainTab) => void;
  counts: Partial<Record<MainTab, number>>;
}

/** Bereiche oben. Auf schmalen Bildschirmen lässt sich die Leiste seitlich schieben. */
export const SipTabNav: React.FC<SipTabNavProps> = ({ current, canSeeTab, onSelect, counts }) => {
  const currentRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current]);

  return (
    <nav
      aria-label="Bereiche"
      className="flex gap-1 overflow-x-auto border-b border-line px-2 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden"
    >
      {TABS.filter(([tab]) => canSeeTab(tab)).map(([tab, label]) => {
        const isCurrent = tab === current;
        return (
          <button
            key={tab}
            ref={isCurrent ? currentRef : undefined}
            type="button"
            aria-current={isCurrent ? 'page' : undefined}
            onClick={() => onSelect(tab)}
            className={`min-h-12 shrink-0 cursor-pointer border-b-3 px-3 py-2 text-[15px] whitespace-nowrap -outline-offset-2 transition-colors ${
              isCurrent
                ? 'border-accent-500 font-semibold text-fg'
                : 'border-transparent font-medium text-muted hover:text-fg'
            }`}
          >
            {label}
            {counts[tab] ? ` (${counts[tab]}${tab === 'chats' ? ' neu' : ''})` : ''}
          </button>
        );
      })}
    </nav>
  );
};
