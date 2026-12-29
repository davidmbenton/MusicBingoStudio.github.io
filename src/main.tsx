import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    console.error('Music Bingo Studio crashed during render:', error);
  }

  handleClearAndReload = async (): Promise<void> => {
    try {
      window.localStorage.clear();
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Proceed to reload even if storage cleanup fails
    }
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F7F7F5] p-6 text-zinc-900">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 space-y-4 shadow-sm">
            <h1 className="font-display text-lg font-bold text-zinc-900">
              Music Bingo Studio couldn&apos;t start
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Something went wrong while loading the app. Reloading or clearing cached app data usually resolves this.
            </p>
            <pre className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-mono text-red-900 whitespace-pre-wrap break-words max-h-40 overflow-auto">
              {this.state.error.message || String(this.state.error)}
            </pre>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleClearAndReload}
                className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Reset Cache &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
