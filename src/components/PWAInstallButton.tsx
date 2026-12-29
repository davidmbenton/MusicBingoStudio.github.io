import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'sidebar',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isSamsungBrowser, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'header'
      ? isInstallable
        ? 'flex items-center gap-1.5 rounded-lg bg-emerald-700 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        : 'flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : isInstallable
      ? 'w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : 'w-full flex items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  const label = variant === 'header' ? 'Install' : 'Install App';

  const renderGuideBody = () => {
    if (isIOS) {
      return (
        <ol className="mt-3 space-y-2 text-sm text-zinc-600 leading-relaxed list-decimal list-inside">
          <li>
            Tap the <strong className="text-zinc-900">Share</strong> button in Safari&apos;s toolbar.
          </li>
          <li>
            Scroll down and tap <strong className="text-zinc-900">Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong className="text-zinc-900">Add</strong> to launch Music Bingo Studio offline like a native app.
          </li>
        </ol>
      );
    }

    if (isAndroid && isSamsungBrowser) {
      return (
        <ol className="mt-3 space-y-2 text-sm text-zinc-600 leading-relaxed list-decimal list-inside">
          <li>
            Look for the <strong className="text-zinc-900">down-arrow / plus icon</strong> in Samsung Internet&apos;s address bar and tap it.
          </li>
          <li>
            Or tap the <strong className="text-zinc-900">Menu (≡)</strong> button in the bottom-right corner.
          </li>
          <li>
            Tap <strong className="text-zinc-900">Add page to</strong> → <strong className="text-zinc-900">Home screen</strong> (or <strong className="text-zinc-900">Install app</strong>).
          </li>
        </ol>
      );
    }

    if (isAndroid) {
      return (
        <div className="mt-3 space-y-3 text-sm text-zinc-600 leading-relaxed">
          <ol className="space-y-2 list-decimal list-inside">
            <li>
              Tap the <strong className="text-zinc-900">three-dot menu (⋮)</strong> in the top-right corner of Chrome.
            </li>
            <li>
              Tap <strong className="text-zinc-900">Add to Home screen</strong> or <strong className="text-zinc-900">Install app</strong>.
            </li>
            <li>
              Confirm by tapping <strong className="text-zinc-900">Install</strong>.
            </li>
          </ol>
          <p className="rounded-lg bg-zinc-50 border border-zinc-200 px-3 py-2 text-xs text-zinc-600">
            Using <strong className="text-zinc-900">Samsung Internet</strong>? Tap <strong className="text-zinc-900">Menu (≡) → Add page to → Home screen</strong>. Opened from Gmail/Messages? Tap <strong className="text-zinc-900">⋮ → Open in Chrome</strong> first.
          </p>
        </div>
      );
    }

    return (
      <ol className="mt-3 space-y-2 text-sm text-zinc-600 leading-relaxed list-decimal list-inside">
        <li>
          On <strong className="text-zinc-900">Chrome or Edge</strong>, click the <strong className="text-zinc-900">install icon</strong> on the right side of the address bar.
        </li>
        <li>
          On <strong className="text-zinc-900">Android Chrome</strong>, tap <strong className="text-zinc-900">⋮ → Install app</strong> (or <strong className="text-zinc-900">Add to Home screen</strong>).
        </li>
        <li>
          On <strong className="text-zinc-900">iPhone / iPad Safari</strong>, tap <strong className="text-zinc-900">Share → Add to Home Screen</strong>.
        </li>
      </ol>
    );
  };

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={variant === 'header' ? 'hidden min-[400px]:inline' : ''}>{label}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <h3 id="pwa-install-guide-title" className="text-base font-semibold text-zinc-900">
                Install Music Bingo Studio
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderGuideBody()}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-zinc-900 py-2 text-sm font-medium text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
