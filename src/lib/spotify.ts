import type { Track } from '../types/bingo';
import { makeTrackId } from './bingoEngine';

const PKCE_STATE_KEY = 'musicbingostudio.spotify.pkce_state';
const PKCE_VERIFIER_KEY = 'musicbingostudio.spotify.pkce_verifier';
const PKCE_CLIENT_ID_KEY = 'musicbingostudio.spotify.pkce_client_id';

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  owner: string;
  imageUrl?: string;
}

export interface ImportedPlaylistResult {
  id: string;
  name: string;
  owner?: string;
  tracks: Track[];
  truncated?: boolean;
  source: 'public-embed' | 'spotify-api';
}

/** Extract a Spotify playlist ID from URL, URI, or bare ID */
export function extractPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare ID
  if (/^[A-Za-z0-9]{15,32}$/.test(trimmed)) {
    return trimmed;
  }

  // URI format: spotify:playlist:ID
  const uriMatch = trimmed.match(/^spotify:playlist:([A-Za-z0-9]{15,32})$/i);
  if (uriMatch) return uriMatch[1];

  // URL format: https://open.spotify.com/.../playlist/ID?...
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (host === 'open.spotify.com' || host.endsWith('.spotify.com')) {
      const pathMatch = url.pathname.match(/\/playlist\/([A-Za-z0-9]{15,32})/);
      if (pathMatch) return pathMatch[1];
    }
  } catch {
    // Not a full URL; fall through
  }

  const looseMatch = trimmed.match(/playlist\/([A-Za-z0-9]{15,32})/);
  return looseMatch ? looseMatch[1] : null;
}

/** Return the exact static PKCE callback URL matching current origin & base subpath */
export function getSpotifyRedirectUri(): string {
  const base = window.location.href.split('#')[0].split('?')[0];
  const dirBase = base.endsWith('/') ? base : `${base.substring(0, base.lastIndexOf('/') + 1)}`;
  return `${dirBase}auth-callback.html`;
}

function base64UrlEncode(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomString(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/** Return true when running inside an embedded iframe (e.g. AI Studio preview) */
export function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** Detect mobile browsers or installed standalone PWAs where popups drop window.opener.
 *  Never redirect inside an iframe, since Spotify blocks being embedded in frames. */
export function shouldUseRedirectOAuth(): boolean {
  if (typeof window === 'undefined') return false;
  if (isInIframe()) return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const isMobile = /android|iphone|ipad|ipod|mobile/i.test(window.navigator.userAgent);
  return isStandalone || isMobile;
}

function savePkceItem(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

function readAndClearPkceItem(key: string): string | null {
  let value: string | null = null;
  try {
    value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
  try {
    const lsVal = localStorage.getItem(key);
    localStorage.removeItem(key);
    if (!value) value = lsVal;
  } catch {
    // Ignore storage errors
  }
  return value;
}

/** Build Spotify Authorization Code + PKCE URL and persist single-use state/verifier */
export async function createSpotifyPkceAuthUrl(clientId: string): Promise<string> {
  const cleanClientId = clientId.trim();
  if (!cleanClientId) {
    throw new Error('Enter your Spotify App Client ID first.');
  }

  const codeVerifier = generateRandomString(48);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const codeChallenge = base64UrlEncode(digest);
  const state = generateRandomString(24);
  const redirectUri = getSpotifyRedirectUri();

  savePkceItem(PKCE_STATE_KEY, state);
  savePkceItem(PKCE_VERIFIER_KEY, codeVerifier);
  savePkceItem(PKCE_CLIENT_ID_KEY, cleanClientId);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cleanClientId,
    scope: 'playlist-read-private playlist-read-collaborative',
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
    state,
    show_dialog: 'true',
  });

  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

/** Validate single-use CSRF state and exchange authorization code for Spotify access token (in-memory only) */
export async function exchangeSpotifyPkceCode(code: string, incomingState: string): Promise<{
  accessToken: string;
  expiresIn: number;
}> {
  const expectedState = readAndClearPkceItem(PKCE_STATE_KEY);
  const codeVerifier = readAndClearPkceItem(PKCE_VERIFIER_KEY);
  const clientId = readAndClearPkceItem(PKCE_CLIENT_ID_KEY);

  if (!expectedState || !codeVerifier || !clientId || incomingState !== expectedState) {
    throw new Error('Spotify sign-in verification failed (state mismatch). Please try again.');
  }

  const resp = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: getSpotifyRedirectUri(),
      code_verifier: codeVerifier,
    }),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };

  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Could not complete Spotify token exchange.');
  }

  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in || 3600,
  };
}

