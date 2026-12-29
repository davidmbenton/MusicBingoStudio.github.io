import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleSlash,
  Copy,
  Download,
  FileSpreadsheet,
  Link2,
  Loader2,
  LogOut,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import type { GameSession, Track } from '../types/bingo';
import {
  dedupeTracks,
  makeTrackId,
  requiredTracksForCard,
  seededShuffle,
} from '../lib/bingoEngine';
import { exportTracksToCsv, parseTracklistCsv } from '../lib/csv';
import {
  createSpotifyPkceAuthUrl,
  exchangeSpotifyPkceCode,
  fetchPlaylistViaSpotifyApi,
  fetchPublicSpotifyPlaylist,
  fetchSpotifyProfile,
  fetchUserSpotifyPlaylists,
  getSpotifyRedirectUri,
  isInIframe,
  isTrustedOAuthOrigin,
  shouldUseRedirectOAuth,
  type SpotifyPlaylistSummary,
} from '../lib/spotify';
import { loadSpotifyClientId, saveSpotifyClientId } from '../lib/storage';
import { ConfirmDialog } from './ConfirmDialog';

interface PlaylistViewProps {
  session: GameSession;
  spotifyToken: string | null;
  spotifyUserName: string | null;
  spotifyPlaylists: SpotifyPlaylistSummary[];
  pendingSpotifyCallback?:
    | { code: string; state: string; error?: undefined }
    | { error: string; code?: undefined; state?: undefined }
    | null;
  onClearPendingSpotifyCallback?: () => void;
  onSpotifyConnected: (token: string, userName: string, playlists: SpotifyPlaylistSummary[]) => void;
  onSpotifyDisconnected: () => void;
  onUpdateSession: (updater: (prev: GameSession) => GameSession) => void;
  onOpenHelp: (sectionId?: string) => void;
}

type ImportMode = 'spotify-link' | 'spotify-account' | 'csv';

