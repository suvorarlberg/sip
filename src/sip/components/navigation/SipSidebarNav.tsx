import React from 'react';
import {
  ChevronRight,
  ChevronLeft,
  Gavel,
  History,
  FolderOpen,
  BookOpen,
  Smile,
  Archive,
} from 'lucide-react';
import { SipSubTab } from '../SipMainView';

export interface SipSidebarNavProps {
  currentSubTab: SipSubTab;
  onSelectTab: (tab: SipSubTab) => void;
  isSidebarCollapsed: boolean;
  onToggleCollapse: () => void;
  canSeeTab: (tab: SipSubTab) => boolean;
  pastMotionsCount: number;
  memesCount: number;
}

export const SipSidebarNav: React.FC<SipSidebarNavProps> = ({
  currentSubTab,
  onSelectTab,
  isSidebarCollapsed,
  onToggleCollapse,
  canSeeTab,
  pastMotionsCount,
  memesCount,
}) => {
  return (
    <aside
      className={`transition-all duration-150 shrink-0 bg-[#2B2C2F] text-[#F4F2ED] border border-[#383A40] rounded-lg p-2.5 sm:p-3 md:sticky md:top-4 md:self-start md:max-h-[calc(100vh-2rem)] md:overflow-y-auto z-20 ${
        isSidebarCollapsed ? 'w-full md:w-14' : 'w-full md:w-60'
      }`}
    >
      <div
        className={`flex items-center justify-between pb-2 mb-2 border-b border-[#383A40] px-1.5 ${
          isSidebarCollapsed ? 'md:justify-center' : ''
        }`}
      >
        {!isSidebarCollapsed && (
          <span
            className="text-[11px] font-semibold text-[#9A9790] uppercase tracking-wider hidden md:inline truncate"
            title="Navigation"
          >
            Navigation
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-md text-[#9A9790] hover:text-[#F4F2ED] hover:bg-[#323438] transition-colors cursor-pointer hidden md:flex items-center justify-center shrink-0"
          title={isSidebarCollapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
        >
          {isSidebarCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>
      </div>

      <nav className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible pb-1 md:pb-0 scrollbar-none">
        {canSeeTab('antraege') && (
          <button
            type="button"
            onClick={() => onSelectTab('antraege')}
            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs sm:text-sm transition-colors cursor-pointer w-full min-w-0 ${
              currentSubTab === 'antraege'
                ? 'bg-[#FECA00] text-[#1E1F22] font-semibold'
                : 'bg-transparent text-[#C6C3BC] hover:bg-[#323438] hover:text-[#F4F2ED] font-medium'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-between'}`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Gavel
                className={`w-4 h-4 shrink-0 ${
                  currentSubTab === 'antraege' ? 'text-[#1E1F22]' : 'text-[#9A9790]'
                }`}
              />
              {!isSidebarCollapsed && (
                <span className="truncate block">Anträge & Wortmeldungen</span>
              )}
            </div>
          </button>
        )}

        {canSeeTab('past_antraege') && (
          <button
            type="button"
            onClick={() => onSelectTab('past_antraege')}
            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs sm:text-sm transition-colors cursor-pointer w-full min-w-0 ${
              currentSubTab === 'past_antraege'
                ? 'bg-[#FECA00] text-[#1E1F22] font-semibold'
                : 'bg-transparent text-[#C6C3BC] hover:bg-[#323438] hover:text-[#F4F2ED] font-medium'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-between'}`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <History
                className={`w-4 h-4 shrink-0 ${
                  currentSubTab === 'past_antraege' ? 'text-[#1E1F22]' : 'text-[#9A9790]'
                }`}
              />
              {!isSidebarCollapsed && (
                <span className="truncate block" title="Vergangene Anträge">
                  Vergangene Anträge
                </span>
              )}
            </div>
            {!isSidebarCollapsed && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ml-1.5 ${
                  currentSubTab === 'past_antraege'
                    ? 'bg-[#1E1F22] text-[#FECA00]'
                    : 'bg-[#323438] text-[#C6C3BC]'
                }`}
              >
                {pastMotionsCount}
              </span>
            )}
          </button>
        )}

        {canSeeTab('drive') && (
          <button
            type="button"
            onClick={() => onSelectTab('drive')}
            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs sm:text-sm transition-colors cursor-pointer w-full min-w-0 ${
              currentSubTab === 'drive'
                ? 'bg-[#FECA00] text-[#1E1F22] font-semibold'
                : 'bg-transparent text-[#C6C3BC] hover:bg-[#323438] hover:text-[#F4F2ED] font-medium'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-start'}`}
            title="Lokale Unterlagen & Importer"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <FolderOpen
                className={`w-4 h-4 shrink-0 ${
                  currentSubTab === 'drive' ? 'text-[#1E1F22]' : 'text-[#9A9790]'
                }`}
              />
              {!isSidebarCollapsed && (
                <span className="truncate block" title="Lokale Unterlagen & Importer">
                  SiP-Unterlagen
                </span>
              )}
            </div>
          </button>
        )}

        {canSeeTab('go') && (
          <button
            type="button"
            onClick={() => onSelectTab('go')}
            className={`flex w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-xs transition-colors sm:text-sm cursor-pointer ${
              currentSubTab === 'go'
                ? 'bg-[#FECA00] text-[#1E1F22] font-semibold'
                : 'bg-transparent text-[#C6C3BC] hover:bg-[#323438] hover:text-[#F4F2ED] font-medium'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-start'}`}
            title="Geschäftsordnung"
          >
            <BookOpen
              className={`h-4 w-4 shrink-0 ${
                currentSubTab === 'go' ? 'text-[#1E1F22]' : 'text-[#9A9790]'
              }`}
            />
            {!isSidebarCollapsed && <span className="truncate">Geschäftsordnung</span>}
          </button>
        )}

        {canSeeTab('memes') && (
          <button
            type="button"
            onClick={() => onSelectTab('memes')}
            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs sm:text-sm transition-colors cursor-pointer w-full min-w-0 ${
              currentSubTab === 'memes'
                ? 'bg-[#FECA00] text-[#1E1F22] font-semibold'
                : 'bg-transparent text-[#C6C3BC] hover:bg-[#323438] hover:text-[#F4F2ED] font-medium'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-between'}`}
            title="Meme-Feed"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Smile
                className={`w-4 h-4 shrink-0 ${
                  currentSubTab === 'memes' ? 'text-[#1E1F22]' : 'text-[#9A9790]'
                }`}
              />
              {!isSidebarCollapsed && (
                <span className="truncate block" title="Meme-Feed">
                  Meme-Feed
                </span>
              )}
            </div>
            {!isSidebarCollapsed && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ml-1.5 ${
                  currentSubTab === 'memes'
                    ? 'bg-[#1E1F22] text-[#FECA00]'
                    : 'bg-[#323438] text-[#C6C3BC]'
                }`}
              >
                {memesCount}
              </span>
            )}
          </button>
        )}

        {canSeeTab('archive') && (
          <button
            type="button"
            onClick={() => onSelectTab('archive')}
            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs sm:text-sm transition-colors cursor-pointer w-full min-w-0 ${
              currentSubTab === 'archive'
                ? 'bg-[#FECA00] text-[#1E1F22] font-semibold'
                : 'bg-transparent text-[#C6C3BC] hover:bg-[#323438] hover:text-[#F4F2ED] font-medium'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-start'}`}
            title="Archiv & Protokolle"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Archive
                className={`w-4 h-4 shrink-0 ${
                  currentSubTab === 'archive' ? 'text-[#1E1F22]' : 'text-[#9A9790]'
                }`}
              />
              {!isSidebarCollapsed && (
                <span className="truncate block" title="Archiv & Protokolle">
                  Archiv & Logs
                </span>
              )}
            </div>
          </button>
        )}
      </nav>
    </aside>
  );
};
