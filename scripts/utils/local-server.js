import { assertLocalEndpoint } from '../safety/local-environment.mjs';
import express from 'express';
import http from 'node:http';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'url';
import { dirname, join, resolve } from 'path';

import { WebSocket, WebSocketServer } from 'ws';
import { mkdir, writeFile } from 'node:fs/promises';
import { generateCaseStudyPages } from '../build/generate-case-study-pages.mjs';
import { generateBlogPages } from '../build/generate-blog-pages.mjs';
import { blogPosts } from '../../src/js/modules/blog-data.js';
import { createApiProxyUrl } from './proxy-target.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '../../');

// Local servers never load deployment credentials.
assertLocalEndpoint('API_TARGET', process.env.API_TARGET);

const app = express();
const port = Number.parseInt(process.env.PORT || '4000', 10);
const host = process.env.HOST || '127.0.0.1';
const apiTarget = process.env.API_TARGET || 'http://127.0.0.1:8001';
const strictPort = ['1', 'true', 'yes'].includes(
  String(process.env.STRICT_PORT || '').toLowerCase()
);

const ALLOWED_ORIGIN_PATTERNS = [
  /^https?:\/\/localhost(?::\d+)?$/,
  /^https?:\/\/127\.0\.0\.1(?::\d+)?$/,
  /^https?:\/\/\[::1\](?::\d+)?$/,
  /^https:\/\/mangeshraut712\.github\.io$/,
  /^https:\/\/mangeshraut\.pro$/,
  /^https:\/\/mraut\.vercel\.app$/,
];

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  return ALLOWED_ORIGIN_PATTERNS.some(pattern => pattern.test(origin));
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(self)',
};

app.use((_req, res, next) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!res.getHeader(name)) res.setHeader(name, value);
  }
  next();
});

