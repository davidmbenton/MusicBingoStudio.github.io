import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileDown,
  Loader2,
  RefreshCw,
  Scissors,
} from 'lucide-react';
import type {
  CardDesignSettings,
  FreeSpaceIcon,
  GameSession,
  PaperSize,
  PrintLayout,
  PrintOrientation,
} from '../types/bingo';
import { generateDeck, generateSeed, requiredTracksForCard } from '../lib/bingoEngine';
import { exportCallSheetPdf, exportCardsPdf } from '../lib/pdfExport';
import { THEME_LIST } from '../lib/themes';
import { BingoCardView } from './BingoCardView';

interface DesignPrintViewProps {
  session: GameSession;
  onUpdateSession: (updater: (prev: GameSession) => GameSession) => void;
}

export const DesignPrintView: React.FC<DesignPrintViewProps> = ({
  session,
  onUpdateSession,
}) => {
  const { settings, tracks, deckSeed } = session;
  const [sheetIndex, setSheetIndex] = useState(0);
  const [includeAlphaIndex, setIncludeAlphaIndex] = useState(true);
  const [copiedSeed, setCopiedSeed] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const cards = useMemo(
    () => generateDeck(tracks, deckSeed, settings),
    [tracks, deckSeed, settings],
  );

  const cardsPerSheet = settings.layout === '2-up' ? 2 : 1;
  const totalSheets = Math.max(1, Math.ceil(cards.length / cardsPerSheet));
  const safeSheetIndex = Math.min(sheetIndex, totalSheets - 1);
  const firstCardIdx = safeSheetIndex * cardsPerSheet;
  const sheetCards = cards.slice(firstCardIdx, firstCardIdx + cardsPerSheet);

  const minNeeded = requiredTracksForCard(settings);
  const hasEnough = tracks.length >= minNeeded;

  const updateSettings = (patch: Partial<CardDesignSettings>) => {
    onUpdateSession((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleReshuffleSeed = () => {
    const nextSeed = generateSeed();
    onUpdateSession((prev) => ({
      ...prev,
      deckSeed: nextSeed,
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleCopySeed = async () => {
    try {
      await navigator.clipboard.writeText(deckSeed);
      setCopiedSeed(true);
      window.setTimeout(() => setCopiedSeed(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleExportCardsPdf = async () => {
    setExportError(null);
    setExportProgress({ percent: 2, label: 'Preparing vector PDF…' });
    try {
      await exportCardsPdf(session, (percent, label) => {
        setExportProgress({ percent, label });
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      window.setTimeout(() => setExportProgress(null), 500);
    }
  };

  const handleExportCallSheet = () => {
    setExportError(null);
    try {
      exportCallSheetPdf(session, includeAlphaIndex);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Call sheet PDF export failed.');
    }
  };

  const handleJumpCard = (value: string) => {
    const num = Number.parseInt(value, 10);
    if (Number.isNaN(num)) return;
    const cardIdx = Math.max(0, Math.min(cards.length - 1, num - settings.startNumber));
    setSheetIndex(Math.floor(cardIdx / cardsPerSheet));
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-6 items-start">
        {/* Left Controls Column */}
        <aside className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
          {/* Print Quantity & Layout */}
          <div className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-zinc-900">Print Setup</h2>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="card-count" className="font-medium text-zinc-700">
                  Card Count
                </label>
                <span className="font-mono-tabular text-zinc-500">
                  {totalSheets} sheet{totalSheets === 1 ? '' : 's'} ({settings.layout === '2-up' ? '2-Up' : '1-Up'} · {(settings.orientation ?? 'portrait') === 'landscape' ? 'Landscape' : 'Portrait'})
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  id="card-count"
                  type="range"
                  min={1}
                  max={200}
                  value={settings.cardCount}
                  onChange={(e) => {
                    const next = Math.max(1, Math.min(200, Number(e.target.value) || 1));
                    updateSettings({ cardCount: next });
                  }}
                  className="flex-1 accent-emerald-700 cursor-pointer"
                />
                <input
                  type="number"
                  min={1}
                  max={200}
                  aria-label="Card count number"
                  value={settings.cardCount}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(parsed)) {
                      updateSettings({ cardCount: Math.max(1, Math.min(200, parsed)) });
                    }
                  }}
                  className="w-16 rounded-md border border-zinc-200 px-2 py-1 text-xs font-mono-tabular text-center text-zinc-900"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-700">Print Format</span>
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-zinc-100">
                {(['1-up', '2-up'] as PrintLayout[]).map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    onClick={() => {
                      updateSettings({ layout });
                      setSheetIndex(0);
                    }}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      settings.layout === layout
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {layout === '1-up' ? '1-Up (1 per sheet)' : '2-Up + Cut Line'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-700">Orientation</span>
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-zinc-100">
                {(['portrait', 'landscape'] as PrintOrientation[]).map((orientation) => {
                  const active = (settings.orientation ?? 'portrait') === orientation;
                  return (
                    <button
                      key={orientation}
                      type="button"
                      onClick={() => updateSettings({ orientation })}
                      className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {orientation === 'portrait' ? 'Portrait' : 'Landscape'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="paper-size" className="block text-xs font-medium text-zinc-700">
                  Paper Size
                </label>
                <select
                  id="paper-size"
                  value={settings.paperSize}
                  onChange={(e) => updateSettings({ paperSize: e.target.value as PaperSize })}
                  className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 cursor-pointer"
                >
                  <option value="letter">US Letter</option>
                  <option value="a4">A4</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="start-number" className="block text-xs font-medium text-zinc-700">
                  Start Card #
                </label>
                <input
                  id="start-number"
                  type="number"
                  min={1}
                  max={9999}
                  value={settings.startNumber}
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(n) && n >= 1) updateSettings({ startNumber: n });
                  }}
                  className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-mono-tabular text-zinc-900"
                />
              </div>
            </div>
          </div>

          {/* Deck Seed */}
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <label htmlFor="deck-seed" className="text-sm font-semibold text-zinc-900">
                Deck Seed
              </label>
              <button
                type="button"
                onClick={handleReshuffleSeed}
                className="flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Reshuffle
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                id="deck-seed"
                type="text"
                value={deckSeed}
                onChange={(e) =>
                  onUpdateSession((prev) => ({
                    ...prev,
                    deckSeed: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16),
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="flex-1 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-mono-tabular font-semibold text-zinc-900 uppercase"
              />
              <button
                type="button"
                onClick={handleCopySeed}
                aria-label="Copy deck seed"
                className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                {copiedSeed ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              The same seed and tracklist always reproduce the exact same printed cards for live winner verification.
            </p>
          </div>

          {/* Card Content & Free Space */}
          <div className="p-5 space-y-3.5">
            <h2 className="text-sm font-semibold text-zinc-900">Card Design</h2>

            <div className="space-y-1">
              <label htmlFor="card-title" className="block text-xs font-medium text-zinc-700">
                Card Header Title
              </label>
              <input
                id="card-title"
                type="text"
                value={settings.cardTitle}
                onChange={(e) => updateSettings({ cardTitle: e.target.value })}
                className="w-full rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="card-subtitle" className="block text-xs font-medium text-zinc-700">
                Subtitle (optional)
              </label>
              <input
                id="card-subtitle"
                type="text"
                value={settings.cardSubtitle}
                onChange={(e) => updateSettings({ cardSubtitle: e.target.value })}
                className="w-full rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900"
              />
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <label className="flex items-center justify-between text-xs text-zinc-700 cursor-pointer">
                <span>Include artist names on squares</span>
                <input
                  type="checkbox"
                  checked={settings.showArtist}
                  onChange={(e) => updateSettings({ showArtist: e.target.checked })}
                  className="rounded accent-emerald-700 w-4 h-4 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-zinc-700 cursor-pointer">
                <span>Show card numbers</span>
                <input
                  type="checkbox"
                  checked={settings.showCardNumber}
                  onChange={(e) => updateSettings({ showCardNumber: e.target.checked })}
                  className="rounded accent-emerald-700 w-4 h-4 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-zinc-700 cursor-pointer">
                <span>Print deck seed in footer</span>
                <input
                  type="checkbox"
                  checked={settings.showSeedFooter}
                  onChange={(e) => updateSettings({ showSeedFooter: e.target.checked })}
                  className="rounded accent-emerald-700 w-4 h-4 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-zinc-700 cursor-pointer">
                <span>Show column letters (5 chars)</span>
                <input
                  type="checkbox"
                  checked={settings.showColumnHeaders}
                  onChange={(e) => updateSettings({ showColumnHeaders: e.target.checked })}
                  className="rounded accent-emerald-700 w-4 h-4 cursor-pointer"
                />
              </label>
              {settings.showColumnHeaders && (
                <input
                  type="text"
                  maxLength={5}
                  value={settings.columnHeaderText}
                  onChange={(e) =>
                    updateSettings({ columnHeaderText: e.target.value.toUpperCase() })
                  }
                  placeholder="BINGO"
                  aria-label="Column header letters"
                  className="w-full rounded-md border border-zinc-200 px-3 py-1 text-xs font-mono-tabular tracking-widest uppercase text-zinc-900"
                />
              )}
            </div>

            {/* Free Space */}
            <div className="pt-3 border-t border-zinc-100 space-y-2.5">
              <label className="flex items-center justify-between text-xs font-semibold text-zinc-900 cursor-pointer">
                <span>Center Free Space</span>
                <input
                  type="checkbox"
                  checked={settings.freeSpaceEnabled}
                  onChange={(e) => updateSettings({ freeSpaceEnabled: e.target.checked })}
                  className="rounded accent-emerald-700 w-4 h-4 cursor-pointer"
                />
              </label>

              {settings.freeSpaceEnabled && (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={settings.freeSpaceLabel}
                    onChange={(e) => updateSettings({ freeSpaceLabel: e.target.value })}
                    placeholder="FREE SPACE"
                    aria-label="Free space label"
                    className="w-full rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-900"
                  />
                  <input
                    type="text"
                    value={settings.freeSpaceSublabel}
                    onChange={(e) => updateSettings({ freeSpaceSublabel: e.target.value })}
                    placeholder="Subtitle (optional)"
                    aria-label="Free space sublabel"
                    className="w-full rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-900"
                  />
                  <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-zinc-100">
                    {(
                      [
                        ['disc', 'Vinyl'],
                        ['star', 'Star'],
                        ['music', 'Note'],
                        ['none', 'Text'],
                      ] as Array<[FreeSpaceIcon, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateSettings({ freeSpaceIcon: id })}
                        className={`rounded-md py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          settings.freeSpaceIcon === id
                            ? 'bg-white text-zinc-900 shadow-xs'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Print Theme */}
            <div className="pt-3 border-t border-zinc-100 space-y-2">
              <span className="block text-xs font-medium text-zinc-700">Ink Theme</span>
              <div className="flex items-center gap-2">
                {THEME_LIST.map((t) => {
                  const active = settings.theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      title={t.label}
                      aria-label={t.label}
                      onClick={() => updateSettings({ theme: t.id })}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                        active ? 'ring-2 ring-offset-2 ring-zinc-900 scale-105' : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: t.primary }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Export Actions */}
          <div className="p-5 space-y-2.5 bg-zinc-50/70 rounded-b-xl">
            <button
              type="button"
              disabled={tracks.length === 0 || exportProgress !== null}
              onClick={handleExportCardsPdf}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {exportProgress ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {exportProgress.label}
                </>
              ) : (
                <>
                  <FileDown className="w-4 h-4" />
                  Export Cards PDF ({settings.cardCount})
                </>
              )}
            </button>

            {exportProgress && (
              <div className="h-1.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                <div
                  className="h-full bg-emerald-700 transition-all duration-150"
                  style={{ width: `${exportProgress.percent}%` }}
                />
              </div>
            )}

            <button
              type="button"
              disabled={tracks.length === 0}
              onClick={handleExportCallSheet}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              Export Master Call Sheet PDF
            </button>

            <label className="flex items-center gap-2 text-[11px] text-zinc-600 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={includeAlphaIndex}
                onChange={(e) => setIncludeAlphaIndex(e.target.checked)}
                className="rounded accent-emerald-700 cursor-pointer"
              />
              Include alphabetical lookup index in call sheet
            </label>

            {exportError && (
              <p role="alert" className="text-xs text-red-700">
                {exportError}
              </p>
            )}
          </div>
        </aside>

        {/* Right Live Paper Sheet Preview */}
        <section className="space-y-4">
          {/* Preview Pagination Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-zinc-600 font-mono-tabular">
              <span className="font-semibold text-zinc-900">
                Sheet {safeSheetIndex + 1} of {totalSheets}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {sheetCards.length === 2
                  ? `Cards #${sheetCards[0].cardNumber}–#${sheetCards[1].cardNumber}`
                  : `Card #${sheetCards[0]?.cardNumber ?? settings.startNumber}`}
              </span>
              {!hasEnough && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 font-sans font-medium">
                    Need {minNeeded} tracks to fill grid
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-zinc-500">
                <span className="hidden sm:inline">Jump to #</span>
                <input
                  type="number"
                  min={settings.startNumber}
                  max={settings.startNumber + cards.length - 1}
                  placeholder={String(sheetCards[0]?.cardNumber ?? 1)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleJumpCard((e.target as HTMLInputElement).value);
                    }
                  }}
                  onBlur={(e) => {
                    if (e.target.value) {
                      handleJumpCard(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="w-14 rounded-md border border-zinc-200 px-2 py-1 text-xs font-mono-tabular text-zinc-900"
                />
              </label>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeSheetIndex === 0}
                  onClick={() => setSheetIndex((s) => Math.max(0, s - 1))}
                  aria-label="Previous sheet"
                  className="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={safeSheetIndex >= totalSheets - 1}
                  onClick={() => setSheetIndex((s) => Math.min(totalSheets - 1, s + 1))}
                  aria-label="Next sheet"
                  className="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Paper Sheet Stage */}
          <div className="flex justify-center">
            {(() => {
              const isLandscape = (settings.orientation ?? 'portrait') === 'landscape';
              const isA4 = settings.paperSize === 'a4';
              const aspectClass = isLandscape
                ? isA4 ? 'aspect-[297/210]' : 'aspect-[11/8.5]'
                : isA4 ? 'aspect-[210/297]' : 'aspect-[8.5/11]';

              if (settings.layout === '2-up' && !isLandscape) {
                // 2-Up Portrait: stacked top & bottom with horizontal cut line
                return (
                  <div
                    className={`relative w-full max-w-[600px] rounded-lg border border-zinc-300 bg-white shadow-sm p-3 sm:p-4 ${aspectClass}`}
                  >
                    <div className="grid grid-rows-2 gap-6 sm:gap-7 h-full">
                      {sheetCards[0] && (
                        <BingoCardView card={sheetCards[0]} settings={settings} short />
                      )}
                      {sheetCards[1] ? (
                        <BingoCardView card={sheetCards[1]} settings={settings} short />
                      ) : (
                        <div className="flex items-center justify-center rounded-md border border-dashed border-zinc-200 text-xs text-zinc-400">
                          Blank half-sheet (odd card count)
                        </div>
                      )}
                    </div>

                    {/* Horizontal Dashed Cut Line */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1.5 right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-between"
                    >
                      <Scissors className="w-3.5 h-3.5 text-zinc-400 bg-white" />
                      <div className="flex-1 h-0 border-t border-dashed border-zinc-400 mx-1" />
                      <Scissors className="w-3.5 h-3.5 text-zinc-400 rotate-180 bg-white" />
                    </div>
                  </div>
                );
              }

              if (settings.layout === '2-up' && isLandscape) {
                // 2-Up Landscape: side-by-side with vertical cut line
                return (
                  <div
                    className={`relative w-full max-w-[960px] rounded-lg border border-zinc-300 bg-white shadow-sm p-3 sm:p-5 ${aspectClass}`}
                  >
                    <div className="grid grid-cols-2 gap-6 sm:gap-8 h-full">
                      {sheetCards[0] && (
                        <BingoCardView card={sheetCards[0]} settings={settings} compact />
                      )}
                      {sheetCards[1] ? (
                        <BingoCardView card={sheetCards[1]} settings={settings} compact />
                      ) : (
                        <div className="flex items-center justify-center rounded-md border border-dashed border-zinc-200 text-xs text-zinc-400">
                          Blank half-sheet (odd card count)
                        </div>
                      )}
                    </div>

                    {/* Vertical Dashed Cut Line */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2 bottom-2 left-1/2 -translate-x-1/2 flex flex-col items-center justify-between"
                    >
                      <Scissors className="w-3.5 h-3.5 text-zinc-400 rotate-90 bg-white" />
                      <div className="flex-1 w-0 border-l border-dashed border-zinc-400 my-1" />
                      <Scissors className="w-3.5 h-3.5 text-zinc-400 -rotate-90 bg-white" />
                    </div>
                  </div>
                );
              }

              // 1-Up Portrait or Landscape
              return (
                <div
                  className={`w-full rounded-lg border border-zinc-300 bg-white shadow-sm p-4 sm:p-6 ${
                    isLandscape ? 'max-w-[780px]' : 'max-w-[560px]'
                  } ${aspectClass}`}
                >
                  {sheetCards[0] && (
                    <BingoCardView card={sheetCards[0]} settings={settings} />
                  )}
                </div>
              );
            })()}
          </div>
        </section>
      </div>
    </div>
  );
};
