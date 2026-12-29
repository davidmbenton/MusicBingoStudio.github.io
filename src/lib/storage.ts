import type { GameSession } from '../types/bingo';
import { createStarterTracks } from './sampleData';

const STORAGE_KEY = 'musicbingostudio.sessions.v1';
const ACTIVE_SESSION_KEY = 'musicbingostudio.activeSessionId.v1';
const SPOTIFY_CLIENT_ID_KEY = 'musicbingostudio.spotifyClientId.v1';
const RENAMED_STARTER_KEY = 'musicbingostudio.renamedStarterTitle.v2';
const MIGRATED_STARTER_50_KEY = 'musicbingostudio.migratedStarter50.v1';
const MIGRATED_STARTER_TITLE_COUNT_KEY = 'musicbingostudio.migratedTitleCount.v1';

// Legacy keys retained solely for transparent one-time migration of existing user data
const LEGACY_STORAGE_KEY = 'spingrid.sessions.v1';
const LEGACY_ACTIVE_SESSION_KEY = 'spingrid.activeSessionId.v1';
const LEGACY_SPOTIFY_CLIENT_ID_KEY = 'spingrid.spotifyClientId.v1';
const LEGACY_RENAMED_STARTER_KEY = 'spingrid.renamedStarterTitle.v2';

export function loadSessions(): GameSession[] {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const shouldRenameStarter =
      !window.localStorage.getItem(RENAMED_STARTER_KEY) &&
      !window.localStorage.getItem(LEGACY_RENAMED_STARTER_KEY);
    if (shouldRenameStarter) {
      window.localStorage.setItem(RENAMED_STARTER_KEY, '1');
    }
    const shouldMigrateStarter50 = !window.localStorage.getItem(MIGRATED_STARTER_50_KEY);
    if (shouldMigrateStarter50) {
      window.localStorage.setItem(MIGRATED_STARTER_50_KEY, '1');
    }
    const shouldMigrateTitleCount = !window.localStorage.getItem(
      MIGRATED_STARTER_TITLE_COUNT_KEY,
    );
    if (shouldMigrateTitleCount) {
      window.localStorage.setItem(MIGRATED_STARTER_TITLE_COUNT_KEY, '1');
    }
    return parsed
      .filter(
        (item): item is GameSession =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as GameSession).id === 'string' &&
          typeof (item as GameSession).name === 'string' &&
          Array.isArray((item as GameSession).tracks),
      )
      .map((item) => {
        const isStarterSample =
          item.sourceLabel === 'Sample Deck' && item.deckSeed === 'SPIN-74K2';
        const isUntouchedLegacyStarter =
          shouldMigrateStarter50 &&
          isStarterSample &&
          item.tracks.length === 35 &&
          item.tracks.every((t) => typeof t?.id === 'string' && t.id.startsWith('sample_'));

        const nextName =
          shouldRenameStarter &&
          (item.name === 'Friday Night Throwbacks' ||
            item.name === 'Music Bingo Studio')
            ? 'N86 Music Bingo'
            : item.name;

        const nextTracks = isUntouchedLegacyStarter ? createStarterTracks() : item.tracks;

        let nextCardCount = item.settings?.cardCount ?? 50;
        if (
          (isUntouchedLegacyStarter && nextCardCount === 40) ||
          (shouldMigrateTitleCount &&
            isStarterSample &&
            (nextCardCount === 25 || nextCardCount === 40))
        ) {
          nextCardCount = 50;
        }

        const nextCardTitle =
          shouldMigrateTitleCount &&
          item.settings?.cardTitle === 'Friday Night Music Bingo' &&
          nextName !== 'Friday Night Music Bingo'
            ? nextName
            : item.settings?.cardTitle;

        return {
          ...item,
          name: nextName,
          description: isUntouchedLegacyStarter
            ? "Starter sample deck (50 60's, 70's & 80's classics) — edit, copy, delete, or import your own Spotify playlist."
            : item.description,
          tracks: nextTracks,
          calledTrackIds: isUntouchedLegacyStarter ? [] : item.calledTrackIds,
          settings: {
            ...item.settings,
            cardTitle: nextCardTitle,
            cardCount: nextCardCount,
            orientation:
              item.settings?.orientation === 'landscape' ? 'landscape' : 'portrait',
          },
        };
      });
  } catch {
    return [];
  }
}

export function saveSessions(sessions: GameSession[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch (err) {
    console.warn('Could not save sessions to localStorage:', err);
  }
}

export function loadActiveSessionId(): string | null {
  try {
    return (
      window.localStorage.getItem(ACTIVE_SESSION_KEY) ??
      window.localStorage.getItem(LEGACY_ACTIVE_SESSION_KEY)
    );
  } catch {
    return null;
  }
}

export function saveActiveSessionId(id: string): void {
  try {
    window.localStorage.setItem(ACTIVE_SESSION_KEY, id);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSpotifyClientId(): string {
  const envDefault = (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined) || '';
  try {
    return (
      window.localStorage.getItem(SPOTIFY_CLIENT_ID_KEY) ||
      window.localStorage.getItem(LEGACY_SPOTIFY_CLIENT_ID_KEY) ||
      envDefault
    );
  } catch {
    return envDefault;
  }
}

export function saveSpotifyClientId(clientId: string): void {
  try {
    const trimmed = clientId.trim();
    if (trimmed) {
      window.localStorage.setItem(SPOTIFY_CLIENT_ID_KEY, trimmed);
    } else {
      window.localStorage.removeItem(SPOTIFY_CLIENT_ID_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function exportSessionsBackup(sessions: GameSession[]): void {
  const payload = JSON.stringify(
    {
      app: 'Music Bingo Studio',
      version: 1,
      exportedAt: new Date().toISOString(),
      sessions,
    },
    null,
    2,
  );
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `music-bingo-studio-sessions-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
