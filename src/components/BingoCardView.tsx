import React from 'react';
import { Check, Disc3, Music2, Star } from 'lucide-react';
import type { CardDesignSettings, GeneratedCard } from '../types/bingo';
import { CARD_THEMES } from '../lib/themes';

interface BingoCardViewProps {
  card: GeneratedCard;
  settings: CardDesignSettings;
  /** Optional set of called track IDs for Live Winner Verifier mode */
  calledTrackIds?: Set<string>;
  /** Optional winning cell indices (0–24) to highlight */
  winningIndices?: Set<number>;
  /** Compact mode for 2-Up side-by-side preview */
  compact?: boolean;
  /** Short stacked mode for 2-Up portrait preview */
  short?: boolean;
}

function getColumns(raw: string): string[] {
  const cleaned = (raw || 'BINGO').toUpperCase().replace(/\s+/g, '');
  const letters = cleaned.slice(0, 5).split('');
  while (letters.length < 5) letters.push('');
  return letters;
}

export const BingoCardView: React.FC<BingoCardViewProps> = ({
  card,
  settings,
  calledTrackIds,
  winningIndices,
  compact = false,
  short = false,
}) => {
  const theme = CARD_THEMES[settings.theme] || CARD_THEMES.emerald;
  const cols = getColumns(settings.columnHeaderText);
  const padDigits = Math.max(2, String(settings.startNumber + settings.cardCount - 1).length);
  const formattedNumber = String(card.cardNumber).padStart(padDigits, '0');
  const isVerifierMode = Boolean(calledTrackIds);
  const dense = compact || short;

  const renderFreeIcon = () => {
    const iconClass = short ? 'w-3.5 h-3.5' : compact ? 'w-4 h-4' : 'w-6 h-6';
    if (settings.freeSpaceIcon === 'disc') {
      return <Disc3 className={iconClass} style={{ color: theme.primary }} />;
    }
    if (settings.freeSpaceIcon === 'star') {
      return <Star className={iconClass} style={{ color: theme.primary, fill: theme.primary }} />;
    }
    if (settings.freeSpaceIcon === 'music') {
      return <Music2 className={iconClass} style={{ color: theme.primary }} />;
    }
    return null;
  };

  return (
    <div
      className={`flex flex-col bg-white border border-zinc-200 rounded-md h-full select-none min-h-0 ${
        short ? 'p-2' : compact ? 'p-2.5' : 'p-4'
      }`}
    >
      {/* Header Banner */}
      <div
        className={`rounded-sm text-center shrink-0 ${
          short ? 'px-2 py-1' : compact ? 'px-2 py-2' : 'px-3 py-3'
        }`}
        style={{ backgroundColor: theme.primary, color: theme.textOnPrimary }}
      >
        <div
          className={`font-display font-bold tracking-tight leading-tight truncate ${
            short ? 'text-xs' : compact ? 'text-sm' : 'text-xl'
          }`}
        >
          {settings.cardTitle || 'Music Bingo'}
        </div>
        {settings.cardSubtitle && (
          <div
            className={`opacity-90 truncate ${
              short ? 'text-[8px] leading-tight' : compact ? 'text-[9px] mt-0.5' : 'text-xs mt-1'
            }`}
          >
            {settings.cardSubtitle}
          </div>
        )}
      </div>

      {/* Column Letters */}
      {settings.showColumnHeaders && (
        <div
          className={`grid grid-cols-5 shrink-0 ${
            short ? 'mt-0.5 mb-0' : compact ? 'mt-1.5 mb-0.5' : 'mt-2.5 mb-1'
          }`}
        >
          {cols.map((letter, i) => (
            <div
              key={i}
              className={`font-display font-bold text-center tracking-wider ${
                short ? 'text-[10px]' : compact ? 'text-xs' : 'text-lg'
              }`}
              style={{ color: theme.primary }}
            >
              {letter}
            </div>
          ))}
        </div>
      )}

      {/* 5x5 Song Grid */}
      <div
        className={`grid grid-cols-5 grid-rows-5 flex-1 min-h-0 ${
          !settings.showColumnHeaders ? (compact ? 'mt-2' : 'mt-3') : ''
        }`}
        style={{
          border: `2px solid ${theme.primary}`,
        }}
      >
        {card.cells.map((cell) => {
          const isCalled =
            isVerifierMode && !cell.isFreeSpace && cell.track
              ? calledTrackIds!.has(cell.track.id)
              : false;
          const isWinning = winningIndices?.has(cell.index) ?? false;
          const isChecker = (cell.row + cell.col) % 2 === 1;

          let bgColor = isChecker ? '#fafaf9' : '#ffffff';
          if (cell.isFreeSpace) bgColor = theme.softTint;
          if (isVerifierMode && isCalled) bgColor = '#dcfce7';
          if (isVerifierMode && isWinning) bgColor = '#bbf7d0';

          return (
            <div
              key={cell.index}
              className={`relative flex flex-col items-center justify-center text-center overflow-hidden border border-zinc-300/80 ${
                short ? 'p-0.5' : dense ? 'p-1' : 'p-1.5'
              }`}
              style={{ backgroundColor: bgColor }}
            >
              {/* Small check marker in verifier mode */}
              {isVerifierMode && (isCalled || cell.isFreeSpace) && (
                <span
                  aria-label="Marked"
                  className={`absolute top-0.5 right-0.5 rounded-full flex items-center justify-center ${
                    isWinning ? 'bg-emerald-700 text-white' : 'bg-emerald-600/90 text-white'
                  } ${dense ? 'w-3 h-3' : 'w-4 h-4'}`}
                >
                  <Check className={dense ? 'w-2 h-2 stroke-[3]' : 'w-2.5 h-2.5 stroke-[3]'} />
                </span>
              )}

              {cell.isFreeSpace ? (
                <div className="flex flex-col items-center justify-center gap-0.5 leading-tight">
                  {renderFreeIcon()}
                  <span
                    className={`font-bold uppercase tracking-tight leading-none ${
                      dense ? 'text-[7px]' : 'text-[10px]'
                    }`}
                    style={{ color: theme.primary }}
                  >
                    {settings.freeSpaceLabel || 'FREE SPACE'}
                  </span>
                  {settings.freeSpaceSublabel && (
                    <span
                      className={`text-zinc-600 leading-tight truncate max-w-full ${
                        dense ? 'text-[6px]' : 'text-[9px]'
                      }`}
                    >
                      {settings.freeSpaceSublabel}
                    </span>
                  )}
                </div>
              ) : cell.track ? (
                <div className="flex flex-col items-center justify-center w-full leading-tight px-0.5">
                  <span
                    className={`font-semibold text-zinc-900 break-words ${
                      short
                        ? 'text-[7.5px] sm:text-[8.5px] leading-[1.12] line-clamp-2'
                        : compact
                        ? 'text-[7.5px] sm:text-[8.5px] leading-[1.15] line-clamp-3'
                        : 'text-[10px] sm:text-[11px] leading-[1.2] line-clamp-3'
                    }`}
                  >
                    {cell.track.title}
                  </span>
                  {settings.showArtist && cell.track.artist && (
                    <span
                      className={`text-zinc-500 break-words mt-0.5 ${
                        short
                          ? 'text-[6.5px] leading-[1.08] line-clamp-1'
                          : compact
                          ? 'text-[6.5px] leading-[1.1] line-clamp-2'
                          : 'text-[9px] leading-[1.15] line-clamp-2'
                      }`}
                    >
                      {cell.track.artist}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-[8px] text-zinc-300">—</span>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Metadata */}
      {(settings.showCardNumber || settings.showSeedFooter) && (
        <div
          className={`flex items-center justify-between font-mono-tabular text-zinc-500 shrink-0 ${
            short ? 'mt-1 text-[7.5px]' : dense ? 'mt-1.5 text-[8px]' : 'mt-2 text-[10px]'
          }`}
        >
          <span>{settings.showCardNumber ? `Card #${formattedNumber}` : ''}</span>
          <span>{settings.showSeedFooter ? `Seed ${card.seed}` : ''}</span>
        </div>
      )}
    </div>
  );
};