// Local dev CORS support (allows seamless cross-port & localhost ↔ 127.0.0.1 requests)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD');
  res.setHeader(
    'Access-Control-Allow-Headers',
    req.headers['access-control-request-headers'] ||
      'Content-Type, Authorization, Accept, Origin, X-Requested-With'
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const hopByHopHeaders = new Set([
  'accept-encoding',
  'connection',
  'content-encoding',
  'content-length',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
]);

function getPublicBuildConfig(activePort = port, req = null) {
  const hostHeader = req?.headers?.host;
  const origin = hostHeader ? `http://${hostHeader}` : `http://${host}:${activePort}`;
  const useProductionApi = ['1', 'true', 'yes'].includes(
    String(process.env.LOCAL_USE_PRODUCTION_API || '').toLowerCase()
  );

  return {
    apiBaseUrl: useProductionApi
      ? (process.env.NEXT_PUBLIC_API_BASE || origin).replace(/\/$/, '')
      : origin,
    siteUrl: process.env.OPENROUTER_SITE_URL || origin,
    appTitle: process.env.OPENROUTER_APP_TITLE || 'AssistMe Portfolio Assistant',
    selectedModel: process.env.OPENROUTER_MODEL || 'x-ai/grok-4.3',
    lastfmApiKey: '',
    musicDirectFallback: true,
    buildTime: new Date().toISOString(),
    version: `dev-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
    localDev: true,
  };
}

app.use('/api', express.raw({ type: '*/*', limit: '10mb' }));

function buildProxyHeaders(req) {
  const headers = new Headers();

  for (const [key, value] of Object.entries(req.headers)) {
    if (hopByHopHeaders.has(key.toLowerCase()) || value == null) continue;
    headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  }

  return headers;
}

async function proxyApiRequest(req, res) {
  let targetUrl;
  try {
    targetUrl = createApiProxyUrl(req.originalUrl, apiTarget);
    if (targetUrl.origin !== new URL(apiTarget).origin) {
      throw new TypeError('Unexpected proxy origin');
    }
  } catch {
    res.status(400).json({ error: 'Invalid proxy target' });
    return;
  }
  const method = req.method || 'GET';
  const hasBody = !['GET', 'HEAD'].includes(method);
  const body = hasBody && Buffer.isBuffer(req.body) && req.body.length > 0 ? req.body : undefined;

  try {
    console.log(`[API] ${method} ${req.originalUrl} -> ${targetUrl}`);

    const upstream = await fetch(targetUrl, {
      method,
      headers: buildProxyHeaders(req),
      body,
      redirect: 'manual',
    });

    res.status(upstream.status);
    upstream.headers.forEach((value, key) => {
      if (hopByHopHeaders.has(key.toLowerCase())) return;
      res.setHeader(key, value);
    });

    if (!upstream.body) {
      res.end();
      return;
    }

    Readable.fromWeb(upstream.body).pipe(res);
  } catch (err) {
    const pathname = targetUrl.pathname || '';
    console.warn(`[API Proxy Fallback] ${method} ${pathname} (${err.message})`);

    // Clean offline fallback for standard read and health endpoints
    if (pathname === '/api/realtime/health') {
      res.json({ status: 'ok', available: false, mode: 'offline-fallback' });
      return;
    }
    if (pathname === '/api/tts/health') {
      res.json({ status: 'ok', available: false, mode: 'offline-fallback' });
      return;
    }
    if (
      pathname === '/api/chat/health' ||
      pathname === '/api/health' ||
      pathname === '/api/status'
    ) {
      res.json({ status: 'healthy', ok: true, mode: 'offline-fallback' });
      return;
    }
    if (
      pathname === '/api/monitor/status' ||
      pathname === '/api/monitor/engineering' ||
      pathname === '/api/monitor/health'
    ) {
      res.json({
        success: true,
        status: 'ok',
        environment: 'local-dev',
        mode: 'offline-fallback',
        summary: {
          healthy: 1,
          degraded: 0,
          unhealthy: 0,
          unknown: 0,
          total: 1,
          unresolved_events: 0,
        },
        services: [
          {
            name: 'FastAPI (dev-backend)',
            status: 'offline',
            message: 'Run npm run dev or npm run dev:backend',
          },
        ],
        surfaces: [{ name: 'Frontend', status: 'healthy', url: `http://${host}:${port}/` }],
        checks: [
          {
            id: 'backend',
            name: 'Backend status',
            status: 'degraded',
            detail: 'Local dev fallback',
          },
        ],
      });
      return;
    }
    if (pathname === '/api/analytics/reach') {
      res.json({ success: true, totalReach: 12000, countries: 45, mode: 'offline-fallback' });
      return;
    }
    if (pathname.startsWith('/api/music/')) {
      try {
        const edgeTarget = createApiProxyUrl(
          `${targetUrl.pathname}${targetUrl.search}`,
          'https://assistme-chat.mangeshraut712.workers.dev'
        );
        if (edgeTarget.origin !== 'https://assistme-chat.mangeshraut712.workers.dev') {
          throw new TypeError('Unexpected music proxy origin', { cause: err });
        }
        const edgeRes = await fetch(edgeTarget, {
          method,
          headers: { Accept: 'application/json' },
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
        });
        res.status(edgeRes.status);
        edgeRes.headers.forEach((val, k) => {
          if (!hopByHopHeaders.has(k.toLowerCase())) res.setHeader(k, val);
        });
        if (edgeRes.body) {
          Readable.fromWeb(edgeRes.body).pipe(res);
          return;
        }
      } catch (edgeErr) {
        console.warn(`[Music Edge Proxy Fallback Error] ${edgeErr.message}`);
      }

      if (pathname === '/api/music/recent') {
        res.json({
          recenttracks: {
            track: [
              {
                name: 'Hale Dil',
                artist: { '#text': 'Harshit Saxena', name: 'Harshit Saxena' },
                album: { '#text': 'Murder 2 (Original Motion Picture Soundtrack)' },
                resolved_artwork:
                  'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/bb/cc/4b/bbcc4bd9-b705-8cff-d637-6379ac87b9a6/8902894695916_cover.jpg/600x600bb.jpg',
                preview_url:
                  'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/c7/96/83/c79683d1-e1d2-325e-7a84-1f066deff33a/mzaf_8339164547711916066.plus.aac.p.m4a',
                apple_music_url:
                  'https://music.apple.com/us/album/hale-dil/1116333409?i=1116333464',
                spotify_url: 'https://open.spotify.com/search/Hale%20Dil%20Harshit%20Saxena',
                genre: 'Bollywood',
                '@attr': { nowplaying: 'false' },
              },
              {
                name: 'Main Yahaan Hoon',
                artist: { '#text': 'Madan Mohan', name: 'Madan Mohan' },
                album: { '#text': 'Veer - Zaara' },
                resolved_artwork:
                  'https://lastfm-img.freetls.fastly.net/i/u/300x300/9992c1d8b39660dfe273e07e299c72d7.jpg',
                apple_music_url:
                  'https://music.apple.com/us/search?term=Main%20Yahaan%20Hoon%20Madan%20Mohan',
                spotify_url: 'https://open.spotify.com/search/Main%20Yahaan%20Hoon%20Madan%20Mohan',
                genre: 'Bollywood',
                '@attr': { nowplaying: 'false' },
              },
              {
                name: 'Aadat',
                artist: { '#text': 'Jal', name: 'Jal' },
                album: { '#text': 'Kalyug (Original Motion Picture Soundtrack)' },
                resolved_artwork:
                  'https://lastfm-img.freetls.fastly.net/i/u/300x300/e5024750356c4513843adbc546f77b25.jpg',
                apple_music_url: 'https://music.apple.com/us/search?term=Aadat%20Jal',
                spotify_url: 'https://open.spotify.com/search/Aadat%20Jal',
                genre: 'Pop / Rock',
                '@attr': { nowplaying: 'false' },
              },
              {
                name: 'Deewaana Deewaana',
                artist: { '#text': 'A.R. Rahman', name: 'A.R. Rahman' },
                album: { '#text': 'Tere Ishk Mein' },
                resolved_artwork:
                  'https://lastfm-img.freetls.fastly.net/i/u/300x300/f0ae0a091699c861783983640efc7be3.jpg',
                apple_music_url:
                  'https://music.apple.com/us/search?term=Deewaana%20Deewaana%20A.R.%20Rahman',
                spotify_url: 'https://open.spotify.com/search/Deewaana%20Deewaana%20A.R.%20Rahman',
                genre: 'Soundtrack',
                '@attr': { nowplaying: 'false' },
              },
              {
                name: 'Teri Deewani',
                artist: { '#text': 'Kailash Kher', name: 'Kailash Kher' },
                album: { '#text': 'Kailasa' },
                resolved_artwork:
                  'https://lastfm-img.freetls.fastly.net/i/u/300x300/a044eba82e974d23af1ddf7493b9a21a.jpg',
                apple_music_url:
                  'https://music.apple.com/us/search?term=Teri%20Deewani%20Kailash%20Kher',
                spotify_url: 'https://open.spotify.com/search/Teri%20Deewani%20Kailash%20Kher',
                genre: 'Sufi / Folk',
                '@attr': { nowplaying: 'false' },
              },
              {
                name: 'Aap Ki Kashish',
                artist: { '#text': 'Himesh Reshammiya', name: 'Himesh Reshammiya' },
                album: { '#text': 'Aashiq Banaya Aapne' },
                resolved_artwork:
                  'https://lastfm-img.freetls.fastly.net/i/u/300x300/8cf887f7428d3cc0ead7dbeac4d4a5e5.jpg',
                apple_music_url:
                  'https://music.apple.com/us/search?term=Aap%20Ki%20Kashish%20Himesh%20Reshammiya',
                spotify_url:
                  'https://open.spotify.com/search/Aap%20Ki%20Kashish%20Himesh%20Reshammiya',
                genre: 'Bollywood',
                '@attr': { nowplaying: 'false' },
              },
            ],
            '@attr': { user: 'mbr63', total: '6', page: '1', perPage: '6', totalPages: '1' },
          },
          listen_now: {
            top_artists: [
              { name: 'Harshit Saxena', playcount: '14' },
              { name: 'Madan Mohan', playcount: '12' },
              { name: 'Jal', playcount: '10' },
              { name: 'A.R. Rahman', playcount: '8' },
              { name: 'Kailash Kher', playcount: '6' },
            ],
          },
          success: true,
          mode: 'offline-curated',
        });
        return;
      }
      res.status(404).json({ error: 'Artwork not available in offline fallback' });
      return;
    }
    if (pathname === '/api/github/proxy' || pathname === '/api/github/repos/public') {
      res.setHeader('X-GitHub-Proxy-Degraded', 'backend-unavailable');
      res.json({ success: false, data: [] });
      return;
    }

    res.status(503).json({
      error: 'Backend API not available',
      message: `Could not connect to API at ${apiTarget}. Please ensure the backend is running with "npm run dev:backend"`,
      status: 503,
    });
  }
}