async function readSpotifyApiError(resp: Response, fallback: string): Promise<string> {
  const status = resp.status;
  let detail = '';
  try {
    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = (await resp.json()) as {
        error?: { message?: string; status?: number } | string;
        error_description?: string;
      };
      if (typeof json.error === 'string') {
        detail = json.error_description || json.error;
      } else if (json.error?.message) {
        detail = json.error.message;
      } else if (json.error_description) {
        detail = json.error_description;
      }
    } else {
      detail = (await resp.text()).trim();
    }
  } catch {
    // Ignore parse failure
  }

  const base = detail ? `${fallback} (HTTP ${status}: ${detail})` : `${fallback} (HTTP ${status})`;
  if (status === 403) {
    return `${base}. In the Spotify Developer Dashboard, check that your app's User Management allowlist includes the exact email of the Spotify account you signed in with (and confirm Spotify Premium if required by your app tier).`;
  }
  if (status === 401) {
    return `${base}. Please disconnect and click Connect Spotify again to refresh your sign-in.`;
  }
  return base;
}

/** Fetch current user profile display name */
export async function fetchSpotifyProfile(accessToken: string): Promise<string> {
  const resp = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    throw new Error(await readSpotifyApiError(resp, 'Failed to load Spotify profile'));
  }
  const data = (await resp.json()) as { display_name?: string; id?: string };
  return data.display_name || data.id || 'Spotify User';
}

/** Fetch signed-in user's Spotify playlists */
export async function fetchUserSpotifyPlaylists(
  accessToken: string,
): Promise<SpotifyPlaylistSummary[]> {
  const items: SpotifyPlaylistSummary[] = [];
  let url: string | null = 'https://api.spotify.com/v1/me/playlists?limit=50';
  let safety = 0;

  while (url && safety < 5) {
    safety++;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!resp.ok) {
      throw new Error(
        await readSpotifyApiError(resp, 'Unable to load your playlists from Spotify'),
      );
    }
    const data = (await resp.json()) as {
      items?: Array<{
        id?: string;
        name?: string;
        tracks?: { total?: number };
        items?: { total?: number };
        owner?: { display_name?: string; id?: string };
        images?: Array<{ url?: string }>;
      } | null>;
      next?: string | null;
    };

    for (const pl of data.items || []) {
      if (!pl || !pl.id) continue;
      items.push({
        id: pl.id,
        name: pl.name || 'Untitled Playlist',
        trackCount: pl.items?.total ?? pl.tracks?.total ?? 0,
        owner: pl.owner?.display_name || pl.owner?.id || 'Spotify',
        imageUrl: pl.images?.[0]?.url,
      });
    }

    url = data.next || null;
  }

  return items;
}

interface RawPlaylistItemEntry {
  track?: {
    name?: string;
    duration_ms?: number;
    uri?: string;
    artists?: Array<{ name?: string }>;
  } | null;
  item?: {
    name?: string;
    duration_ms?: number;
    uri?: string;
    artists?: Array<{ name?: string }>;
  } | null;
}

