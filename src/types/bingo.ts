export interface Track {
  id: string;
  title: string;
  artist: string;
  durationMs?: number;
  spotifyUri?: string;
}

export type PrintLayout = '1-up' | '2-up';
export type PrintOrientation = 'portrait' | 'landscape';
export type PaperSize = 'letter' | 'a4';
export type CardThemeId = 'emerald' | 'ink' | 'navy' | 'burgundy' | 'slate';
export type FreeSpaceIcon = 'disc' | 'star' | 'music' | 'none';
export type WinPattern =
  | 'line'
  | 'two-lines'
  | 'three-lines'
  | 'four-lines'
  | 'four-corners'
  | 'x-pattern'
  | 'full-house';

export interface CardDesignSettings {
  cardTitle: string;
  cardSubtitle: string;
  cardCount: number; // 1–200
  startNumber: number; // e.g. 1 or 101
  layout: PrintLayout;
  orientation: PrintOrientation;
  paperSize: PaperSize;
  showArtist: boolean;
  freeSpaceEnabled: boolean;
  freeSpaceLabel: string;
  freeSpaceSublabel: string;
  freeSpaceIcon: FreeSpaceIcon;
  theme: CardThemeId;
  showCardNumber: boolean;
  showSeedFooter: boolean;
  showColumnHeaders: boolean;
  columnHeaderText: string; // e.g. "BINGO" or "MUSIC"
}

export interface GameSession {
  id: string;
  name: string;
  description: string;
  sourceLabel?: string;
  spotifyPlaylistUrl?: string;
  deckSeed: string;
  callOrderSeed: string;
  tracks: Track[];
  settings: CardDesignSettings;
  calledTrackIds: string[];
  winPattern: WinPattern;
  createdAt: string;
  updatedAt: string;
}

export interface BingoCell {
  index: number; // 0–24
  row: number; // 0–4
  col: number; // 0–4
  isFreeSpace: boolean;
  track: Track | null;
}

export interface GeneratedCard {
  cardNumber: number;
  cardIndex: number; // 0-based
  seed: string;
  cells: BingoCell[]; // length 25
}

export interface VerificationResult {
  isWinner: boolean;
  winningPatternLabel: string | null;
  winningIndices: number[];
  calledCountOnCard: number;
  totalTrackCells: number;
  closestLine: {
    label: string;
    matched: number;
    total: number;
    missingIndices: number[];
  } | null;
}

export type WorkspaceTab = 'playlist' | 'design' | 'live';