app.post('/api/chat', (req, res, next) => {
  // Deterministic mock only when explicitly requested (E2E can also route via Playwright).
  // Do NOT tie this to NO_RELOAD — that flag only disables HMR and was breaking real local chat.
  const mockChat = ['1', 'true', 'yes'].includes(String(process.env.MOCK_CHAT || '').toLowerCase());
  if (mockChat) {
    res.setHeader('Content-Type', 'application/x-ndjson');
    res.setHeader('Transfer-Encoding', 'chunked');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    let aborted = false;
    req.on('close', () => {
      aborted = true;
    });

    const chunks = [];
    for (let i = 0; i < 24; i++) {
      const words = Array.from({ length: 18 }, (_, w) => `word${w}`).join(' ');
      chunks.push(
        JSON.stringify({
          type: 'chunk',
          content: `Line ${i + 1}: ${words}\n`,
        }) + '\n'
      );
    }
    chunks.push(JSON.stringify({ type: 'done', metadata: { source: 'mock' } }) + '\n');

    let chunkIndex = 0;
    const sendNext = () => {
      if (aborted) return;
      if (chunkIndex < chunks.length) {
        try {
          res.write(chunks[chunkIndex]);
          chunkIndex++;
          setTimeout(sendNext, 85);
        } catch {
          aborted = true;
        }
      } else {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
    };
    sendNext();
    return;
  }
  next();
});

app.get(['/api/chat/health', '/api/health', '/api/status'], (req, res, next) => {
  const mockChat = ['1', 'true', 'yes'].includes(String(process.env.MOCK_CHAT || '').toLowerCase());
  if (mockChat) {
    res.status(200).json({ status: 'healthy', ok: true });
    return;
  }
  next();
});

app.use('/api', proxyApiRequest);

function attachRealtimeWsProxy(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = req.url?.split('?')[0] || '';
    if (pathname !== '/api/realtime/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, clientWs => {
      const targetUrl = createApiProxyUrl(req.url, apiTarget);
      targetUrl.protocol = targetUrl.protocol === 'https:' ? 'wss:' : 'ws:';

      const headers = {};
      for (const [key, value] of Object.entries(req.headers)) {
        if (hopByHopHeaders.has(key.toLowerCase()) || value == null) continue;
        headers[key] = Array.isArray(value) ? value.join(', ') : value;
      }

      const upstream = new WebSocket(targetUrl.toString(), { headers });

      upstream.on('open', () => {
        clientWs.on('message', data => {
          if (upstream.readyState === WebSocket.OPEN) {
            upstream.send(data);
          }
        });
        upstream.on('message', data => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(data);
          }
        });
      });

      clientWs.on('close', () => upstream.close());
      upstream.on('close', () => clientWs.close());
      clientWs.on('error', () => upstream.close());
      upstream.on('error', () => clientWs.close());
    });
  });
}

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

