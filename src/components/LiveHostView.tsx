import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileDown,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { GameSession, WinPattern } from '../types/bingo';
import {
  WIN_PATTERN_OPTIONS,
  generateCallOrder,
  generateDeck,
  generateSeed,
  verifyCard,
} from '../lib/bingoEngine';
import { exportCallSheetPdf } from '../lib/pdfExport';
import { BingoCardView } from './BingoCardView';
import { ConfirmDialog } from './ConfirmDialog';

interface LiveHostViewProps {
  session: GameSession;
  onUpdateSession: (updater: (prev: GameSession) => GameSession) => void;
}

type CallFilter = 'all' | 'uncalled' | 'called';

export const LiveHostView: React.FC<LiveHostViewProps> = ({
  session,
  onUpdateSession,
}) => {
  const { tracks, callOrderSeed, calledTrackIds, settings, deckSeed, winPattern } = session;
  const [filter, setFilter] = useState<CallFilter>('all');
  const [search, setSearch] = useState('');
  const [verifyCardNum, setVerifyCardNum] = useState(settings.startNumber);
  const [cardInput, setCardInput] = useState(String(settings.startNumber));
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const orderedTracks = useMemo(
    () => generateCallOrder(tracks, callOrderSeed),
    [tracks, callOrderSeed],
  );

  const calledSet = useMemo(() => new Set(calledTrackIds), [calledTrackIds]);

  const deck = useMemo(
    () => generateDeck(tracks, deckSeed, settings),
    [tracks, deckSeed, settings],
  );

  const minCardNum = settings.startNumber;
  const maxCardNum = settings.startNumber + deck.length - 1;
  const clampedCardNum = Math.max(minCardNum, Math.min(maxCardNum, verifyCardNum));
  const selectedCard = deck[clampedCardNum - minCardNum] || deck[0];

  // Reset input when switching sessions or if deck bounds change outside current number
  useEffect(() => {
    setVerifyCardNum(settings.startNumber);
    setCardInput(String(settings.startNumber));
  }, [session.id, settings.startNumber]);

  const setActiveCard = (nextNum: number) => {
    const clamped = Math.max(minCardNum, Math.min(maxCardNum, nextNum));
    setVerifyCardNum(clamped);
    setCardInput(String(clamped));
  };

  const verification = useMemo(() => {
    if (!selectedCard) return null;
    return verifyCard(selectedCard, calledTrackIds, winPattern);
  }, [selectedCard, calledTrackIds, winPattern]);

  const winningIndicesSet = useMemo(
    () => new Set(verification?.winningIndices ?? []),
    [verification],
  );

  const lastCalledTrack = useMemo(() => {
    if (calledTrackIds.length === 0) return null;
    const lastId = calledTrackIds[calledTrackIds.length - 1];
    return tracks.find((t) => t.id === lastId) ?? null;
  }, [calledTrackIds, tracks]);

  const nextUncalledTrack = useMemo(
    () => orderedTracks.find((t) => !calledSet.has(t.id)) ?? null,
    [orderedTracks, calledSet],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderedTracks
      .map((track, idx) => ({ track, callNum: idx + 1, isCalled: calledSet.has(track.id) }))
      .filter(({ track, isCalled }) => {
        if (filter === 'called' && !isCalled) return false;
        if (filter === 'uncalled' && isCalled) return false;
        if (q && !track.title.toLowerCase().includes(q) && !track.artist.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
  }, [orderedTracks, calledSet, filter, search]);

  const toggleCalled = (trackId: string) => {
    onUpdateSession((prev) => {
      const exists = prev.calledTrackIds.includes(trackId);
      const nextCalled = exists
        ? prev.calledTrackIds.filter((id) => id !== trackId)
        : [...prev.calledTrackIds, trackId];
      return {
        ...prev,
        calledTrackIds: nextCalled,
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const handleCallNext = () => {
    if (!nextUncalledTrack) return;
    toggleCalled(nextUncalledTrack.id);
  };

  const handleReshuffleCallOrder = () => {
    onUpdateSession((prev) => ({
      ...prev,
      callOrderSeed: generateSeed(),
      updatedAt: new Date().toISOString(),
    }));
  };

  const progressPct = tracks.length > 0 ? Math.round((calledTrackIds.length / tracks.length) * 100) : 0;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_440px] gap-6 items-start">
        {/* Left: Live Master Call Sheet */}
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="p-5 border-b border-zinc-200 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">Master Call Sheet</h2>
                <p className="mt-0.5 text-xs text-zinc-500 font-mono-tabular">
                  {calledTrackIds.length} of {tracks.length} called ({progressPct}%) · Call Seed {callOrderSeed}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!nextUncalledTrack}
                  onClick={handleCallNext}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Call Next Track
                </button>
                <button
                  type="button"
                  onClick={handleReshuffleCallOrder}
                  title="Shuffle call sheet order without changing printed cards"
                  className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Shuffle Order
                </button>
                <button
                  type="button"
                  disabled={tracks.length === 0}
                  onClick={() => exportCallSheetPdf(session, true)}
                  className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  disabled={calledTrackIds.length === 0}
                  onClick={() => setShowResetConfirm(true)}
                  className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-red-50 hover:text-red-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
              <div
                className="h-full bg-emerald-700 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Now Playing / Last Called highlight */}
            {lastCalledTrack && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50/80 border border-emerald-200/80 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-emerald-800">Most recently called</div>
                  <div className="text-sm font-semibold text-zinc-900 truncate">
                    {lastCalledTrack.title}
                    {lastCalledTrack.artist && (
                      <span className="font-normal text-zinc-600"> — {lastCalledTrack.artist}</span>
                    )}
                  </div>
                </div>
                {nextUncalledTrack && (
                  <div className="text-right text-xs text-zinc-600 hidden sm:block">
                    <div className="text-[11px] text-zinc-500">Up next</div>
                    <div className="font-medium text-zinc-800 truncate max-w-[200px]">
                      {nextUncalledTrack.title}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Filter & search controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-100">
                {(
                  [
                    ['all', `All (${tracks.length})`],
                    ['uncalled', `Uncalled (${tracks.length - calledTrackIds.length})`],
                    ['called', `Called (${calledTrackIds.length})`],
                  ] as Array<[CallFilter, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      filter === id
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find song to mark…"
                  className="w-48 rounded-md border border-zinc-200 bg-zinc-50 pl-8 pr-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white"
                />
              </div>
            </div>
          </div>

          {/* Checklist Rows */}
          {tracks.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-zinc-500">
              Add tracks in Playlist &amp; Tracks to start running your live game.
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-zinc-500">
              No tracks match the current filter.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 max-h-[560px] overflow-y-auto thin-scroll">
              {filteredRows.map(({ track, callNum, isCalled }) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => toggleCalled(track.id)}
                  className={`w-full flex items-center gap-3 px-5 py-2.5 text-left transition-colors cursor-pointer ${
                    isCalled ? 'bg-emerald-50/50 hover:bg-emerald-50/80' : 'hover:bg-zinc-50'
                  }`}
                >
                  <span className="w-7 text-xs font-mono-tabular text-zinc-400 shrink-0 text-right">
                    {callNum}
                  </span>
                  <span
                    className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      isCalled
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'border-zinc-300 bg-white'
                    }`}
                  >
                    {isCalled && <Check className="w-3.5 h-3.5 stroke-[2.8]" />}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-sm font-medium truncate ${
                        isCalled ? 'text-emerald-950' : 'text-zinc-900'
                      }`}
                    >
                      {track.title}
                    </div>
                    {track.artist && (
                      <div className="text-xs text-zinc-500 truncate">{track.artist}</div>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-zinc-400 shrink-0">
                    {isCalled ? 'Called' : ''}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Right: Live Winner Verifier */}
        <aside className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 sticky top-20">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">Winner Verifier</h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Enter a player&apos;s card number to verify Bingo against called tracks using seed{' '}
              <span className="font-mono-tabular font-semibold text-zinc-700">{deckSeed}</span>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="verify-card-num" className="block text-xs font-medium text-zinc-700">
                Card Number ({minCardNum}–{maxCardNum})
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={clampedCardNum <= minCardNum}
                  onClick={() => setActiveCard(clampedCardNum - 1)}
                  aria-label="Previous card"
                  className="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  id="verify-card-num"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  value={cardInput}
                  placeholder={String(minCardNum)}
                  aria-label={`Card number between ${minCardNum} and ${maxCardNum}`}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '');
                    setCardInput(digitsOnly);
                    if (digitsOnly) {
                      const n = Number.parseInt(digitsOnly, 10);
                      if (!Number.isNaN(n) && n >= minCardNum && n <= maxCardNum) {
                        setVerifyCardNum(n);
                      }
                    }
                  }}
                  onBlur={() => {
                    const n = Number.parseInt(cardInput, 10);
                    setActiveCard(Number.isNaN(n) ? clampedCardNum : n);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const n = Number.parseInt(cardInput, 10);
                      setActiveCard(Number.isNaN(n) ? clampedCardNum : n);
                      e.currentTarget.blur();
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setActiveCard(clampedCardNum + 1);
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setActiveCard(clampedCardNum - 1);
                    }
                  }}
                  className="flex-1 min-w-0 rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-sm font-mono-tabular font-semibold text-center text-zinc-900"
                />
                <button
                  type="button"
                  disabled={clampedCardNum >= maxCardNum}
                  onClick={() => setActiveCard(clampedCardNum + 1)}
                  aria-label="Next card"
                  className="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="win-pattern" className="block text-xs font-medium text-zinc-700">
                Winning Pattern
              </label>
              <select
                id="win-pattern"
                value={winPattern}
                onChange={(e) =>
                  onUpdateSession((prev) => ({
                    ...prev,
                    winPattern: e.target.value as WinPattern,
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-2 text-xs font-medium text-zinc-900 cursor-pointer"
              >
                {WIN_PATTERN_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.shortLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Instant Accessible Verdict */}
          {verification && selectedCard && (
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs leading-relaxed ${
                verification.isWinner
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-800'
              }`}
            >
              {verification.isWinner ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                {verification.isWinner ? (
                  <>
                    <div className="font-semibold text-emerald-900">
                      Valid Bingo on Card #{selectedCard.cardNumber} — {verification.winningPatternLabel}
                    </div>
                    <div className="text-emerald-800 mt-0.5 font-mono-tabular">
                      {verification.calledCountOnCard} / {verification.totalTrackCells} song squares matched
                    </div>
                  </>
                ) : (
                  <>
                    <div className="font-semibold text-zinc-900">
                      Not a winning card yet
                    </div>
                    {verification.closestLine && (
                      <div className="text-zinc-600 mt-0.5">
                        Closest: <strong className="text-zinc-800">{verification.closestLine.label}</strong> ({verification.closestLine.matched}/{verification.closestLine.total})
                        {verification.closestLine.missingIndices.length === 1 && (() => {
                          const miss = selectedCard.cells[verification.closestLine!.missingIndices[0]]?.track;
                          return miss ? ` — needs “${miss.title}”` : '';
                        })()}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Rendered Card with Called & Winning Squares */}
          {selectedCard && (
            <div className="aspect-[8.5/10]">
              <BingoCardView
                card={selectedCard}
                settings={settings}
                calledTrackIds={calledSet}
                winningIndices={winningIndicesSet}
                compact
              />
            </div>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={showResetConfirm}
        title="Reset called tracks?"
        description={`This clears all ${calledTrackIds.length} called marks for "${session.name}" so you can run a fresh round with the same printed cards.`}
        confirmLabel="Reset Game"
        danger
        onConfirm={() => {
          onUpdateSession((prev) => ({
            ...prev,
            calledTrackIds: [],
            updatedAt: new Date().toISOString(),
          }));
          setShowResetConfirm(false);
        }}
        onCancel={() => setShowResetConfirm(false)}
      />
    </div>
  );
};
