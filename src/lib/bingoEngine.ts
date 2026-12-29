import type {
  BingoCell,
  CardDesignSettings,
  GameSession,
  GeneratedCard,
  Track,
  VerificationResult,
  WinPattern,
} from '../types/bingo';

/** FNV-1a 32-bit hash for reproducible string seeding */
function hashString(input: string): number {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Mulberry32 deterministic PRNG */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic Fisher-Yates shuffle */
export function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  const rand = mulberry32(hashString(seedStr));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Generate a human-readable reproducible deck seed like "K7MP-4R9X" */
export function generateSeed(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += SEED_ALPHABET[bytes[i] % SEED_ALPHABET.length];
    if (i === 3) out += '-';
  }
  return out;
}

/** Required track count per card based on whether center Free Space is active */
export function requiredTracksForCard(settings: Pick<CardDesignSettings, 'freeSpaceEnabled'>): number {
  return settings.freeSpaceEnabled ? 24 : 25;
}

/** Generate a single deterministic card for a given card index (0-based) */
export function generateSingleCard(
  tracks: Track[],
  deckSeed: string,
  settings: CardDesignSettings,
  cardIndex: number,
): GeneratedCard {
  const needed = requiredTracksForCard(settings);
  const shuffled = seededShuffle(tracks, `${deckSeed}::card::${cardIndex}`);

  // If fewer tracks than needed, pad remaining cells with null (empty placeholder)
  const picked: (Track | null)[] = [];
  for (let i = 0; i < needed; i++) {
    picked.push(shuffled[i] ?? null);
  }

  const cells: BingoCell[] = [];
  let pickCursor = 0;
  for (let idx = 0; idx < 25; idx++) {
    const row = Math.floor(idx / 5);
    const col = idx % 5;
    const isFreeSpace = settings.freeSpaceEnabled && idx === 12;
    cells.push({
      index: idx,
      row,
      col,
      isFreeSpace,
      track: isFreeSpace ? null : picked[pickCursor++] ?? null,
    });
  }

  return {
    cardNumber: settings.startNumber + cardIndex,
    cardIndex,
    seed: deckSeed,
    cells,
  };
}

/**
 * Generate the full deck of cards with duplicate-layout avoidance.
 * Always deterministic for the exact same (tracks, deckSeed, settings).
 */
export function generateDeck(
  tracks: Track[],
  deckSeed: string,
  settings: CardDesignSettings,
): GeneratedCard[] {
  const count = Math.max(1, Math.min(200, Math.round(settings.cardCount || 1)));
  const seenFingerprints = new Set<string>();
  const cards: GeneratedCard[] = [];

  for (let i = 0; i < count; i++) {
    let card = generateSingleCard(tracks, deckSeed, settings, i);
    let fingerprint = card.cells.map((c) => (c.isFreeSpace ? 'FREE' : c.track?.id ?? '_')).join('|');

    if (tracks.length >= requiredTracksForCard(settings) && seenFingerprints.has(fingerprint)) {
      for (let attempt = 1; attempt <= 6; attempt++) {
        const retryCard = generateSingleCard(
          tracks,
          `${deckSeed}::r${attempt}`,
          settings,
          i,
        );
        const retryFp = retryCard.cells
          .map((c) => (c.isFreeSpace ? 'FREE' : c.track?.id ?? '_'))
          .join('|');
        if (!seenFingerprints.has(retryFp)) {
          card = { ...retryCard, seed: deckSeed };
          fingerprint = retryFp;
          break;
        }
      }
    }

    seenFingerprints.add(fingerprint);
    cards.push(card);
  }

  return cards;
}

/** Deterministic Master Call Sheet order for the host */
export function generateCallOrder(tracks: Track[], callOrderSeed: string): Track[] {
  return seededShuffle(tracks, `${callOrderSeed}::call-order`);
}

interface PatternDef {
  label: string;
  indices: number[];
}