app.get('/build-config.json', (req, res) => {
  res.type('application/json');
  res.send(
    JSON.stringify(getPublicBuildConfig(Number(req.socket.localPort || port), req), null, 2)
  );
});

app.get('/build-config.js', (req, res) => {
  const activePort = Number(req.socket.localPort || port);
  const config = JSON.stringify(getPublicBuildConfig(activePort, req), null, 2);
  res.type('application/javascript');
  res.send(`(function () {
  const buildConfig = ${config};
  globalThis.buildConfig = buildConfig;
  globalThis.APP_CONFIG = Object.assign({}, globalThis.APP_CONFIG || {}, buildConfig);
})();`);
});

app.use((req, res, next) => {
  // Generated index pages use folder-relative article links and assets.
  if (
    req.path.length > 1 &&
    req.path.endsWith('/') &&
    !['/blog/', '/case-studies/'].includes(req.path)
  ) {
    const inbound = new URL(req.originalUrl, 'http://local.invalid');
    const safePath = `/${inbound.pathname.replace(/^\/+/, '').replace(/\/+$/, '')}`;
    res.redirect(301, `${safePath}${inbound.search}`);
  } else {
    next();
  }
});

const staticPath = join(projectRoot, 'src');
const distPath = join(projectRoot, 'dist');

