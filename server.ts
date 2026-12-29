import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';

const app = express();
app.set('trust proxy', 1);
app.use(express.json());

interface ParsedTrack {
  title: string;
  artist: string;
  durationMs?: number;
  spotifyUri?: string;
}

interface NextDataTrack {
  title?: string;
  subtitle?: string;
  duration?: number;
  uri?: string;
  uid?: string;
}

function cleanText(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseEmbedHtml(html: string): {
  name: string;
  owner?: string;
  tracks: ParsedTrack[];
} | null {
  const match = html.match(
    /<script\s+id="__NEXT_DATA__"\s+type="application\/json"[^>]*>([\s\S]*?)<\/script>/i,
  );
  if (!match || !match[1]) return null;

  try {
    const data = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                name?: string;
                title?: string;
                subtitle?: string;
                trackList?: NextDataTrack[];
              };
            };
          };
        };
      };
    };

    const entity = data.props?.pageProps?.state?.data?.entity;
    if (!entity || !Array.isArray(entity.trackList)) return null;

    const name = cleanText(entity.name || entity.title) || 'Spotify Playlist';
    const owner = cleanText(entity.subtitle) || undefined;
    const tracks: ParsedTrack[] = entity.trackList
      .map((item) => ({
        title: cleanText(item.title),
        artist: cleanText(item.subtitle),
        durationMs: typeof item.duration === 'number' ? item.duration : undefined,
        spotifyUri: typeof item.uri === 'string' ? item.uri : undefined,
      }))
      .filter((t) => t.title.length > 0);

    return { name, owner, tracks };
  } catch {
    return null;
  }
}

// Public Spotify playlist proxy (strictly allowlists open.spotify.com + validated playlist ID)
app.get('/api/spotify/public-playlist', async (req, res) => {
  const rawId = typeof req.query['id'] === 'string' ? req.query['id'].trim() : '';
  if (!/^[A-Za-z0-9]{15,32}$/.test(rawId)) {
    res.status(400).json({ error: 'Invalid Spotify playlist ID format.' });
    return;
  }

  const embedUrl = `https://open.spotify.com/embed/playlist/${encodeURIComponent(rawId)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(embedUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (!response.ok) {
      res.status(response.status === 404 ? 404 : 422).json({
        error:
          response.status === 404
            ? 'Playlist not found. Make sure it is set to Public in Spotify.'
            : `Spotify returned status ${response.status}. Try connecting your Spotify account or uploading a CSV.`,
      });
      return;
    }

    const html = await response.text();
    const parsed = parseEmbedHtml(html);

    if (!parsed || parsed.tracks.length === 0) {
      res.status(422).json({
        error:
          'Could not read tracks from this public playlist page. It may be private, algorithmic (Spotify editorial mixes often restrict embeds), or empty. Try connecting your Spotify account or importing a CSV.',
      });
      return;
    }

    res.json({
      id: rawId,
      name: parsed.name,
      owner: parsed.owner,
      trackCount: parsed.tracks.length,
      truncated: parsed.tracks.length >= 100,
      tracks: parsed.tracks,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    res.status(500).json({
      error: isAbort
        ? 'Timed out while reaching Spotify. Please try again.'
        : 'Unable to fetch public playlist from Spotify right now. Try connecting your Spotify account or uploading a CSV.',
    });
  } finally {
    clearTimeout(timeout);
  }
});

// Simple health probe
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const httpServer = http.createServer(app);

  if (process.env['NODE_ENV'] !== 'production') {
    const disableHmr =
      process.env['DISABLE_HMR'] === 'true' ||
      Boolean(process.env['APP_URL']?.includes('.run.app'));

    const vite = await createViteServer({
      plugins: disableHmr
        ? [
            {
              name: 'disable-vite-ws-when-hmr-off',
              enforce: 'post',
              transform(code, id) {
                if (id.includes('/vite/dist/client/client.mjs')) {
                  return code
                    .replace(
                      'await wsTransport.connect(handlers);',
                      'return;',
                    )
                    .replace(
                      'ws.send(JSON.stringify(data));',
                      'ws?.send(JSON.stringify(data));',
                    )
                    .replace(
                      'wsTransport.send(data);',
                      'return;',
                    )
                    .replace(
                      'console.debug("[vite] connecting...");',
                      'console.debug("[vite] HMR disabled.");',
                    );
                }
                return null;
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        ...(disableHmr
          ? { hmr: false, ws: false }
          : { ws: { server: httpServer } }),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Music Bingo Studio server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
