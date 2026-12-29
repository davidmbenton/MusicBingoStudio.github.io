import React, { useCallback, useEffect, useState } from 'react';
import {
  FileDown,
  HelpCircle,
  LayoutGrid,
  ListMusic,
  Loader2,
  Menu,
  Radio,
} from 'lucide-react';
import type { GameSession, WorkspaceTab } from './types/bingo';
import { createBlankSession, duplicateSession } from './lib/bingoEngine';
import { exportCardsPdf } from './lib/pdfExport';
import { createStarterSession } from './lib/sampleData';
import type { SpotifyPlaylistSummary } from './lib/spotify';
import {
  exportSessionsBackup,
  loadActiveSessionId,
  loadSessions,
  saveActiveSessionId,
  saveSessions,
} from './lib/storage';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DesignPrintView } from './components/DesignPrintView';
import { HelpGuideModal } from './components/HelpGuideModal';
import { LiveHostView } from './components/LiveHostView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlaylistView } from './components/PlaylistView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { Sidebar } from './components/Sidebar';

function initSessions(): { sessions: GameSession[]; activeId: string } {
  const existing = loadSessions();
  if (existing.length > 0) {
    const savedActive = loadActiveSessionId();
    const matched = existing.find((s) => s.id === savedActive);
    return {
      sessions: existing,
      activeId: matched ? matched.id : existing[0].id,
    };
  }
  const starter = createStarterSession();
  return {
    sessions: [starter],
    activeId: starter.id,
  };
}

type PendingSpotifyCallback =
  | { code: string; state: string; error?: undefined }
  | { error: string; code?: undefined; state?: undefined };

