import React from 'react';

export interface TabOption<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badgeCount?: number;
}

export interface TabsProps<T extends string = string> {
  options: TabOption<T>[];
  activeTab: T;
  onChange: (tab: T) => void;
  className?: string;
}

export function Tabs<T extends string = string>({
  options,
  activeTab,
  onChange,
  className = '',
}: TabsProps<T>) {
  return (
    <div
      className={`inline-flex items-center gap-1 p-1 bg-graphite-900/90 border border-graphite-800 rounded-lg overflow-x-auto max-w-full ${className}`}
    >
      {options.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
              isActive
                ? 'bg-raised text-fg ring-2 ring-fg ring-inset'
                : 'text-graphite-400 hover:text-fg hover:bg-graphite-800/60'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {typeof tab.badgeCount === 'number' && (
              <span
                className={`px-1.5 py-0.5 text-sm rounded-full font-bold ${
                  isActive
                    ? 'bg-page text-fg border border-control'
                    : 'bg-graphite-800 text-graphite-300 border border-graphite-700'
                }`}
              >
                {tab.badgeCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