const LINE_PATTERNS: PatternDef[] = [
  { label: 'Row 1', indices: [0, 1, 2, 3, 4] },
  { label: 'Row 2', indices: [5, 6, 7, 8, 9] },
  { label: 'Row 3', indices: [10, 11, 12, 13, 14] },
  { label: 'Row 4', indices: [15, 16, 17, 18, 19] },
  { label: 'Row 5', indices: [20, 21, 22, 23, 24] },
  { label: 'Column 1', indices: [0, 5, 10, 15, 20] },
  { label: 'Column 2', indices: [1, 6, 11, 16, 21] },
  { label: 'Column 3', indices: [2, 7, 12, 17, 22] },
  { label: 'Column 4', indices: [3, 8, 13, 18, 23] },
  { label: 'Column 5', indices: [4, 9, 14, 19, 24] },
  { label: 'Diagonal (TL–BR)', indices: [0, 6, 12, 18, 24] },
  { label: 'Diagonal (TR–BL)', indices: [4, 8, 12, 16, 20] },
];

const FOUR_CORNERS_PATTERN: PatternDef = {
  label: 'Four Corners',
  indices: [0, 4, 20, 24],
};

const X_PATTERN: PatternDef = {
  label: 'X Pattern',
  indices: [0, 4, 6, 8, 12, 16, 18, 20, 24],
};

const FULL_HOUSE_PATTERN: PatternDef = {
  label: 'Blackout',
  indices: Array.from({ length: 25 }, (_, i) => i),
};

export const WIN_PATTERN_OPTIONS: { id: WinPattern; label: string; shortLabel: string }[] = [
  { id: 'line', label: 'Any Line (Row, Col, or Diagonal)', shortLabel: 'Any Line' },
  { id: 'two-lines', label: 'Any 2 Lines (Rows, Cols, or Diagonals)', shortLabel: 'Any 2 Lines' },
  { id: 'three-lines', label: 'Any 3 Lines (Rows, Cols, or Diagonals)', shortLabel: 'Any 3 Lines' },
  { id: 'four-lines', label: 'Any 4 Lines (Rows, Cols, or Diagonals)', shortLabel: 'Any 4 Lines' },
  { id: 'four-corners', label: 'Four Corners', shortLabel: 'Four Corners' },
  { id: 'x-pattern', label: 'X Pattern', shortLabel: 'X Pattern' },
  { id: 'full-house', label: 'Blackout (All 25 Squares, incl. Free Space)', shortLabel: 'Blackout' },
];

const MULTI_LINE_COUNTS: Partial<Record<WinPattern, number>> = {
  'two-lines': 2,
  'three-lines': 3,
  'four-lines': 4,
};

function isCellMatched(cell: BingoCell, calledSet: Set<string>): boolean {
  if (cell.isFreeSpace) return true;
  if (!cell.track) return false;
  return calledSet.has(cell.track.id);
}