// Gzip compression for all text-based responses.
// Without this, Lighthouse simulated mobile 4G penalises the 260KB HTML harshly.
app.use((req, res, next) => {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (!/\bgzip\b/i.test(acceptEncoding)) return next();

  const origEnd = res.end.bind(res);
  const origWrite = res.write.bind(res);
  const chunks = [];
  let intercepting = false;

  res.write = function (chunk, encoding, cb) {
    const ct = res.getHeader('content-type') || '';
    // Only compress text-based content types
    if (!intercepting && /text|javascript|json|xml|css|svg|html/i.test(ct)) {
      intercepting = true;
    }
    if (intercepting) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      if (typeof cb === 'function') cb();
      return true;
    }
    return origWrite(chunk, encoding, cb);
  };

  res.end = function (chunk, encoding, cb) {
    if (chunk && intercepting) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
    }
    if (!intercepting) {
      return origEnd(chunk, encoding, cb);
    }
    const body = Buffer.concat(chunks);
    zlib.gzip(body, (err, compressed) => {
      if (err) return origEnd(body, encoding, cb);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.removeHeader('Content-Length');
      origEnd(compressed, undefined, cb);
    });
  };

  next();
});

const staticOpts = {
  extensions: ['html'],
  // Avoid redirect fights with the no-trailing-slash middleware above.
  redirect: false,
  index: 'index.html',
  // Required so /.well-known/security.txt is served (Express defaults to ignoring dotfiles).
  dotfiles: 'allow',
  setHeaders: (res, _path) => {
    // In local development, prevent browser caching so Chrome always loads fresh changes
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  },
};
// Generated at dev start (not in src/) — serve before the src static root.
// Explicit index routes: mount + no-trailing-slash + redirect:false otherwise 404s /blog.
// Express/send rejects bare absolute paths here — always use { root } + relative path.
app.get(['/blog', '/case-studies'], (req, res) => {
  if (!req.path.endsWith('/')) {
    const query = new URL(req.originalUrl, 'http://local.invalid').search;
    return res.redirect(308, `${req.path}/${query}`);
  }
  const directory = req.path === '/blog/' ? 'blog' : 'case-studies';
  res.sendFile(`${directory}/index.html`, { root: distPath }, err => {
    if (err) {
      console.error(`Failed to serve /${directory}`, err.message);
      if (!res.headersSent) {
        res
          .status(err.statusCode || 404)
          .type('text')
          .send('Directory index not found');
      }
    }
  });
});
app.use('/blog', express.static(join(distPath, 'blog'), staticOpts));
app.use('/case-studies', express.static(join(distPath, 'case-studies'), staticOpts));
app.use(express.static(staticPath, staticOpts));
// Build-time feeds land in dist/; expose them in local dev too.
app.use(express.static(distPath, { ...staticOpts, index: false }));

const chatbotPath = join(projectRoot, 'chatbot');
app.use('/chatbot', express.static(chatbotPath));

// Interactive Apple 404 for unknown frontend routes (mirrors Vercel / GitHub Pages + serve-dist).
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (req.path.startsWith('/api/')) return next();
  const accept = String(req.headers.accept || '');
  if (accept && !accept.includes('text/html') && !accept.includes('*/*')) return next();
  const notFoundPage = join(staticPath, '404.html');
  res.status(404).sendFile(notFoundPage, err => {
    if (err) next();
  });
});