export const PlaylistView: React.FC<PlaylistViewProps> = ({
  session,
  spotifyToken,
  spotifyUserName,
  spotifyPlaylists,
  pendingSpotifyCallback,
  onClearPendingSpotifyCallback,
  onSpotifyConnected,
  onSpotifyDisconnected,
  onUpdateSession,
  onOpenHelp,
}) => {
  const [importMode, setImportMode] = useState<ImportMode>(
    pendingSpotifyCallback ? 'spotify-account' : 'spotify-link',
  );
  const [mergeStrategy, setMergeStrategy] = useState<'replace' | 'append'>('replace');

  // Public Spotify link state
  const [playlistUrl, setPlaylistUrl] = useState(session.spotifyPlaylistUrl || '');
  const [linkLoading, setLinkLoading] = useState(false);

  // Personal Spotify PKCE state
  const [clientId, setClientId] = useState(() => loadSpotifyClientId());
  const [connecting, setConnecting] = useState(false);
  const [loadingPlId, setLoadingPlId] = useState<string | null>(null);
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  // CSV state
  const [csvText, setCsvText] = useState('');
  const [isDraggingCsv, setIsDraggingCsv] = useState(false);

  // Manual track add & table search
  const [manualTitle, setManualTitle] = useState('');
  const [manualArtist, setManualArtist] = useState('');
  const [trackSearch, setTrackSearch] = useState('');
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Feedback banner
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const redirectUri = useMemo(() => getSpotifyRedirectUri(), []);
  const minNeeded = requiredTracksForCard(session.settings);
  const hasEnoughTracks = session.tracks.length >= minNeeded;

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    setPlaylistUrl(session.spotifyPlaylistUrl || '');
  }, [session.id, session.spotifyPlaylistUrl]);

  const completeSpotifyCodeExchange = async (code: string, state: string) => {
    setConnecting(true);
    try {
      const { accessToken } = await exchangeSpotifyPkceCode(code, state);
      const [profileRes, playlistsRes] = await Promise.allSettled([
        fetchSpotifyProfile(accessToken),
        fetchUserSpotifyPlaylists(accessToken),
      ]);
      const displayName =
        profileRes.status === 'fulfilled' ? profileRes.value : 'Spotify Account';
      const playlists =
        playlistsRes.status === 'fulfilled' ? playlistsRes.value : [];

      onSpotifyConnected(accessToken, displayName, playlists);

      if (playlistsRes.status === 'rejected') {
        const errMsg =
          playlistsRes.reason instanceof Error
            ? playlistsRes.reason.message
            : 'Unable to load your playlists from Spotify.';
        setStatusMessage({
          type: 'error',
          text: `Signed in to Spotify, but couldn’t list your library playlists: ${errMsg}`,
        });
      } else if (profileRes.status === 'rejected') {
        setStatusMessage({
          type: 'info',
          text: `Connected to Spotify and loaded ${playlists.length} playlist${playlists.length === 1 ? '' : 's'}.`,
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: `Connected to Spotify as ${displayName}. Loaded ${playlists.length} playlist${playlists.length === 1 ? '' : 's'}.`,
        });
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Spotify authorization failed.',
      });
    } finally {
      setConnecting(false);
    }
  };

  // Complete mobile/PWA redirect callback if auth-callback.html redirected back to app root
  useEffect(() => {
    if (!pendingSpotifyCallback) return;
    setImportMode('spotify-account');
    onClearPendingSpotifyCallback?.();

    if (pendingSpotifyCallback.error) {
      setStatusMessage({
        type: 'error',
        text: `Spotify sign-in failed: ${pendingSpotifyCallback.error}`,
      });
      return;
    }

    if (pendingSpotifyCallback.code && pendingSpotifyCallback.state) {
      void completeSpotifyCodeExchange(
        pendingSpotifyCallback.code,
        pendingSpotifyCallback.state,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSpotifyCallback]);

  // Listen for desktop popup PKCE auth-callback.html postMessage
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as {
        type?: string;
        code?: string;
        state?: string;
        error?: string;
      };

      if (data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setStatusMessage({
          type: 'error',
          text: `Spotify sign-in failed: ${data.error || 'Access denied.'}`,
        });
        return;
      }

      if (data?.type === 'OAUTH_PKCE_CODE' && data.code && data.state) {
        stopPolling();
        popupRef.current = null;
        await completeSpotifyCodeExchange(data.code, data.state);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onSpotifyConnected]);

  const applyImportedTracks = (
    incoming: Track[],
    sourceLabel: string,
    suggestedName?: string,
    playlistUrlUsed?: string,
    truncated?: boolean,
  ) => {
    const { unique: incomingUnique } = dedupeTracks(incoming);
    onUpdateSession((prev) => {
      const merged =
        mergeStrategy === 'replace'
          ? incomingUnique
          : dedupeTracks([...prev.tracks, ...incomingUnique]).unique;
      const shouldRename =
        Boolean(suggestedName) &&
        mergeStrategy === 'replace' &&
        (prev.name === 'New Game Session' || prev.tracks.length === 0);
      return {
        ...prev,
        name: shouldRename && suggestedName ? suggestedName : prev.name,
        settings: shouldRename && suggestedName
          ? { ...prev.settings, cardTitle: suggestedName }
          : prev.settings,
        tracks: merged,
        sourceLabel,
        spotifyPlaylistUrl: playlistUrlUsed ?? prev.spotifyPlaylistUrl,
        calledTrackIds: mergeStrategy === 'replace' ? [] : prev.calledTrackIds,
        updatedAt: new Date().toISOString(),
      };
    });

    const note = truncated ? ' (first 100 tracks loaded from public embed)' : '';
    setStatusMessage({
      type: 'success',
      text: `${mergeStrategy === 'replace' ? 'Imported' : 'Appended'} ${incomingUnique.length} tracks from ${sourceLabel}${note}.`,
    });
  };

  const handleImportPublicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setLinkLoading(true);
    try {
      const result = await fetchPublicSpotifyPlaylist(playlistUrl, spotifyToken);
      applyImportedTracks(
        result.tracks,
        `Spotify: ${result.name}`,
        result.name,
        playlistUrl.trim(),
        result.truncated,
      );
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to import Spotify playlist.',
      });
    } finally {
      setLinkLoading(false);
    }
  };

  const handleConnectSpotify = async () => {
    setStatusMessage(null);
    const trimmed = clientId.trim();
    if (!trimmed) {
      setStatusMessage({
        type: 'error',
        text: 'Paste your Spotify App Client ID first (takes ~1 minute at developer.spotify.com/dashboard).',
      });
      return;
    }

    saveSpotifyClientId(trimmed);
    setConnecting(true);
    try {
      const authUrl = await createSpotifyPkceAuthUrl(trimmed);
      // On mobile browsers and installed PWAs, popups drop window.opener and lose the auth code.
      // Use a full-page redirect so auth-callback.html reliably returns the code to this app.
      if (shouldUseRedirectOAuth()) {
        window.location.assign(authUrl);
        return;
      }

      const popup = window.open(authUrl, 'musicbingostudio_spotify_oauth', 'width=520,height=720');
      if (!popup) {
        if (isInIframe()) {
          setConnecting(false);
          setStatusMessage({
            type: 'error',
            text: 'Your browser blocked the Spotify sign-in popup. Please allow popups for this site and tap Connect Spotify again.',
          });
          return;
        }
        window.location.assign(authUrl);
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(() => {
        if (popup.closed) {
          stopPolling();
          popupRef.current = null;
          setConnecting(false);
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not open Spotify login.',
      });
    }
  };

  const handleImportUserPlaylist = async (pl: SpotifyPlaylistSummary) => {
    if (!spotifyToken) return;
    setStatusMessage(null);
    setLoadingPlId(pl.id);
    try {
      const result = await fetchPlaylistViaSpotifyApi(pl.id, spotifyToken);
      applyImportedTracks(
        result.tracks,
        `Spotify: ${result.name}`,
        result.name,
        `https://open.spotify.com/playlist/${pl.id}`,
        result.truncated,
      );
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load playlist tracks.',
      });
    } finally {
      setLoadingPlId(null);
    }
  };

  const handleParseCsv = (raw: string, sourceLabel: string) => {
    setStatusMessage(null);
    const { tracks, warning } = parseTracklistCsv(raw);
    if (tracks.length === 0) {
      setStatusMessage({
        type: 'error',
        text: 'No tracks detected. Use CSV format ("Title,Artist") or paste one song per line ("Song - Artist").',
      });
      return;
    }
    applyImportedTracks(tracks, sourceLabel);
    if (warning) {
      setStatusMessage({ type: 'info', text: warning });
    }
  };

  const handleCsvFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(text);
      handleParseCsv(text, `CSV: ${file.name}`);
    };
    reader.readAsText(file);
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = manualTitle.trim();
    if (!title) return;
    const newTrack: Track = {
      id: makeTrackId('trk'),
      title,
      artist: manualArtist.trim(),
    };
    onUpdateSession((prev) => ({
      ...prev,
      tracks: [...prev.tracks, newTrack],
      updatedAt: new Date().toISOString(),
    }));
    setManualTitle('');
    setManualArtist('');
  };

  const handleRemoveTrack = (id: string) => {
    onUpdateSession((prev) => ({
      ...prev,
      tracks: prev.tracks.filter((t) => t.id !== id),
      calledTrackIds: prev.calledTrackIds.filter((cid) => cid !== id),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleEditTrack = (id: string, field: 'title' | 'artist', value: string) => {
    onUpdateSession((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === id ? { ...t, [field]: value } : t)),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleDedupe = () => {
    const { unique, removedCount } = dedupeTracks(session.tracks);
    if (removedCount === 0) {
      setStatusMessage({ type: 'info', text: 'No duplicate tracks found.' });
      return;
    }
    onUpdateSession((prev) => ({
      ...prev,
      tracks: unique,
      updatedAt: new Date().toISOString(),
    }));
    setStatusMessage({
      type: 'success',
      text: `Removed ${removedCount} duplicate track${removedCount === 1 ? '' : 's'}.`,
    });
  };

  const handleShuffleList = () => {
    onUpdateSession((prev) => ({
      ...prev,
      tracks: seededShuffle(prev.tracks, `${Date.now()}`),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopiedRedirect(true);
      window.setTimeout(() => setCopiedRedirect(false), 2000);
    } catch {
      // Fallback noop
    }
  };

  const filteredTracks = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    if (!q) return session.tracks;
    return session.tracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q),
    );
  }, [session.tracks, trackSearch]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Import Panel */}
      <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/60">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-200/70">
            <button
              type="button"
              onClick={() => setImportMode('spotify-link')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                importMode === 'spotify-link'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              Spotify Link
            </button>
            <button
              type="button"
              onClick={() => setImportMode('spotify-account')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                importMode === 'spotify-account'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Spotify Account
            </button>
            <button
              type="button"
              onClick={() => setImportMode('csv')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                importMode === 'csv'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              CSV / Paste
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-600">
            <span>Import mode:</span>
            <select
              value={mergeStrategy}
              onChange={(e) => setMergeStrategy(e.target.value as 'replace' | 'append')}
              aria-label="Import merge strategy"
              className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 cursor-pointer"
            >
              <option value="replace">Replace list</option>
              <option value="append">Append to list</option>
            </select>
          </div>
        </div>

        <div className="p-5">
          {importMode === 'spotify-link' && (
            <form onSubmit={handleImportPublicLink} className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900">
                  Import from a public Spotify playlist link
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Paste any public playlist link from Spotify — no login needed when hosted with the built-in importer.
                </p>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="spotify-playlist-url"
                  className="block text-xs font-medium text-zinc-700"
                >
                  Public Spotify playlist URL
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="spotify-playlist-url"
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={playlistUrl}
                    onChange={(e) => setPlaylistUrl(e.target.value)}
                    placeholder="https://open.spotify.com/playlist/..."
                    className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-700"
                  />
                  <button
                    type="submit"
                    disabled={linkLoading || !playlistUrl.trim()}
                    className="flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {linkLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Importing…
                      </>
                    ) : (
                      'Import Playlist'
                    )}
                  </button>
                </div>
                {!playlistUrl.trim() && (
                  <p className="text-[11px] text-zinc-500">
                    Paste a playlist link above to enable Import Playlist.
                  </p>
                )}
              </div>
              {spotifyToken ? (
                <p className="text-xs text-emerald-800">
                  Signed in as <strong>{spotifyUserName || 'Spotify Account'}</strong> — links import directly via the Spotify API.
                </p>
              ) : (
                <p className={`text-xs ${clientId.trim() ? 'text-amber-800' : 'text-zinc-500'}`}>
                  {clientId.trim()
                    ? 'Client ID saved, but your Spotify account is not connected yet. On GitHub Pages, click Connect Spotify to authorize link imports.'
                    : 'Note: On GitHub Pages (no backend proxy), link imports require signing in with Spotify first or uploading a CSV.'}{' '}
                  <button
                    type="button"
                    onClick={() => setImportMode('spotify-account')}
                    className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                  >
                    Open Spotify Account tab
                  </button>
                  {' · '}
                  <button
                    type="button"
                    onClick={() => onOpenHelp('imports')}
                    className="text-emerald-700 font-medium hover:underline cursor-pointer"
                  >
                    Import tips
                  </button>
                </p>
              )}
            </form>
          )}

          {importMode === 'spotify-account' && (
            <div className="space-y-4">
              {!spotifyToken ? (
                <>
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-900">
                      Connect your personal Spotify account (PKCE)
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500 leading-relaxed">
                      Uses Spotify&apos;s secret-free browser OAuth flow, so it works on both this preview and static GitHub Pages. No client secret is ever needed or stored.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-1.5">
                      <label htmlFor="spotify-client-id" className="block text-xs font-medium text-zinc-700">
                        Spotify App Client ID
                      </label>
                      <input
                        id="spotify-client-id"
                        type="text"
                        value={clientId}
                        onChange={(e) => setClientId(e.target.value)}
                        placeholder="Paste 32-character Client ID"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-mono text-zinc-900 placeholder:text-zinc-400"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-zinc-700">
                        Redirect URI (add this in Spotify Dashboard)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          readOnly
                          value={redirectUri}
                          aria-label="Spotify Redirect URI"
                          className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-mono text-zinc-700 truncate"
                        />
                        <button
                          type="button"
                          onClick={handleCopyRedirectUri}
                          className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 shrink-0 cursor-pointer"
                        >
                          {copiedRedirect ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedRedirect ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleConnectSpotify}
                        disabled={connecting}
                        className="flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {connecting && <Loader2 className="w-4 h-4 animate-spin" />}
                        {connecting ? 'Waiting for Spotify…' : 'Connect Spotify'}
                      </button>

                      <div
                        role="status"
                        aria-live="polite"
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap ${
                          connecting
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                        }`}
                      >
                        {connecting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <CircleSlash className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        )}
                        <span>{connecting ? 'Connecting to Spotify…' : 'Not connected'}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenHelp('imports')}
                      className="text-xs font-medium text-zinc-600 hover:text-zinc-900 underline underline-offset-2 cursor-pointer"
                    >
                      How to get a free Spotify Client ID
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div
                        role="status"
                        aria-live="polite"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Connected</span>
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-zinc-900">
                          {spotifyUserName || 'Spotify Account'}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {spotifyPlaylists.length} playlist{spotifyPlaylists.length === 1 ? '' : 's'} available in your library
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onSpotifyDisconnected}
                      className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Disconnect
                    </button>
                  </div>

                  {spotifyPlaylists.length === 0 ? (
                    <p className="text-sm text-zinc-500 py-4 text-center">
                      No playlists found in this Spotify account.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto thin-scroll pr-1">
                      {spotifyPlaylists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          disabled={loadingPlId !== null}
                          onClick={() => handleImportUserPlaylist(pl)}
                          className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-white p-2.5 text-left hover:border-emerald-600 hover:bg-emerald-50/40 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {pl.imageUrl ? (
                            <img
                              src={pl.imageUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded object-cover shrink-0 bg-zinc-100"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded bg-zinc-100 flex items-center justify-center text-xs font-bold text-zinc-400 shrink-0">
                              ♫
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-zinc-900 truncate">
                              {pl.name}
                            </div>
                            <div className="text-[11px] text-zinc-500 font-mono-tabular truncate">
                              {loadingPlId === pl.id ? 'Loading…' : `${pl.trackCount} tracks`}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {importMode === 'csv' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900">
                    Upload or paste a CSV tracklist
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Works with Spotify Exportify CSVs, two-column <span className="font-mono">Title, Artist</span> sheets, or plain <span className="font-mono">Song - Artist</span> lines.
                  </p>
                </div>
                <label className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 transition-colors cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  Choose CSV / TXT File
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCsvFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingCsv(true);
                }}
                onDragLeave={() => setIsDraggingCsv(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingCsv(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleCsvFile(f);
                }}
                className={`rounded-lg transition-colors ${
                  isDraggingCsv ? 'ring-2 ring-emerald-600 bg-emerald-50/40' : ''
                }`}
              >
                <textarea
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  rows={5}
                  placeholder={`Title,Artist\nDancing Queen,ABBA\nMr. Brightside,The Killers\nSeptember,"Earth, Wind & Fire"`}
                  className="w-full rounded-lg border border-zinc-200 bg-white p-3 text-xs font-mono text-zinc-900 placeholder:text-zinc-400"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!csvText.trim()}
                  onClick={() => handleParseCsv(csvText, 'CSV Import')}
                  className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Parse &amp; Import Tracks
                </button>
              </div>
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className={`mt-4 flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                statusMessage.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : statusMessage.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-800'
              }`}
            >
              <span>{statusMessage.text}</span>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="font-semibold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Track Count Warning (when below 24/25) */}
      {!hasEnoughTracks && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>{minNeeded - session.tracks.length} more track{minNeeded - session.tracks.length === 1 ? '' : 's'} needed</strong> to fill every square on a 5×5 bingo card (currently{' '}
            <span className="font-mono-tabular font-semibold">{session.tracks.length}</span> of {minNeeded} required). For the best mix across multiple printed cards, aim for 35–75 songs.
          </p>
        </div>
      )}

      {/* Tracklist Table */}
      <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="text-sm font-semibold text-zinc-900">Playlist Tracks</h2>
            <span className="text-xs text-zinc-500 font-mono-tabular">
              {session.tracks.length} track{session.tracks.length === 1 ? '' : 's'}
              {session.sourceLabel ? ` · ${session.sourceLabel}` : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400 pointer-events-none" />
              <input
                type="search"
                value={trackSearch}
                onChange={(e) => setTrackSearch(e.target.value)}
                placeholder="Search tracks…"
                className="w-40 sm:w-48 rounded-md border border-zinc-200 bg-zinc-50 pl-8 pr-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white"
              />
            </div>
            <button
              type="button"
              onClick={handleDedupe}
              disabled={session.tracks.length < 2}
              className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              Dedupe
            </button>
            <button
              type="button"
              onClick={handleShuffleList}
              disabled={session.tracks.length < 2}
              title="Shuffle display list order"
              className="flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Shuffle className="w-3 h-3" />
              Shuffle
            </button>
            <button
              type="button"
              onClick={() => exportTracksToCsv(session.tracks, session.name)}
              disabled={session.tracks.length === 0}
              className="flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              disabled={session.tracks.length === 0}
              className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              Clear
            </button>
          </div>
        </div>

        {/* Manual Quick-Add Row */}
        <form
          onSubmit={handleManualAdd}
          className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 px-5 py-3 bg-zinc-50/70 border-b border-zinc-200"
        >
          <input
            type="text"
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
            placeholder="Add song title…"
            className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400"
          />
          <input
            type="text"
            value={manualArtist}
            onChange={(e) => setManualArtist(e.target.value)}
            placeholder="Artist name (optional)"
            className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400"
          />
          <button
            type="submit"
            disabled={!manualTitle.trim()}
            className="flex items-center justify-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Track
          </button>
        </form>

        {/* Scrollable Track Rows */}
        {session.tracks.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1.5">
            <p className="text-sm font-medium text-zinc-800">No tracks in this session yet</p>
            <p className="text-xs text-zinc-500">
              Import a Spotify playlist above, upload a CSV tracklist, or add songs manually.
            </p>
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="px-6 py-8 text-center">
            <p className="text-xs text-zinc-500">No tracks match &ldquo;{trackSearch}&rdquo;.</p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto thin-scroll">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-zinc-50 border-b border-zinc-200 z-10">
                <tr className="text-xs font-medium text-zinc-500">
                  <th className="py-2 pl-5 pr-2 w-12 font-mono-tabular">#</th>
                  <th className="py-2 px-2">Song Title</th>
                  <th className="py-2 px-2">Artist</th>
                  <th className="py-2 pl-2 pr-4 w-12 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredTracks.map((track, idx) => (
                  <tr key={track.id} className="hover:bg-zinc-50/80 transition-colors">
                    <td className="py-1.5 pl-5 pr-2 text-xs font-mono-tabular text-zinc-400">
                      {idx + 1}
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={track.title}
                        aria-label={`Track ${idx + 1} title`}
                        onChange={(e) => handleEditTrack(track.id, 'title', e.target.value)}
                        className="w-full bg-transparent rounded px-1.5 py-1 text-xs font-medium text-zinc-900 hover:bg-zinc-100/70 focus:bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={track.artist}
                        aria-label={`Track ${idx + 1} artist`}
                        placeholder="—"
                        onChange={(e) => handleEditTrack(track.id, 'artist', e.target.value)}
                        className="w-full bg-transparent rounded px-1.5 py-1 text-xs text-zinc-600 hover:bg-zinc-100/70 focus:bg-white"
                      />
                    </td>
                    <td className="py-1.5 pl-2 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveTrack(track.id)}
                        aria-label={`Remove ${track.title}`}
                        className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={showClearConfirm}
        title="Clear all tracks?"
        description={`This will remove all ${session.tracks.length} tracks and reset called history in "${session.name}".`}
        confirmLabel="Clear Tracks"
        danger
        onConfirm={() => {
          onUpdateSession((prev) => ({
            ...prev,
            tracks: [],
            calledTrackIds: [],
            updatedAt: new Date().toISOString(),
          }));
          setShowClearConfirm(false);
        }}
        onCancel={() => setShowClearConfirm(false)}
      />
    </div>
  );
};