/** Fetch full playlist tracks via authenticated Spotify Web API (supports both 2026 /items and legacy /tracks endpoints, up to 500 tracks) */
export async function fetchPlaylistViaSpotifyApi(
  playlistId: string,
  accessToken: string,
): Promise<ImportedPlaylistResult> {
  const metaResp = await fetch(
    `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}?fields=id,name,owner(display_name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!metaResp.ok) {
    if (metaResp.status === 404) {
      throw new Error('Playlist not found or you do not have access to it.');
    }
    throw new Error(
      await readSpotifyApiError(metaResp, 'Spotify API rejected the playlist request'),
    );
  }
  const meta = (await metaResp.json()) as {
    id: string;
    name?: string;
    owner?: { display_name?: string };
  };

  // Prefer the 2026 /items endpoint; fall back to /tracks if /items returns 404
  const encodedId = encodeURIComponent(playlistId);
  let url: string | null = `https://api.spotify.com/v1/playlists/${encodedId}/items?limit=100`;
  let triedLegacyTracks = false;
  const tracks: Track[] = [];
  let pages = 0;

  while (url && pages < 5) {
    pages++;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!resp.ok) {
      if (pages === 1 && !triedLegacyTracks && resp.status === 404) {
        triedLegacyTracks = true;
        pages = 0;
        url = `https://api.spotify.com/v1/playlists/${encodedId}/tracks?limit=100`;
        continue;
      }
      throw new Error(
        await readSpotifyApiError(resp, 'Failed while loading tracks from Spotify'),
      );
    }
    const data = (await resp.json()) as {
      next?: string | null;
      items?: RawPlaylistItemEntry[];
    };

    for (const entry of data.items || []) {
      const t = entry.item ?? entry.track;
      if (!t || !t.name) continue;
      const artist = (t.artists || [])
        .map((a) => a.name)
        .filter(Boolean)
        .join(', ');
      tracks.push({
        id: makeTrackId('sp'),
        title: t.name.trim(),
        artist: artist.trim(),
        durationMs: t.duration_ms,
        spotifyUri: t.uri,
      });
    }
    url = data.next || null;
  }

  return {
    id: playlistId,
    name: meta.name || 'Spotify Playlist',
    owner: meta.owner?.display_name,
    tracks,
    truncated: Boolean(url),
    source: 'spotify-api',
  };
}

/**
 * Fetch a public Spotify playlist.
 * - First tries the app's own /api/spotify/public-playlist endpoint (works zero-setup on AI Studio / Node hosts).
 * - If running on a static host like GitHub Pages (404/non-JSON) and an access token is present, uses Spotify Web API directly.
 */
export async function fetchPublicSpotifyPlaylist(
  playlistUrlOrId: string,
  accessToken?: string | null,
): Promise<ImportedPlaylistResult> {
  const playlistId = extractPlaylistId(playlistUrlOrId);
  if (!playlistId) {
    throw new Error(
      'Paste a valid Spotify playlist link (for example https://open.spotify.com/playlist/...).',
    );
  }

  // If user is already signed in with Spotify PKCE, try the official API first for full pagination & private playlists.
  // If Spotify rejects it (e.g. HTTP 403 Premium required for app owner, or Spotify-owned playlist),
  // fall back to the built-in public-embed proxy when available (e.g. AI Studio / Node hosts).
  let apiError: Error | null = null;
  if (accessToken) {
    try {
      return await fetchPlaylistViaSpotifyApi(playlistId, accessToken);
    } catch (err) {
      apiError = err instanceof Error ? err : new Error('Spotify API rejected the playlist request.');
    }
  }

  // Zero-setup server proxy (available in AI Studio preview and Node hosts)
  let proxyError: string | null = null;
  try {
    const resp = await fetch(
      `./api/spotify/public-playlist?id=${encodeURIComponent(playlistId)}`,
    );
    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await resp.json()) as {
        id?: string;
        name?: string;
        owner?: string;
        truncated?: boolean;
        tracks?: Array<{ title: string; artist: string; durationMs?: number; spotifyUri?: string }>;
        error?: string;
      };
      if (resp.ok && Array.isArray(data.tracks) && data.tracks.length > 0) {
        return {
          id: data.id || playlistId,
          name: data.name || 'Spotify Playlist',
          owner: data.owner,
          truncated: data.truncated,
          source: 'public-embed',
          tracks: data.tracks.map((t) => ({
            id: makeTrackId('sp'),
            title: t.title,
            artist: t.artist,
            durationMs: t.durationMs,
            spotifyUri: t.spotifyUri,
          })),
        };
      }
      proxyError = data.error || 'Could not load tracks from that Spotify playlist link.';
    } else if (apiError) {
      // Static host (e.g. GitHub Pages): surface the real Spotify API error
      throw apiError;
    } else {
      // Running on static host like GitHub Pages where /api/* is unavailable
      proxyError =
        'Importing from a link directly on GitHub Pages requires signing in first. Open the "Spotify Account" tab, click "Connect Spotify" to authorize your Client ID, then try again — or export your playlist to CSV.';
    }
  } catch (err) {
    if (apiError) {
      throw apiError;
    }
    if (err instanceof Error && err.message) {
      proxyError = err.message;
    } else {
      proxyError =
        'Unable to reach the playlist importer service. Open the "Spotify Account" tab and click "Connect Spotify" to sign in, or import a CSV tracklist instead.';
    }
  }

  throw new Error(proxyError);
}

/** Strict same-origin check for postMessage events */
export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}
