import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Search, X } from 'lucide-react';
import { getSpotifyRedirectUri } from '../lib/spotify';

interface HelpGuideModalProps {
  open: boolean;
  initialSection?: string;
  onClose: () => void;
}

interface GuideItem {
  heading: string;
  body: string;
}

interface GuideSection {
  id: string;
  title: string;
  keywords: string;
  items: GuideItem[];
}

const QUICK_USER_GUIDE_MD = `# Music Bingo Studio — Quick Start Guide

Run custom Music Bingo nights in five simple steps.

## 1. Create a Game Session
- Click **New Game Session** in the left sidebar (or select an existing one).
- All sessions save automatically in your browser's local storage.
- Use the **Copy** icon to clone a session for a new round, or **Backup / Restore** in the sidebar footer to move sessions between devices.

## 2. Add Your Playlist
Open the **Playlist & Tracks** tab and choose any method:
- **Spotify Link:** Paste a public Spotify playlist URL and click **Import Playlist**.
- **Spotify Account:** Click **Connect Spotify** with your free Spotify App Client ID (using PKCE — no secret required) to browse all your playlists, including private ones.
- **CSV / Paste:** Upload a CSV file (such as Exportify) or paste lines like \`Dancing Queen - ABBA\`.
- Tip: Include at least **24 tracks** with Free Space enabled (or **25** without). **35–75 tracks** gives the best card variety.

## 3. Design & Randomize Cards
Open **Design & Print**:
- Choose **1 to 200 cards**, pick **1-Up** or **2-Up + Cut Line**, and choose **Portrait** or **Landscape** orientation (defaults to **2-Up Portrait**, stacked top and bottom with a horizontal dashed cut line).
- Customize the **center Free Space** (label, sublabel, icon, or turn it off), toggle **artist names**, pick an ink theme, and edit the card title.
- Keep note of the **Deck Seed** (for example \`SPIN-74K2\`). The exact same seed and tracklist always reproduce the exact same cards. Click **Reshuffle** anytime before printing to generate a brand-new set.

## 4. Export Print-Ready Vector PDFs
- Click **Export Cards PDF** for crisp vector cards that stay razor-sharp at any print resolution. Print at **100% scale** ("Actual Size").
- Click **Export Master Call Sheet PDF** for a host checklist sorted in randomized call order, plus an optional alphabetical lookup index at the back.

## 5. Host Live & Verify Winners
Open **Live Host & Verifier**:
- Press **Call Next Track** (or click any song) to check off tracks as they play. Progress saves automatically and works offline once installed.
- When someone shouts Bingo, enter their **Card #** and pick the **Winning Pattern** (Any Line, Any 2/3/4 Lines, Four Corners, X Pattern, or Blackout). Music Bingo Studio highlights every matched track and tells you immediately if it is a valid win.

## Install as an App (Offline Mode)
- **Desktop / Android (Chrome or Edge):** Click **Install App** in the sidebar footer.
- **iPhone / iPad (Safari):** Tap **Share → Add to Home Screen**.
`;