function startServer(listenPort) {
  const server = http.createServer(app);
  attachRealtimeWsProxy(server);
  server.listen(listenPort, host);

  server.on('listening', () => {
    const origin = `http://${host}:${listenPort}`;
    console.log('\n🚀 Local development server running!');
    console.log(`   - Frontend: ${origin}`);
    console.log(`   - API proxy: ${origin}/api/* → ${apiTarget}`);
    console.log(
      `   - Realtime WS: ${origin.replace(/^http/, 'ws')}/api/realtime/ws → ${apiTarget.replace(/^http/, 'ws')}/api/realtime/ws`
    );
    console.log(`   - apiBaseUrl: ${getPublicBuildConfig(listenPort).apiBaseUrl}`);
    if (listenPort !== port) {
      console.warn(`   ⚠️  Port ${port} was busy; using ${listenPort} instead.`);
    }
  });

  server.on('error', err => {
    if (err.code === 'EADDRINUSE') {
      if (strictPort) {
        console.error(`❌ Port ${listenPort} is already in use and STRICT_PORT is enabled.`);
        process.exit(1);
      }
      console.warn(`⚠️  Port ${listenPort} is in use, trying port ${listenPort + 1}...`);
      startServer(listenPort + 1);
    } else {
      console.error('Failed to start server:', err.message);
      process.exit(1);
    }
  });
}

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function generateLocalFeeds() {
  const siteUrl = 'https://mangeshraut712.github.io/mangeshrautarchive';
  const posts = [...blogPosts].sort((a, b) => new Date(b.date) - new Date(a.date));
  const updatedAt = new Date().toUTCString();
  const atomUpdatedAt = new Date().toISOString();

  const rssItems = posts
    .map(post => {
      const postUrl = `${siteUrl}/blog/${post.id}`;
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${postUrl}</link>
      <guid isPermaLink="true">${postUrl}</guid>
      <pubDate>${new Date(post.publishedAt || post.date).toUTCString()}</pubDate>
      <description>${escapeXml(post.summary)}</description>
    </item>`;
    })
    .join('\n');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Mangesh Raut Technical Writings</title>
    <link>${siteUrl}/blog</link>
    <atom:link href="${siteUrl}/rss.xml" rel="self" type="application/rss+xml" />
    <description>Technical articles by Mangesh Raut (local dev feed).</description>
    <language>en-us</language>
    <lastBuildDate>${updatedAt}</lastBuildDate>
${rssItems}
  </channel>
</rss>
`;

  const atomEntries = posts
    .map(post => {
      const postUrl = `${siteUrl}/blog/${post.id}`;
      return `  <entry>
    <title>${escapeXml(post.title)}</title>
    <link href="${postUrl}" />
    <id>${escapeXml(postUrl)}</id>
    <updated>${new Date(post.updatedAt || post.publishedAt || post.date).toISOString()}</updated>
    <summary>${escapeXml(post.summary)}</summary>
  </entry>`;
    })
    .join('\n');

  const atom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Mangesh Raut Technical Writings</title>
  <link href="${siteUrl}/blog" />
  <link href="${siteUrl}/feed.xml" rel="self" />
  <id>${siteUrl}/blog</id>
  <updated>${atomUpdatedAt}</updated>
  <author><name>Mangesh Raut</name></author>
${atomEntries}
</feed>
`;

  await mkdir(distPath, { recursive: true });
  await Promise.all([
    writeFile(join(distPath, 'rss.xml'), rss, 'utf8'),
    writeFile(join(distPath, 'feed.xml'), atom, 'utf8'),
  ]);
}

async function prepareDevAssets() {
  try {
    await Promise.all([
      generateBlogPages(distPath),
      generateCaseStudyPages(distPath),
      generateLocalFeeds(),
    ]);
    console.log('📝 Generated local /blog, /case-studies, and feeds into dist/');
  } catch (error) {
    console.error('Failed to generate blog/case-study pages for local dev:', error.message);
    process.exit(1);
  }
}

prepareDevAssets()
  .then(() => startServer(port))
  .catch(error => {
    console.error('Failed to prepare local dev assets:', error.message);
    process.exit(1);
  });
