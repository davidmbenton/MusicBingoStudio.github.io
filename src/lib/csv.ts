import Papa from 'papaparse';
import type { Track } from '../types/bingo';
import { makeTrackId } from './bingoEngine';

const TITLE_HEADERS = ['track name', 'title', 'song', 'song title', 'track', 'name'];
const ARTIST_HEADERS = [
  'artist name(s)',
  'artist names',
  'artist',
  'artists',
  'performer',
  'band',
  'creator',
];

function findColumn(headers: string[], candidates: string[]): string | null {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const cand of candidates) {
    const idx = lower.indexOf(cand);
    if (idx !== -1) return headers[idx];
  }
  for (const cand of candidates) {
    const idx = lower.findIndex((h) => h.includes(cand));
    if (idx !== -1) return headers[idx];
  }
  return null;
}

/**
 * Parse CSV text (Exportify, generic CSV, or plain "Title - Artist" lines).
 */
export function parseTracklistCsv(rawInput: string): { tracks: Track[]; warning?: string } {
  const text = rawInput.trim();
  if (!text) return { tracks: [] };

  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { tracks: [] };

  const firstLine = lines[0];
  const looksLikeHeaderedCsv =
    (firstLine.includes(',') || firstLine.includes('\t')) &&
    TITLE_HEADERS.some((h) => firstLine.toLowerCase().includes(h));

  if (looksLikeHeaderedCsv) {
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
    });
    const fields = parsed.meta.fields || [];
    const titleCol = findColumn(fields, TITLE_HEADERS);
    const artistCol = findColumn(fields, ARTIST_HEADERS);

    if (titleCol) {
      const tracks: Track[] = [];
      for (const row of parsed.data) {
        const title = (row[titleCol] || '').trim();
        if (!title) continue;
        const rawArtist = artistCol ? (row[artistCol] || '').trim() : '';
        // Exportify separates multiple artists with semicolons
        const artist = rawArtist.replace(/;\s*/g, ', ');
        tracks.push({
          id: makeTrackId('csv'),
          title,
          artist,
        });
      }
      return {
        tracks,
        warning:
          parsed.errors.length > 0
            ? `Parsed ${tracks.length} tracks (${parsed.errors.length} formatting notice${parsed.errors.length === 1 ? '' : 's'}).`
            : undefined,
      };
    }
  }

  // Headerless CSV or tab-separated
  if (firstLine.includes(',') || firstLine.includes('\t')) {
    const parsed = Papa.parse<string[]>(text, {
      header: false,
      skipEmptyLines: true,
    });
    const tracks: Track[] = [];
    for (const row of parsed.data) {
      const title = (row[0] || '').trim();
      if (!title) continue;
      const artist = (row[1] || '').trim().replace(/;\s*/g, ', ');
      tracks.push({
        id: makeTrackId('csv'),
        title,
        artist,
      });
    }
    return { tracks };
  }

  // Plain text lines: "Song Title - Artist" or just "Song Title"
  const tracks: Track[] = lines.map((line) => {
    const clean = line.replace(/^\d+[.)]\s*/, '').trim();
    const sepMatch = clean.split(/\s+[-–—]\s+/);
    if (sepMatch.length >= 2) {
      return {
        id: makeTrackId('txt'),
        title: sepMatch[0].trim(),
        artist: sepMatch.slice(1).join(' - ').trim(),
      };
    }
    return {
      id: makeTrackId('txt'),
      title: clean,
      artist: '',
    };
  });

  return { tracks: tracks.filter((t) => t.title.length > 0) };
}

/** Export tracks back out to a clean downloadable CSV */
export function exportTracksToCsv(tracks: Track[], filenameBase: string): void {
  const csv = Papa.unparse(
    tracks.map((t) => ({
      Title: t.title,
      Artist: t.artist,
    })),
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = filenameBase.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'playlist';
  a.download = `${safeName}-tracks.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
