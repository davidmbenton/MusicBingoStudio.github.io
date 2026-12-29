import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  HelpCircle,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { GameSession } from '../types/bingo';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  sessions: GameSession[];
  activeSessionId: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectSession: (id: string) => void;
  onCreateSession: () => void;
  onCopySession: (session: GameSession) => void;
  onRequestDeleteSession: (session: GameSession) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onOpenHelp: (initialSection?: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  sessions,
  activeSessionId,
  mobileOpen,
  onCloseMobile,
  onSelectSession,
  onCreateSession,
  onCopySession,
  onRequestDeleteSession,
  onExportBackup,
  onImportBackup,
  onOpenHelp,
}) => {
  const [query, setQuery] = useState('');

  const filteredSessions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.deckSeed.toLowerCase().includes(q) ||
        (s.sourceLabel && s.sourceLabel.toLowerCase().includes(q)),
    );
  }, [sessions, query]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportBackup(file);
    }
    e.target.value = '';
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-zinc-200">
      {/* Brand Header */}
      <div className="flex items-center justify-between h-14 px-4 border-b border-zinc-200 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="./icon.svg"
            alt=""
            width={28}
            height={28}
            aria-hidden="true"
            className="w-7 h-7 shrink-0 rounded-[7px]"
          />
          <span className="font-display font-bold text-[17px] tracking-tight text-zinc-900 whitespace-nowrap truncate">
            Music Bingo Studio
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="lg:hidden rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary New Session CTA */}
      <div className="p-3.5 shrink-0 space-y-2.5 border-b border-zinc-100">
        <button
          type="button"
          onClick={() => {
            onCreateSession();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          New Game Session
        </button>

        {sessions.length > 3 && (
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter sessions..."
              className="w-full rounded-md border border-zinc-200 bg-zinc-50 pl-8 pr-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white"
            />
          </div>
        )}
      </div>

      {/* Session List */}
      <div className="flex-1 overflow-y-auto thin-scroll p-2.5 space-y-1">
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-xs font-medium text-zinc-500">
            Game Sessions
          </span>
          <span className="font-mono-tabular text-[11px] text-zinc-400">
            {sessions.length}
          </span>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs text-zinc-500">No sessions match your search.</p>
          </div>
        ) : (
          filteredSessions.map((session) => {
            const isActive = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                className={`group rounded-lg transition-colors ${
                  isActive
                    ? 'bg-emerald-50/90 text-zinc-900'
                    : 'hover:bg-zinc-50 text-zinc-700'
                }`}
              >
                <div className="flex items-start justify-between gap-1 p-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSession(session.id);
                      onCloseMobile();
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div
                      className={`text-sm font-medium truncate ${
                        isActive ? 'text-emerald-950' : 'text-zinc-900'
                      }`}
                    >
                      {session.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500 font-mono-tabular truncate">
                      <span>{session.tracks.length} trk</span>
                      <span aria-hidden="true">·</span>
                      <span>{session.settings.cardCount} cards</span>
                      <span aria-hidden="true">·</span>
                      <span>{session.settings.layout === '2-up' ? '2-Up' : '1-Up'}</span>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopySession(session);
                      }}
                      title="Copy session"
                      aria-label={`Copy ${session.name}`}
                      className="rounded p-1 text-zinc-500 hover:bg-white hover:text-zinc-900 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDeleteSession(session);
                      }}
                      title="Delete session"
                      aria-label={`Delete ${session.name}`}
                      className="rounded p-1 text-zinc-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer: PWA Install + Backup + Help & Guide */}
      <div className="p-3 border-t border-zinc-200 space-y-2 shrink-0 bg-zinc-50/60">
        <PWAInstallButton />

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onExportBackup}
            title="Export all sessions to JSON backup"
            className="flex-1 flex items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-[11px] font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3 h-3 shrink-0" />
            Backup
          </button>
          <label className="flex-1 flex items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-[11px] font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 transition-colors cursor-pointer whitespace-nowrap">
            <Upload className="w-3 h-3 shrink-0" />
            Restore
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            onOpenHelp();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 transition-colors whitespace-nowrap cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          Help &amp; Guide
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-[268px] shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[280px] max-w-[85vw] h-full z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