function buildSections(redirectUri: string): GuideSection[] {
  return [
    {
      id: 'sessions',
      title: 'Game Sessions',
      keywords: 'session copy delete duplicate rename backup restore local storage browser',
      items: [
        {
          heading: 'Local browser storage',
          body: 'Every game session, playlist, design setting, deck seed, and live call history is saved automatically in your browser’s localStorage. No account or database is required.',
        },
        {
          heading: 'Copy, rename, and delete',
          body: 'Hover over any session in the left sidebar (always visible on mobile) to duplicate it for a new round or delete it. Click the session title in the top bar anytime to rename it.',
        },
        {
          heading: 'Moving sessions between devices',
          body: 'Because sessions live in your browser, use Backup in the sidebar footer to download a JSON file of all sessions, and Restore on another laptop or tablet to load them back in.',
        },
      ],
    },
    {
      id: 'imports',
      title: 'Spotify & CSV Imports',
      keywords: 'spotify playlist link public oauth pkce client id redirect uri csv exportify paste',
      items: [
        {
          heading: 'Public Spotify playlist links',
          body: 'Open Playlist & Tracks → Spotify Link, paste a public playlist URL (e.g. https://open.spotify.com/playlist/...), and click Import Playlist. When hosted with the built-in server proxy, public playlists import instantly with zero login.',
        },
        {
          heading: 'Connect your personal Spotify account (PKCE)',
          body: `For private playlists, collaborative playlists, or static GitHub Pages hosting, switch to Spotify Account. Create a free app at developer.spotify.com/dashboard, add this exact Redirect URI: ${redirectUri} — then paste your Client ID and click Connect Spotify. No client secret is ever needed.`,
        },
        {
          heading: 'Uploading or pasting CSV tracklists',
          body: 'Music Bingo Studio reads Spotify Exportify CSVs ("Track Name", "Artist Name(s)"), simple "Title, Artist" spreadsheets, or plain lines like "Song Title - Artist". Choose Replace list or Append to list before importing.',
        },
        {
          heading: 'Recommended track count',
          body: 'Each 5×5 card needs 24 songs when the center Free Space is enabled (25 when disabled). Aim for 35 to 75 tracks so every player gets a distinct, well-mixed card.',
        },
      ],
    },
    {
      id: 'design',
      title: 'Card Design & Print Settings',
      keywords: 'card count 1-up 2-up cut line free space artist toggle paper size letter a4 theme',
      items: [
        {
          heading: 'Card count (1–200) and start numbering',
          body: 'Use the slider or numeric box in Design & Print to generate anywhere from 1 to 200 unique cards. Change Start Card # (for example 101) if you want separate numbered batches for multi-round events.',
        },
        {
          heading: '1-Up / 2-Up format and orientation',
          body: 'Choose 1-Up or 2-Up + Cut Line, then select Portrait or Landscape. The default 2-Up Portrait stacks two wide cards top and bottom with a horizontal dashed cut line. 2-Up Landscape places two cards side-by-side with a vertical dashed cut line.',
        },
        {
          heading: 'Custom center Free Space & Artist toggle',
          body: 'Customize the center square’s label, sub-label, and icon (Vinyl Disc, Star, Music Note, or text-only), or disable Free Space to use all 25 squares for songs. Toggle Include artist names on squares depending on game difficulty.',
        },
      ],
    },
    {
      id: 'seeds',
      title: 'Deck Seeds & Reshuffling',
      keywords: 'seed reproducible reshuffle deterministic duplicate cards matching verifier',
      items: [
        {
          heading: 'How reproducible deck seeds work',
          body: 'Every printed card is calculated deterministically from your tracklist + Deck Seed (e.g. SPIN-74K2). If you print 60 cards today and enter Card #27 next Friday, it will show the exact same 25 squares—no giant card database needed.',
        },
        {
          heading: 'Avoid editing tracks after printing',
          body: 'If you add, remove, or reorder tracks in the underlying session after printing PDFs, card layouts will shift. Use Copy Session in the sidebar before altering a playlist for a different event.',
        },
        {
          heading: 'Card seed vs. Call Order seed',
          body: 'Reshuffling the Deck Seed changes every card’s layout. Shuffling Call Order in Live Host & Verifier only changes the song playback sequence for the host—printed cards remain completely valid.',
        },
      ],
    },
    {
      id: 'pdf',
      title: 'Vector PDF Exports',
      keywords: 'pdf export high resolution vector print master call sheet alphabetical index',
      items: [
        {
          heading: 'True vector resolution',
          body: 'Music Bingo Studio generates true vector PDFs directly in your browser using mathematical lines and embedded fonts rather than blurry screenshots. Text, borders, vinyl icons, and dashed cut lines print sharp on any laser or commercial press.',
        },
        {
          heading: 'Master Call Sheet PDF',
          body: 'The Master Call Sheet includes session metadata, both Deck and Call seeds, a numbered randomized checklist with checkboxes and notes lines, and an optional Alphabetical Track Index at the back for shuffled Spotify playback.',
        },
        {
          heading: 'Printer scaling tip',
          body: 'In your print dialog, select Actual Size (100% scale) and match your paper size (US Letter or A4) so 2-Up cut lines stay perfectly centered.',
        },
      ],
    },
    {
      id: 'live',
      title: 'Live Call Sheet & Winner Verifier',
      keywords: 'live host verifier bingo pattern 2 lines 3 lines 4 lines four corners x pattern blackout offline',
      items: [
        {
          heading: 'Tracking songs live',
          body: 'Click Call Next Track or tap any song row in Live Host & Verifier to mark it as called. Use the filter buttons (All / Uncalled / Called) or search bar to check off songs fast if you shuffle directly inside Spotify.',
        },
        {
          heading: 'Verifying a claimed Bingo',
          body: 'Enter the player’s printed Card # in the Winner Verifier panel and select the active Winning Pattern (Any Line, Any 2/3/4 Lines, Four Corners, X Pattern, or Blackout — all 25 squares including Free Space). Every called track lights up in emerald and Music Bingo Studio immediately tells you whether the card wins—or which single track it still needs.',
        },
      ],
    },
    {
      id: 'troubleshooting',
      title: 'Troubleshooting Tips',
      keywords: 'error private editorial popup blocked safari ios install github pages static missing',
      items: [
        {
          heading: 'Public Spotify link fails to import',
          body: 'Private playlists and certain algorithmic Spotify editorial mixes restrict public embeds. Switch to Spotify Account (PKCE) to read your library directly, or export a CSV using Exportify and upload it under CSV / Paste.',
        },
        {
          heading: 'Spotify sign-in popup blocked or redirect mismatch',
          body: 'Allow popups for this domain in your browser address bar. Verify the Redirect URI in your Spotify Developer Dashboard matches the exact URL shown in the Spotify Account tab character-for-character (including https:// and auth-callback.html).',
        },
        {
          heading: 'Public link importer on GitHub Pages',
          body: 'GitHub Pages hosts static files only (no backend proxy), so direct public-link scraping isn’t active there. Use Spotify Account PKCE login or CSV upload when running from GitHub Pages.',
        },
        {
          heading: 'iPhone / iPad home screen install',
          body: 'Safari does not show an automatic install banner. Open the site in Safari, tap Share, then select Add to Home Screen.',
        },
      ],
    },
    {
      id: 'github-pages',
      title: 'Host on GitHub Pages (PWA)',
      keywords: 'github pages deploy https workflow actions installable pwa static share link',
      items: [
        {
          heading: 'Step 1: Push code to a GitHub repository',
          body: 'Create a new public repository on GitHub (e.g. music-bingo) and push your project files to the main branch. Music Bingo Studio already includes a relative Vite build base (./) and a pre-configured .github/workflows/deploy-pages.yml workflow.',
        },
        {
          heading: 'Step 2: Enable GitHub Pages via Actions',
          body: 'In your repository on GitHub, go to Settings → Pages. Under Build and deployment → Source, choose GitHub Actions. Wait ~60 seconds for the workflow in the Actions tab to turn green.',
        },
        {
          heading: 'Step 3: Open your installable HTTPS link',
          body: 'Your app goes live at https://<your-username>.github.io/<repo-name>/ over HTTPS—which enables full PWA offline caching and home screen installation on desktop, Android, and iOS.',
        },
        {
          heading: 'Step 4: Register the GitHub Pages Redirect URI (optional)',
          body: 'If you want Spotify Account sign-in on your live GitHub Pages site, add https://<your-username>.github.io/<repo-name>/auth-callback.html to Redirect URIs in your Spotify Developer Dashboard.',
        },
      ],
    },
  ];
}

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({
  open,
  initialSection,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'guide' | 'handout'>('guide');
  const [copiedGuide, setCopiedGuide] = useState(false);

  const redirectUri = useMemo(() => getSpotifyRedirectUri(), []);
  const allSections = useMemo(() => buildSections(redirectUri), [redirectUri]);

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allSections;
    return allSections
      .map((sec) => {
        const titleMatches =
          sec.title.toLowerCase().includes(q) || sec.keywords.toLowerCase().includes(q);
        const matchingItems = sec.items.filter(
          (item) =>
            titleMatches ||
            item.heading.toLowerCase().includes(q) ||
            item.body.toLowerCase().includes(q),
        );
        if (matchingItems.length === 0) return null;
        return { ...sec, items: matchingItems };
      })
      .filter((s): s is GuideSection => s !== null);
  }, [allSections, query]);

  React.useEffect(() => {
    if (open && initialSection) {
      setActiveTab('guide');
      setQuery('');
      window.setTimeout(() => {
        document.getElementById(`help-sec-${initialSection}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 60);
    }
  }, [open, initialSection]);

  if (!open) return null;

  const handleCopyHandout = async () => {
    try {
      await navigator.clipboard.writeText(QUICK_USER_GUIDE_MD);
      setCopiedGuide(true);
      window.setTimeout(() => setCopiedGuide(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleDownloadHandout = () => {
    const blob = new Blob([QUICK_USER_GUIDE_MD], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'music-bingo-studio-quick-start-guide.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-modal-title"
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-zinc-200 shrink-0">
          <div>
            <h2 id="help-modal-title" className="text-lg font-display font-bold text-zinc-900">
              Help &amp; Host Guide
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Search setup steps, card design, deck seeds, vector PDFs, live hosting, and GitHub Pages.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help guide"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-nav & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-zinc-50 border-b border-zinc-200 shrink-0">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-200/70">
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'guide'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Searchable Guide
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('handout')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'handout'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Shareable Quick Guide
            </button>
          </div>

          {activeTab === 'guide' && (
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search help topics…"
                className="w-full rounded-md border border-zinc-200 bg-white pl-8 pr-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400"
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5 sm:p-6">
          {activeTab === 'guide' ? (
            filteredSections.length === 0 ? (
              <div className="py-12 text-center space-y-1">
                <p className="text-sm font-medium text-zinc-800">No topics matched &ldquo;{query}&rdquo;</p>
                <p className="text-xs text-zinc-500">Try searching for Spotify, CSV, seed, cut line, PDF, or GitHub.</p>
              </div>
            ) : (
              <div className="space-y-8">
                {/* Quick jump links when not searching */}
                {!query.trim() && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 pb-4 border-b border-zinc-100 text-xs">
                    {allSections.map((sec) => (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() =>
                          document.getElementById(`help-sec-${sec.id}`)?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'start',
                          })
                        }
                        className="font-medium text-emerald-700 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        {sec.title}
                      </button>
                    ))}
                  </div>
                )}

                {filteredSections.map((sec) => (
                  <section
                    key={sec.id}
                    id={`help-sec-${sec.id}`}
                    className="space-y-3 scroll-mt-4"
                  >
                    <h3 className="text-base font-display font-semibold text-zinc-900 pb-1.5 border-b border-zinc-100">
                      {sec.title}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {sec.items.map((item) => (
                        <div key={item.heading} className="space-y-1">
                          <h4 className="text-xs font-semibold text-zinc-900">{item.heading}</h4>
                          <p className="text-xs text-zinc-600 leading-relaxed break-words">
                            {item.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-zinc-600">
                  Copy or download this step-by-step guide to share with hosts alongside your app link.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyHandout}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                  >
                    {copiedGuide ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedGuide ? 'Copied Markdown' : 'Copy Guide'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadHandout}
                    className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .md
                  </button>
                </div>
              </div>
              <pre className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs font-mono text-zinc-800 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                {QUICK_USER_GUIDE_MD}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