function readInitialSpotifyCallback(): PendingSpotifyCallback | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const isCallbackPath = /\/auth-callback\.html$/i.test(window.location.pathname);
    const code = params.get('spotify_code') ?? (isCallbackPath ? params.get('code') : null);
    const state = params.get('spotify_state') ?? (isCallbackPath ? params.get('state') : null);
    const error = params.get('spotify_error') ?? (isCallbackPath ? params.get('error') : null);
    if (!code && !state && !error) return null;

    params.delete('spotify_code');
    params.delete('spotify_state');
    params.delete('spotify_error');
    if (isCallbackPath) {
      params.delete('code');
      params.delete('state');
      params.delete('error');
    }
    const nextSearch = params.toString();
    const cleanPath = isCallbackPath
      ? window.location.pathname.replace(/auth-callback\.html$/i, '')
      : window.location.pathname;
    const cleanUrl = `${cleanPath}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);

    if (error) return { error };
    if (code && state) return { code, state };
    return { error: 'Missing Spotify authorization code or state.' };
  } catch {
    return null;
  }
}

export default function App() {
  const [initial] = useState(() => initSessions());
  const [initialSpotifyCallback] = useState<PendingSpotifyCallback | null>(() =>
    readInitialSpotifyCallback(),
  );
  const [sessions, setSessions] = useState<GameSession[]>(initial.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(initial.activeId);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    initialSpotifyCallback ? 'playlist' : 'design',
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingSpotifyCallback, setPendingSpotifyCallback] =
    useState<PendingSpotifyCallback | null>(initialSpotifyCallback);

  // Help modal
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpSection, setHelpSection] = useState<string | undefined>(undefined);

  // Delete session dialog
  const [sessionToDelete, setSessionToDelete] = useState<GameSession | null>(null);

  // Quick PDF export feedback in header
  const [exportingHeaderPdf, setExportingHeaderPdf] = useState(false);

  // Toast notice for backup/restore/copy
  const [toast, setToast] = useState<string | null>(null);

  // In-memory Spotify PKCE session (never persisted in localStorage)
  const [spotifyToken, setSpotifyToken] = useState<string | null>(null);
  const [spotifyUserName, setSpotifyUserName] = useState<string | null>(null);
  const [spotifyPlaylists, setSpotifyPlaylists] = useState<SpotifyPlaylistSummary[]>([]);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveActiveSessionId(activeSessionId);
  }, [activeSessionId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  const handleUpdateActiveSession = useCallback(
    (updater: (prev: GameSession) => GameSession) => {
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSessionId ? updater(s) : s)),
      );
    },
    [activeSessionId],
  );

  const handleCreateSession = () => {
    const fresh = createBlankSession('New Game Session');
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setActiveTab('playlist');
    showToast('Created new session');
  };

  const handleCopySession = (source: GameSession) => {
    const copy = duplicateSession(source);
    setSessions((prev) => [copy, ...prev]);
    setActiveSessionId(copy.id);
    showToast(`Copied "${source.name}"`);
  };

  const handleConfirmDeleteSession = () => {
    if (!sessionToDelete) return;
    const deletedId = sessionToDelete.id;
    const deletedName = sessionToDelete.name;
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== deletedId);
      if (remaining.length === 0) {
        const replacement = createBlankSession('New Game Session');
        setActiveSessionId(replacement.id);
        return [replacement];
      }
      if (activeSessionId === deletedId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
    setSessionToDelete(null);
    showToast(`Deleted "${deletedName}"`);
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        const parsed = JSON.parse(raw) as { sessions?: GameSession[] } | GameSession[];
        const incoming = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.sessions)
          ? parsed.sessions
          : [];
        const valid = incoming.filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            Array.isArray(item.tracks),
        );
        if (valid.length === 0) {
          showToast('Backup file contained no valid sessions.');
          return;
        }
        setSessions((prev) => {
          const existingIds = new Set(prev.map((s) => s.id));
          const merged = [
            ...valid.filter((s) => !existingIds.has(s.id)),
            ...prev,
          ];
          return merged;
        });
        setActiveSessionId(valid[0].id);
        showToast(`Restored ${valid.length} session${valid.length === 1 ? '' : 's'}`);
      } catch {
        showToast('Could not read backup JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const handleOpenHelp = (sectionId?: string) => {
    setHelpSection(sectionId);
    setHelpOpen(true);
  };

  const handleQuickExportPdf = async () => {
    if (!activeSession || activeSession.tracks.length === 0) return;
    setExportingHeaderPdf(true);
    try {
      await exportCardsPdf(activeSession);
      showToast('Exported vector cards PDF');
    } catch {
      showToast('Could not export PDF');
    } finally {
      setExportingHeaderPdf(false);
    }
  };

  const tabs: Array<{ id: WorkspaceTab; label: string; icon: React.ReactNode }> = [
    { id: 'playlist', label: 'Playlist & Tracks', icon: <ListMusic className="w-4 h-4 shrink-0" /> },
    { id: 'design', label: 'Design & Print', icon: <LayoutGrid className="w-4 h-4 shrink-0" /> },
    { id: 'live', label: 'Live Host & Verifier', icon: <Radio className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="min-h-screen flex bg-[#F7F7F5] text-zinc-900">
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSession.id}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectSession={(id) => setActiveSessionId(id)}
        onCreateSession={handleCreateSession}
        onCopySession={handleCopySession}
        onRequestDeleteSession={(s) => setSessionToDelete(s)}
        onExportBackup={() => {
          exportSessionsBackup(sessions);
          showToast('Downloaded sessions backup');
        }}
        onImportBackup={handleImportBackup}
        onOpenHelp={handleOpenHelp}
      />

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean single-row Top Header */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-zinc-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open sessions menu"
              className="lg:hidden rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <input
              type="text"
              value={activeSession.name}
              aria-label="Active session name"
              onChange={(e) => {
                const nextName = e.target.value;
                handleUpdateActiveSession((prev) => ({
                  ...prev,
                  name: nextName,
                  settings: {
                    ...prev.settings,
                    cardTitle: nextName,
                  },
                  updatedAt: new Date().toISOString(),
                }));
              }}
              className="font-display font-semibold text-base sm:text-lg text-zinc-900 bg-transparent rounded px-1.5 -ml-1.5 py-0.5 truncate max-w-[260px] sm:max-w-sm hover:bg-zinc-100 focus:bg-white focus:outline-2 focus:outline-emerald-700"
            />

            <span className="hidden md:inline-flex items-center gap-2 text-xs text-zinc-500 font-mono-tabular whitespace-nowrap shrink-0">
              <span>{activeSession.tracks.length} tracks</span>
              <span aria-hidden="true">·</span>
              <span>Seed {activeSession.deckSeed}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => handleOpenHelp()}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              Help
            </button>

            <button
              type="button"
              disabled={activeSession.tracks.length === 0 || exportingHeaderPdf}
              onClick={handleQuickExportPdf}
              className="hidden sm:flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {exportingHeaderPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <FileDown className="w-3.5 h-3.5 shrink-0" />
              )}
              Export PDF
            </button>
          </div>
        </header>

        {/* Workspace Tab Navigation */}
        <nav
          aria-label="Workspace views"
          className="bg-white border-b border-zinc-200 px-4 sm:px-6 overflow-x-auto"
        >
          <div className="flex items-center gap-6 min-w-max">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-emerald-700 text-zinc-900'
                      : 'border-transparent text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Active Workspace Content */}
        <main className="flex-1">
          {activeTab === 'playlist' && (
            <PlaylistView
              session={activeSession}
              spotifyToken={spotifyToken}
              spotifyUserName={spotifyUserName}
              spotifyPlaylists={spotifyPlaylists}
              pendingSpotifyCallback={pendingSpotifyCallback}
              onClearPendingSpotifyCallback={() => setPendingSpotifyCallback(null)}
              onSpotifyConnected={(token, userName, playlists) => {
                setSpotifyToken(token);
                setSpotifyUserName(userName);
                setSpotifyPlaylists(playlists);
              }}
              onSpotifyDisconnected={() => {
                setSpotifyToken(null);
                setSpotifyUserName(null);
                setSpotifyPlaylists([]);
              }}
              onUpdateSession={handleUpdateActiveSession}
              onOpenHelp={handleOpenHelp}
            />
          )}

          {activeTab === 'design' && (
            <DesignPrintView
              session={activeSession}
              onUpdateSession={handleUpdateActiveSession}
            />
          )}

          {activeTab === 'live' && (
            <LiveHostView
              session={activeSession}
              onUpdateSession={handleUpdateActiveSession}
            />
          )}
        </main>
      </div>

      {/* Help & Guide Modal */}
      <HelpGuideModal
        open={helpOpen}
        initialSection={helpSection}
        onClose={() => setHelpOpen(false)}
      />

      {/* Delete Session Confirmation */}
      <ConfirmDialog
        open={Boolean(sessionToDelete)}
        title="Delete game session?"
        description={
          sessionToDelete
            ? `Permanently delete "${sessionToDelete.name}" (${sessionToDelete.tracks.length} tracks) from this browser? You cannot undo this.`
            : ''
        }
        confirmLabel="Delete Session"
        danger
        onConfirm={handleConfirmDeleteSession}
        onCancel={() => setSessionToDelete(null)}
      />

      {/* Offline Banner */}
      <OfflineIndicator />

      {/* Subtle Toast Notice */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
