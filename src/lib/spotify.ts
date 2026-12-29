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

/** Build Spotify Authorization Code + PKCE URL and persist single-use state/verifier in sessionStorage */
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

  sessionStorage.setItem(PKCE_STATE_KEY, state);
  sessionStorage.setItem(PKCE_VERIFIER_KEY, codeVerifier);
  sessionStorage.setItem(PKCE_CLIENT_ID_KEY, cleanClientId);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cleanClientId,
    scope: 'playlist-read-private playlist-read-collaborative',
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
    state,
  });

  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

/** Validate single-use CSRF state and exchange authorization code for Spotify access token (in-memory only) */
export async function exchangeSpotifyPkceCode(code: string, incomingState: string): Promise<{
  accessToken: string;
  expiresIn: number;
}> {
  const expectedState = sessionStorage.getItem(PKCE_STATE_KEY);
  const codeVerifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
  const clientId = sessionStorage.getItem(PKCE_CLIENT_ID_KEY);

  // Single-use cleanup
  sessionStorage.removeItem(PKCE_STATE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  sessionStorage.removeItem(PKCE_CLIENT_ID_KEY);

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

/** Fetch current user profile display name */
export async function fetchSpotifyProfile(accessToken: string): Promise<string> {
  const resp = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    throw new Error('Failed to load Spotify profile. Your session may have expired.');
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
      throw new Error('Unable to load your playlists from Spotify.');
    }
    const data = (await resp.json()) as {
      items?: Array<{
        id?: string;
        name?: string;
        tracks?: { total?: number };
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
        trackCount: pl.tracks?.total ?? 0,
        owner: pl.owner?.display_name || pl.owner?.id || 'Spotify',
        imageUrl: pl.images?.[0]?.url,
      });
    }

    url = data.next || null;
  }

  return items;
}

/** Fetch full playlist tracks via authenticated Spotify Web API (handles pagination up to 500 tracks) */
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
    throw new Error('Spotify API rejected the playlist request.');
  }
  const meta = (await metaResp.json()) as {
    id: string;
    name?: string;
    owner?: { display_name?: string };
  };

  const tracks: Track[] = [];
  let url: string | null =
    `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/tracks?limit=100&fields=next,items(track(name,duration_ms,uri,artists(name)))`;
  let pages = 0;

  while (url && pages < 5) {
    pages++;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!resp.ok) {
      throw new Error('Failed while loading tracks from Spotify.');
    }
    const data = (await resp.json()) as {
      next?: string | null;
      items?: Array<{
        track?: {
          name?: string;
          duration_ms?: number;
          uri?: string;
          artists?: Array<{ name?: string }>;
        } | null;
      }>;
    };

    for (const item of data.items || []) {
      const t = item.track;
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

  // If user is already signed in with Spotify PKCE, use the official API for complete pagination & private playlists
  if (accessToken) {
    return fetchPlaylistViaSpotifyApi(playlistId, accessToken);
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
    } else {
      // Running on static host like GitHub Pages where /api/* is unavailable
      proxyError =
        'Direct public-link fetching requires a backend proxy. On GitHub Pages, click "Connect Spotify" above (free Client ID PKCE login) or export your playlist to CSV and paste/upload it.';
    }
  } catch {
    proxyError =
      'Unable to reach the playlist importer service. Connect your Spotify account or import a CSV tracklist instead.';
  }

  throw new Error(proxyError);
}

/** Strict same-origin check for postMessage events */
export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}