/** Verify a generated card against called tracks for the active winning pattern */
export function verifyCard(
  card: GeneratedCard,
  calledTrackIds: string[],
  winPattern: WinPattern,
): VerificationResult {
  const calledSet = new Set(calledTrackIds);
  const trackCells = card.cells.filter((c) => !c.isFreeSpace && c.track !== null);
  const calledCountOnCard = trackCells.filter((c) => c.track && calledSet.has(c.track.id)).length;

  const requiredLines = MULTI_LINE_COUNTS[winPattern];
  if (requiredLines) {
    const evaluated = LINE_PATTERNS.map((pat) => {
      const missingIndices = pat.indices.filter((idx) => !isCellMatched(card.cells[idx], calledSet));
      return { pat, missingIndices };
    }).sort((a, b) => a.missingIndices.length - b.missingIndices.length);

    const completed = evaluated.filter((e) => e.missingIndices.length === 0);
    const winningIndicesSet = new Set<number>();
    completed.forEach((e) => e.pat.indices.forEach((idx) => winningIndicesSet.add(idx)));

    if (completed.length >= requiredLines) {
      const names = completed.map((e) => e.pat.label).join(', ');
      return {
        isWinner: true,
        winningPatternLabel: `${completed.length} Lines (${names})`,
        winningIndices: Array.from(winningIndicesSet),
        calledCountOnCard,
        totalTrackCells: trackCells.length,
        closestLine: {
          label: `${requiredLines} Lines`,
          matched: completed.length,
          total: requiredLines,
          missingIndices: [],
        },
      };
    }

    const remainingNeeded = evaluated.slice(completed.length, requiredLines);
    const neededIndices = new Set<number>();
    remainingNeeded.forEach((e) => e.missingIndices.forEach((idx) => neededIndices.add(idx)));

    return {
      isWinner: false,
      winningPatternLabel: null,
      winningIndices: Array.from(winningIndicesSet),
      calledCountOnCard,
      totalTrackCells: trackCells.length,
      closestLine: {
        label: `${requiredLines} Lines`,
        matched: completed.length,
        total: requiredLines,
        missingIndices: Array.from(neededIndices),
      },
    };
  }

  const candidates: PatternDef[] =
    winPattern === 'line'
      ? LINE_PATTERNS
      : winPattern === 'four-corners'
      ? [FOUR_CORNERS_PATTERN]
      : winPattern === 'x-pattern'
      ? [X_PATTERN]
      : [FULL_HOUSE_PATTERN];

  let winningPatternLabel: string | null = null;
  const winningIndicesSet = new Set<number>();
  let closestLine: VerificationResult['closestLine'] = null;

  for (const pat of candidates) {
    const missingIndices = pat.indices.filter((idx) => !isCellMatched(card.cells[idx], calledSet));
    const matched = pat.indices.length - missingIndices.length;

    if (missingIndices.length === 0) {
      if (!winningPatternLabel) {
        winningPatternLabel = pat.label;
      }
      pat.indices.forEach((idx) => winningIndicesSet.add(idx));
    }

    if (
      !closestLine ||
      missingIndices.length < closestLine.missingIndices.length ||
      (missingIndices.length === closestLine.missingIndices.length && matched > closestLine.matched)
    ) {
      closestLine = {
        label: pat.label,
        matched,
        total: pat.indices.length,
        missingIndices,
      };
    }
  }

  return {
    isWinner: winningPatternLabel !== null,
    winningPatternLabel,
    winningIndices: Array.from(winningIndicesSet),
    calledCountOnCard,
    totalTrackCells: trackCells.length,
    closestLine,
  };
}

/** Clean track ID creator */
export function makeTrackId(prefix = 'trk'): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

/** Deduplicate tracks by normalized title + artist */
export function dedupeTracks(tracks: Track[]): { unique: Track[]; removedCount: number } {
  const seen = new Set<string>();
  const unique: Track[] = [];
  for (const t of tracks) {
    const key = `${t.title.trim().toLowerCase()}::${t.artist.trim().toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(t);
    }
  }
  return { unique, removedCount: tracks.length - unique.length };
}

/** Create default card design settings */
export function createDefaultSettings(cardTitle = 'Music Bingo'): CardDesignSettings {
  return {
    cardTitle,
    cardSubtitle: 'Listen, mark each track, and call Bingo!',
    cardCount: 50,
    startNumber: 1,
    layout: '2-up',
    orientation: 'portrait',
    paperSize: 'letter',
    showArtist: true,
    freeSpaceEnabled: true,
    freeSpaceLabel: 'FREE SPACE',
    freeSpaceSublabel: 'Bonus Track',
    freeSpaceIcon: 'disc',
    theme: 'emerald',
    showCardNumber: true,
    showSeedFooter: true,
    showColumnHeaders: true,
    columnHeaderText: 'BINGO',
  };
}

/** Build a new blank game session */
export function createBlankSession(name = 'New Game Session'): GameSession {
  const now = new Date().toISOString();
  const deckSeed = generateSeed();
  return {
    id: makeTrackId('ses'),
    name,
    description: '',
    deckSeed,
    callOrderSeed: generateSeed(),
    tracks: [],
    settings: createDefaultSettings(name),
    calledTrackIds: [],
    winPattern: 'line',
    createdAt: now,
    updatedAt: now,
  };
}

/** Duplicate (copy) an existing session with fresh ID and fresh timestamps */
export function duplicateSession(source: GameSession): GameSession {
  const now = new Date().toISOString();
  return {
    ...source,
    id: makeTrackId('ses'),
    name: `${source.name} (Copy)`,
    tracks: source.tracks.map((t) => ({ ...t })),
    settings: { ...source.settings },
    calledTrackIds: [],
    createdAt: now,
    updatedAt: now,
  };
}
