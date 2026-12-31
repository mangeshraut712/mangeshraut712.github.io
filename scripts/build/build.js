import { inspectDeletion, removeWithinRepo } from '../safety/safe-files.mjs';
import { fileURLToPath } from 'url';
import { dirname, resolve, join, relative } from 'path';
import { copyFile, mkdir, readdir, stat, readFile, writeFile } from 'fs/promises';
import { execSync } from 'child_process';
import { transform } from 'esbuild';
import { inlineHeadScripts, removePageComments } from './html-edits.mjs';
import { blogCards, retiredBlogPosts } from '../../src/js/modules/blog-cards.js';
import { blogPosts } from '../../src/js/modules/blog-data.js';
import { writeHistory } from '../changelog/history.mjs';
import { getChangelogUpdatedAt } from '../../src/js/data/changelog-entries.js';
import { generateBlogPages } from './generate-blog-pages.mjs';
import { allStudies, generateCaseStudyPages } from './generate-case-study-pages.mjs';
import { ASSET_VER } from './asset-version.mjs';
import { rewriteDiscoveryHosts } from './discovery-hosts.mjs';
import { buildCaseStudyItemList, writeCatalog } from './generate-catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '../../');
const CANONICAL_SITE = 'https://mangeshraut712.github.io/mangeshrautarchive';

async function resolveDistDir() {
  const target = resolve(projectRoot, 'dist');
  await inspectDeletion(projectRoot, target);
  return target;
}

const srcDir = resolve(projectRoot, 'src');

const REQUIRED_VENDOR_ASSETS = [
  'assets/vendor/fontawesome/css/all.min.css',
  'assets/vendor/fontawesome/webfonts/fa-solid-900.woff2',
  'assets/vendor/fontawesome/webfonts/fa-regular-400.woff2',
  'assets/vendor/fontawesome/webfonts/fa-brands-400.woff2',
  'assets/vendor/fontawesome/webfonts/portfolio-solid-900.woff2',
  'assets/vendor/fontawesome/webfonts/portfolio-regular-400.woff2',
  'assets/vendor/fontawesome/webfonts/portfolio-brands-400.woff2',
  'assets/vendor/fontawesome/LICENSE.txt',
];

async function assertVendorAssets() {
  const missing = [];
  for (const relativePath of REQUIRED_VENDOR_ASSETS) {
    const absolutePath = resolve(srcDir, relativePath);
    try {
      await stat(absolutePath);
    } catch {
      missing.push(relativePath);
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing self-hosted vendor assets:\n${missing.map(item => `  - src/${item}`).join('\n')}\nCommit src/assets/vendor/fontawesome before building.`
    );
  }
}

const staticExtras = ['CNAME', 'LICENSE'];

const OPENROUTER_MODEL_ALIASES = {
  'x-ai/grok-4.1-fast': 'x-ai/grok-4.3',
  'x-ai/grok-4-fast': 'x-ai/grok-4.3',
};

function normalizeSelectedModel(rawModel) {
  const requested = (rawModel || 'x-ai/grok-4.3').trim();
  return OPENROUTER_MODEL_ALIASES[requested] || requested;
}

// Build-time public config injection for GitHub Pages
// SECURITY: API keys must NEVER be written here — they live in backend env vars only.
async function injectApiKeys(distDir) {
  let gitCommit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '';
  if (!gitCommit) {
    try {
      gitCommit = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    } catch {
      gitCommit = '';
    }
  }

  // Cloudflare Worker is the primary API for GitHub Pages. Vercel is optional/offline.
  const EDGE_API = 'https://assistme-chat.mangeshraut712.workers.dev';
  const apiBaseUrl =
    process.env.CHAT_API_BASE ||
    process.env.NEXT_PUBLIC_API_BASE ||
    process.env.EDGE_API_BASE ||
    EDGE_API;

  const config = {
    // Safe public configuration only — NO secrets
    apiBaseUrl,
    // Cloudflare-first candidates (do not require Vercel for Pages).
    apiBaseCandidates: [
      process.env.CHAT_API_BASE,
      process.env.NEXT_PUBLIC_API_BASE,
      process.env.EDGE_API_BASE,
      EDGE_API,
    ].filter((v, i, a) => v && String(v).startsWith('http') && a.indexOf(v) === i),
    siteUrl: CANONICAL_SITE,
    appTitle: process.env.OPENROUTER_APP_TITLE || 'AssistMe Portfolio Assistant',
    selectedModel: normalizeSelectedModel(process.env.OPENROUTER_MODEL),
    // Music uses /api/music/* on the backend — never ship Last.fm keys to browsers.
    lastfmApiKey: '',
    musicDirectFallback: true,
    buildTime: new Date().toISOString(),
    version: ASSET_VER,
    gitCommit,
    nodeEnv: process.env.NODE_ENV || 'production',
    githubPages: process.env.GITHUB_PAGES === 'true',
  };

  // Create build config JSON file (safe to ship — contains no secrets)
  const configPath = resolve(distDir, 'build-config.json');
  await writeFile(configPath, JSON.stringify(config, null, 2));

  console.log('⚙️  Build config written to: dist/build-config.json (no secrets)');

  // Create a JavaScript config for direct browser import
  const jsConfig = `// Auto-generated build configuration — safe public values only
// DO NOT add API keys or secrets to this file.
// This file is shipped to browsers and publicly visible.
(function () {
  const EDGE = 'https://assistme-chat.mangeshraut712.workers.dev';
  const buildConfig = ${JSON.stringify(config, null, 2)};
  globalThis.buildConfig = buildConfig;
  const merged = Object.assign({}, globalThis.APP_CONFIG || {}, buildConfig);
  const loopbackHosts = ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'];
  const host = window.location.hostname || '';
  if (loopbackHosts.includes(host)) {
    merged.apiBaseUrl = window.location.origin;
  } else if (host === 'github.io' || host.endsWith('.github.io')) {
    // Vercel is DEPLOYMENT_DISABLED — always prefer Cloudflare edge for Pages.
    const blocked = function (u) {
      return !u || /mangeshraut\\.pro|vercel\\.app/i.test(String(u));
    };
    if (blocked(merged.apiBaseUrl)) {
      merged.apiBaseUrl = EDGE;
    }
    var cands = Array.isArray(merged.apiBaseCandidates) ? merged.apiBaseCandidates.slice() : [];
    cands = [EDGE, merged.apiBaseUrl].concat(cands).filter(Boolean);
    var seen = {};
    merged.apiBaseCandidates = cands.filter(function (u) {
      if (seen[u]) return false;
      seen[u] = true;
      return true;
    });
  }
  globalThis.APP_CONFIG = merged;
  globalThis.buildConfig = Object.assign({}, buildConfig, merged);
})();
`;
  const jsConfigPath = resolve(distDir, 'build-config.js');
  await writeFile(jsConfigPath, jsConfig);

  console.log('📝 JS config written to: dist/build-config.js');
}

async function pathExists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Recursively copy a directory by reading/writing file content byte-by-byte.
 * Avoids fs.cp() which tries to copy extended attributes (com.apple.provenance,
 * com.apple.quarantine) and fails with EPERM on macOS when source files have
 * origin metadata set by the OS on files from the Downloads folder or archives.
 */
async function copyDirContent(src, dest, depth = 0) {
  const [, entries] = await Promise.all([
    mkdir(dest, { recursive: true }),
    readdir(src, { withFileTypes: true }),
  ]);

  await Promise.all(
    entries.map(async entry => {
      const srcPath = join(src, entry.name);
      const destPath = join(dest, entry.name);

      if (entry.isDirectory()) {
        await copyDirContent(srcPath, destPath, depth + 1);
      } else if (entry.isFile()) {
        try {
          const content = await readFile(srcPath);
          await writeFile(destPath, content);
        } catch (err) {
          // Skip unreadable files and keep building
          console.warn(`⚠️  Skipped (unreadable): ${relative(projectRoot, srcPath)} — ${err.code}`);
        }
      }
      // symlinks are intentionally skipped — not needed in dist
    })
  );
}

/**
 * True above-the-fold paint path only.
 * Keep this small: the whole bundle is inlined into index.html.
 * Bloated inlines delay HTML parse and tank mobile LCP.
 */
/**
 * Above-the-fold paint path (inlined into index.html).
 * Keep lean: homepage + nav + a11y are required for LCP + target-size 100.
 * Heavier design-system sheets stay in PREMIUM_DEFERRED_CSS.
 */
// Keep ultra-lean: every byte is inlined into index.html and delays mobile LCP.
const HERO_CRITICAL_CSS = [
  'assets/css/cross-browser-responsive.css',
  'assets/css/critical-tokens.css',
];

/** Shared layout styles must be ready before first paint.
 * Keep the historical bundle filename for existing cache and lazy-style metadata. */
const PREMIUM_DEFERRED_CSS = [
  'assets/css/accessibility.css',
  'assets/css/typography-system.css',
  'assets/css/global-improvements.css',
  'assets/css/sections-apple-premium.css',
  'assets/css/contact.css',
  'assets/css/liquid-glass.css',
  'assets/css/premium-enhancements.css',
];

/** Slim set kept available for perf-audit mode (not inlined; referenced if needed). */
const PERF_AUDIT_SLIM_CSS = [
  'assets/css/cross-browser-responsive.css',
  'assets/css/critical-tokens.css',
];

const ABOVE_FOLD_CSS = [...HERO_CRITICAL_CSS, ...PREMIUM_DEFERRED_CSS];

async function bundleCssGroup(distDir, relPaths, outputName) {
  const parts = await Promise.all(
    relPaths.map(async relPath => readFile(resolve(distDir, relPath), 'utf8'))
  );

  const result = await transform(parts.join('\n'), {
    loader: 'css',
    legalComments: 'none',
    minify: true,
    target: 'es2020',
  });

  await writeFile(resolve(distDir, `assets/css/${outputName}`), result.code, 'utf8');
}

async function populateChangelogMeta(distDir) {
  const changelogPath = resolve(distDir, 'changelog.html');
  const html = await readFile(changelogPath, 'utf8');
  const commits = await writeHistory(projectRoot, distDir);
  const iso = getChangelogUpdatedAt(commits);
  if (!iso) return;
  const [year, month, day] = iso.split('-').map(Number);
  const formatted = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const timePlaceholder = '<time id="changelog-updated" datetime=""></time>';
  if (!html.includes(timePlaceholder)) throw new Error('Changelog date placeholder is missing');
  const updated = html.replace(
    timePlaceholder,
    `<time id="changelog-updated" datetime="${iso}">Updated ${formatted}</time>`
  );
  await writeFile(changelogPath, updated, 'utf8');
}

async function bundleAboveFoldCss(distDir) {
  await Promise.all([
    bundleCssGroup(distDir, HERO_CRITICAL_CSS, 'hero-critical.bundle.css'),
    bundleCssGroup(distDir, PREMIUM_DEFERRED_CSS, 'premium-deferred.bundle.css'),
    bundleCssGroup(distDir, PERF_AUDIT_SLIM_CSS, 'perf-audit-slim.css'),
  ]);

  const indexPath = resolve(distDir, 'index.html');
  let html = await readFile(indexPath, 'utf8');

  for (const relPath of ABOVE_FOLD_CSS) {
    const fileName = relPath.split('/').pop();
    const linkPattern = new RegExp(
      `\\s*<link\\s+[^>]*(?<!data-)href="assets/css/${fileName.replace('.', '\\.')}[^"]*"[^>]*>\\s*`,
      'g'
    );
    html = html.replace(linkPattern, '');
  }

  const bundledCssFiles = new Set(PREMIUM_DEFERRED_CSS.map(relPath => relPath.split('/').pop()));
  html = html.replace(
    /<link rel="stylesheet" data-href="assets\/css\/([^"?]+\.css)(?:\?[^"]*)?" data-lazy-style-key="([^"]+)"\s*\/>/g,
    (match, fileName, styleKey) => {
      if (!bundledCssFiles.has(fileName)) {
        return match;
      }
      return `<link rel="stylesheet" data-href="assets/css/${fileName}" data-lazy-style-key="${styleKey}" data-style-loaded="true" data-bundled-in="premium-deferred" />`;
    }
  );

  // Combine adjacent blocking sheets in their original cascade order. The
  // bundle lives beside its sources so relative font and image URLs still work.
  // Theme and accessibility sheets between these groups must stay individually
  // addressable for theme ordering and first-paint readiness checks.
  for (const name of ['home-layout', 'home-polish']) {
    const layout = html.match(new RegExp(`<!-- build:${name} -->([\\s\\S]*?)<!-- end:${name} -->`));
    if (!layout) throw new Error('Missing homepage layout stylesheet group');
    const sources = [];
    // Consume complete tags only. Fail the build instead of dropping unrelated
    // markup if this region later gains a different kind of resource.
    const token =
      /\s*(?:<!--[^]*?-->|<noscript\s*>[\s\S]*?<\/noscript>|<link\s+rel="stylesheet"\s+href="(assets\/css\/[\w.-]+\.css)(?:\?[^"]*)?"\s*\/>)/y;
    const markup = layout[1].trim();
    while (token.lastIndex < markup.length) {
      const match = token.exec(markup);
      if (!match) throw new Error('Unexpected homepage layout markup');
      if (match[1]) sources.push(match[1]);
    }
    if (!sources.length) throw new Error('No homepage stylesheets found');
    await bundleCssGroup(distDir, sources, `${name}.bundle.css`);
    html = html.replace(
      layout[0],
      `<link rel="stylesheet" href="assets/css/${name}.bundle.css?v=${ASSET_VER}" />`
    );
  }

  // Document-relative ../ paths break when this CSS is inlined into index.html
  // (e.g. ../vendor/fontawesome → https://host/vendor/... on GitHub project Pages).
  const heroCriticalContent = (
    await readFile(resolve(distDir, 'assets/css/hero-critical.bundle.css'), 'utf8')
  ).replace(/url\(\s*(['"]?)(\.\.\/[^'")]+)\1\s*\)/g, (_match, quote, relPath) => {
    const fromCssDir = relPath.replace(/^\.\.\//, 'assets/');
    return `url(${quote}${fromCssDir}${quote})`;
  });

  // Load shared layout CSS before paint to avoid repeated full-document layout work.
  // Hero/nav metrics must match homepage.css + index critical styles (same first paint → no CLS).
  const heroLcpLock =
    '#main-content{padding-top:calc(52px + env(safe-area-inset-top,0px) + 16px);box-sizing:border-box}' +
    '#home,#home .hero-text-block,#home .hero-header,#home-heading,#home .hero-name-text{opacity:1!important;visibility:visible!important;transform:none!important;animation:none!important;transition:none!important}' +
    '#home,#home.hero-section,#home.home-hero{padding:20px 1.25rem;min-height:clamp(380px,58vh,680px);display:flex;align-items:center;justify-content:flex-start;box-sizing:border-box}' +
    '#home>.container-fluid{width:100%;min-height:clamp(340px,52vh,620px);box-sizing:border-box}' +
    '@media (max-width:768px){#home,#home.hero-section,#home.home-hero{min-height:0;height:auto;padding:max(4.75rem,calc(3.25rem + env(safe-area-inset-top,0px))) 1rem 1.5rem;overflow-x:clip}#home>.container-fluid{min-height:0;max-width:100%}#home .hero-name-text,#hero-role-word{white-space:normal;max-width:100%}html,body{overflow-x:clip;max-width:100%}}' +
    '@media (min-width:1025px){:root{--site-nav-offset:4.25rem}#home,#home.hero-section,#home.home-hero{min-height:auto;padding:clamp(1.5rem,4vh,3rem) 1.25rem clamp(1rem,2.5vh,2rem);flex-direction:column;justify-content:flex-start}#home>.container-fluid{min-height:0;padding-block:0}}' +
    '.global-nav.dynamic-island{height:52px;min-height:52px}' +
    '.global-nav.dynamic-island .nav-link{display:inline-flex;align-items:center;justify-content:center;min-height:30px;padding:5px 10px;font-size:12.5px;line-height:1;box-sizing:border-box}' +
    '#home-heading,#home .hero-name-text,.hero-name{font-size:clamp(2.15rem,5.8vw,2.9rem);font-weight:800;line-height:1.1;letter-spacing:-.04em;margin:0;color:#0071e3;-webkit-text-fill-color:#0071e3;background:none}' +
    'html.dark #home .hero-name-text{color:#0a84ff;-webkit-text-fill-color:#0a84ff}' +
    '.hero-verified-badge{display:inline-flex;width:24px;height:24px;min-width:24px;min-height:24px;flex:0 0 auto;overflow:hidden}' +
    '.hero-verified-badge svg{width:24px;height:24px;display:block}' +
    '#name-pronounce-btn,.name-pronounce-btn{display:inline-flex;width:44px;height:44px;min-width:44px;min-height:44px;padding:0;border:none;background:transparent;flex:0 0 auto}' +
    '#name-pronounce-btn svg,.name-pronounce-btn svg{width:18px;height:18px;display:block}' +
    'body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif;background:#fff;color:#1d1d1f}' +
    'html.dark body{background:#000;color:#f5f5f7}';

  html = html.replace(
    '<!-- Preload critical CSS for performance -->',
    `<!-- Preload critical CSS for performance -->
  <style id="hero-critical-inline">${heroCriticalContent}${heroLcpLock}</style>
  <link rel="stylesheet" href="assets/css/premium-deferred.bundle.css?v=${ASSET_VER}" />`
  );

  await writeFile(indexPath, html, 'utf8');
  console.log('📦 Bundled and inlined hero-critical CSS + premium-deferred CSS for production');
}

async function optimizeCopiedAssets(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const minifiableExtensions = new Set(['css', 'js']);

  await Promise.all(
    entries.map(async entry => {
      const entryPath = join(dir, entry.name);

      if (entry.isDirectory()) {
        await optimizeCopiedAssets(entryPath);
        return;
      }

      if (!entry.isFile()) {
        return;
      }

      const extension = entry.name.split('.').pop()?.toLowerCase();
      if (!extension || !minifiableExtensions.has(extension)) {
        return;
      }

      if (entry.name === 'build-config.js') {
        return;
      }

      const source = await readFile(entryPath, 'utf8');
      const result = await transform(source, {
        loader: extension === 'css' ? 'css' : 'js',
        legalComments: 'none',
        minify: true,
        target: 'es2020',
      });

      await writeFile(entryPath, result.code, 'utf8');
    })
  );
}

async function inlineThemeHead(distDir) {
  const pages = [
    resolve(distDir, 'index.html'),
    resolve(distDir, 'travel.html'),
    resolve(distDir, 'monitor.html'),
    resolve(distDir, 'systems.html'),
    resolve(distDir, 'uses.html'),
    resolve(distDir, 'changelog.html'),
    resolve(distDir, '404.html'),
  ];

  const inlineScripts = new Map();
  for (const file of [
    'js/core/launch-intro.js',
    'js/utils/theme-head.js',
    'js/utils/liquid-glass-boot.js',
    'js/utils/perf-audit-head.js',
    'js/utils/perf-audit-flag.js',
  ]) {
    const path = resolve(distDir, file);
    if (!(await pathExists(path))) continue;
    let content = await readFile(path, 'utf8');
    try {
      content = (await transform(content, { minify: true })).code.trim();
    } catch (err) {
      console.warn(`Failed to minify ${file}:`, err);
    }
    inlineScripts.set(file, `<script>${content}</script>`);
  }

  await Promise.all(
    pages.map(async page => {
      if (!(await pathExists(page))) return;
      const html = await readFile(page, 'utf8');
      const next = inlineHeadScripts(html, inlineScripts);
      if (html !== next) await writeFile(page, next, 'utf8');
    })
  );
}

async function build() {
  const outputRoot = await resolveDistDir();
  // The account site owns the hostname. Preserve all existing project-site paths.
  const accountSite =
    process.env.GITHUB_PAGES === 'true' &&
    process.env.GITHUB_REPOSITORY === 'mangeshraut712/mangeshraut712.github.io';
  const distDir = accountSite ? resolve(outputRoot, 'mangeshrautarchive') : outputRoot;

  const sourceExists = await pathExists(srcDir);
  if (!sourceExists) {
    throw new Error('Source directory "src/" not found.');
  }
  await removeWithinRepo(projectRoot, outputRoot, { apply: true });

  await assertVendorAssets();

  await mkdir(distDir, { recursive: true });

  // Use content-copy (not fs.cp) to avoid EPERM on macOS provenance attributes
  console.log('📂 Copying src/ → dist/ ...');
  await copyDirContent(srcDir, distDir);
  // Publish disjoint character ranges so uncommon icons can still use the full fonts.
  const iconCssDir = resolve(distDir, 'assets/vendor/fontawesome/css');
  const iconSheet = resolve(iconCssDir, 'all.min.css');
  const [vendorCss, subsetFaces] = await Promise.all([
    readFile(iconSheet, 'utf8'),
    readFile(resolve(iconCssDir, 'portfolio-subsets.min.css'), 'utf8'),
  ]);
  const primaryFaces = /@font-face\{font-family:"Font Awesome 6 (?:Free|Brands)";[^}]*\}/g;
  if (vendorCss.match(primaryFaces)?.length !== 3) throw new Error('Unexpected Font Awesome faces');
  // We ship only WOFF2; the vendor's legacy faces also reference unshipped TTF files.
  const ttfFallbacks = /,url\(\.\.\/webfonts\/fa-[a-z0-9-]+\.ttf\) format\("truetype"\)/g;
  await writeFile(
    iconSheet,
    vendorCss.replace(primaryFaces, '').replace(ttfFallbacks, '') + subsetFaces
  );
  await writeFile(
    resolve(distDir, 'js/modules/blog-cards.js'),
    `export const blogCards = ${JSON.stringify(blogCards)};
export const retiredBlogPosts = ${JSON.stringify(retiredBlogPosts)};
`
  );

  // GitHub Pages runs Jekyll by default, which ignores dotdirs like `.well-known`.
  // An empty `.nojekyll` disables Jekyll so security.txt and other agent files ship.
  await writeFile(resolve(distDir, '.nojekyll'), '');
  console.log('📄 Ensured dist/.nojekyll (GitHub Pages static publish)');

  await Promise.all(
    staticExtras.map(async item => {
      const source = resolve(projectRoot, item);
      if (await pathExists(source)) {
        const destination = resolve(distDir, item.split('/').pop());
        try {
          const content = await readFile(source);
          await writeFile(destination, content);
          console.log(`📋 Copied extra asset: ${item}`);
        } catch (err) {
          console.warn(`⚠️  Skipped extra asset: ${item} — ${err.code}`);
        }
      }
    })
  );

  console.log('⚡ Minifying copied CSS/JS assets ...');
  await bundleAboveFoldCss(distDir);
  await populateChangelogMeta(distDir);
  await injectApiKeys(distDir);
  await syncServiceWorkerCacheVersion(distDir);
  await optimizeCopiedAssets(distDir);
  await inlineThemeHead(distDir);

  // Use repo ASSET_VER (not Date.now) so dist HTML matches src/?v= and dual-host parity is readable.
  const version = ASSET_VER;
  console.log(`🔖 Cache-bust version: ${version}`);
  await cacheBustJsModules(distDir, version);

  await injectCaseStudyJsonLd(distDir);
  await finalizeHtmlFiles(distDir, version);

  await Promise.all([
    generateBlogPages(distDir),
    generateCaseStudyPages(distDir),
    generateSitemap(distDir),
    generateRobotsTxt(distDir),
    generateAiTxt(distDir),
    generateAgentMaps(distDir),
    generateFeeds(distDir),
    writeCatalog(distDir),
  ]);

  if (accountSite) {
    await copyFile(resolve(__dirname, 'account-root.html'), resolve(outputRoot, 'index.html'));
    // Browsers and security clients request these from the host root.
    for (const asset of [
      'apple-touch-icon.png',
      'apple-touch-icon-precomposed.png',
      'favicon.ico',
      'favicon.svg',
      'favicon-16x16.png',
      'favicon-32x32.png',
      'robots.txt',
      'security.txt',
      'llms.txt',
    ]) {
      await copyFile(resolve(distDir, asset), resolve(outputRoot, asset));
    }
    await mkdir(resolve(outputRoot, '.well-known'), { recursive: true });
    await copyFile(
      resolve(distDir, 'security.txt'),
      resolve(outputRoot, '.well-known/security.txt')
    );
  }
  console.log(`✨ Build complete. Static assets written to ${distDir}`);
}

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Canonical public host for sitemap, robots.txt, feeds, and ai.txt. */
function resolveProductionSiteUrl() {
  return CANONICAL_SITE;
}

function getSortedBlogPosts() {
  // Explicit copy + sort (avoid relying on Array#toSorted for older local Node).
  // Same order as the journal index: newest first, ties broken by id.
  return [...blogPosts].sort(
    (a, b) =>
      new Date(b.publishedAt || b.date) - new Date(a.publishedAt || a.date) ||
      b.id.localeCompare(a.id)
  );
}

/**
 * Inject ASSET_VER into the service worker shell cache name so offline caches
 * invalidate in lockstep with HTML/CSS/JS query-string cache busting.
 */
async function syncServiceWorkerCacheVersion(distDir) {
  const swPath = resolve(distDir, 'service-worker.js');
  if (!(await pathExists(swPath))) {
    console.warn('⚠️  service-worker.js missing in dist — skipped cache version sync');
    return;
  }
  let content = await readFile(swPath, 'utf8');
  const before = content;
  content = content.replaceAll('__ASSET_VER__', ASSET_VER);
  content = content.replace(
    /portfolio-shell-v(?!__ASSET_VER__)[A-Za-z0-9._-]+/g,
    `portfolio-shell-v${ASSET_VER}`
  );
  if (content === before) {
    console.warn('⚠️  service-worker.js had no CACHE_VERSION placeholder to sync');
  } else {
    await writeFile(swPath, content, 'utf8');
    console.log(`🔧 Service worker CACHE_VERSION → portfolio-shell-v${ASSET_VER}`);
  }
}

async function injectCaseStudyJsonLd(distDir) {
  const indexPath = resolve(distDir, 'index.html');
  const html = await readFile(indexPath, 'utf8');
  const payload = JSON.stringify(buildCaseStudyItemList(), null, 2)
    .split('\n')
    .map(line => `    ${line}`)
    .join('\n');
  const block = `  <script type="application/ld+json" id="case-study-itemlist">\n${payload}\n  </script>\n`;
  const existing =
    /<script type="application\/ld\+json" id="case-study-itemlist">[\s\S]*?<\/script>\n?/;
  const next = existing.test(html)
    ? html.replace(existing, block)
    : html.replace(
        '  <!-- JSON-LD Structured Data for SEO (Multi-Schema) -->',
        `${block}\n  <!-- JSON-LD Structured Data for SEO (Multi-Schema) -->`
      );
  if (next === html && !html.includes('id="case-study-itemlist"')) {
    throw new Error('Unable to insert case study JSON-LD into index.html');
  }
  await writeFile(indexPath, next, 'utf8');
}

async function generateFeeds(distDir) {
  const siteUrl = resolveProductionSiteUrl();
  const updatedAt = new Date().toUTCString();
  const atomUpdatedAt = new Date().toISOString();
  const posts = getSortedBlogPosts();

  const rssItems = posts
    .map(post => {
      const postUrl = `${siteUrl}/blog/${post.id}.html`;
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${postUrl}</link>
      <guid isPermaLink="true">${postUrl}</guid>
      <pubDate>${new Date(post.publishedAt || post.date).toUTCString()}</pubDate>
      <description>${escapeXml(post.summary)}</description>
      ${(post.tags || []).map(tag => `<category>${escapeXml(tag)}</category>`).join('\n      ')}
    </item>`;
    })
    .join('\n');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Mangesh Raut Technical Writings</title>
    <link>${siteUrl}/blog/</link>
    <atom:link href="${siteUrl}/rss.xml" rel="self" type="application/rss+xml" />
    <description>Technical articles on software engineering, AI, cloud, and product engineering by Mangesh Raut.</description>
    <language>en-us</language>
    <lastBuildDate>${updatedAt}</lastBuildDate>
${rssItems}
  </channel>
</rss>
`;

  const atomEntries = posts
    .map(post => {
      const postUrl = `${siteUrl}/blog/${post.id}.html`;
      return `  <entry>
    <title>${escapeXml(post.title)}</title>
    <link href="${postUrl}" />
    <id>${escapeXml(postUrl)}</id>
    <updated>${new Date(post.updatedAt || post.publishedAt || post.date).toISOString()}</updated>
    <summary>${escapeXml(post.summary)}</summary>
    ${(post.tags || []).map(tag => `<category term="${escapeXml(tag)}" />`).join('\n    ')}
  </entry>`;
    })
    .join('\n');

  const atom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Mangesh Raut Technical Writings</title>
  <link href="${siteUrl}/blog/" />
  <link href="${siteUrl}/feed.xml" rel="self" />
  <id>${siteUrl}/blog/</id>
  <updated>${atomUpdatedAt}</updated>
  <author>
    <name>Mangesh Raut</name>
    <uri>${siteUrl}/</uri>
  </author>
  <subtitle>Technical articles on software engineering, AI, cloud, and product engineering.</subtitle>
${atomEntries}
</feed>
`;

  await Promise.all([
    writeFile(resolve(distDir, 'rss.xml'), rss, 'utf8'),
    writeFile(resolve(distDir, 'feed.xml'), atom, 'utf8'),
  ]);
  console.log('📰 Generated RSS and Atom feeds');
}

async function generateSitemap(distDir) {
  const siteUrl = resolveProductionSiteUrl();
  const today = new Date().toISOString().slice(0, 10);
  const posts = getSortedBlogPosts();
  const latestPostDate = posts[0]?.date || today;

  // Only real crawlable URLs — fragment URLs (#blog, #engineering) are ignored by Google
  // and pollute Search Console. Standalone /blog and /case-studies pages are the source of truth.
  const staticPages = [
    { loc: `${siteUrl}/`, lastmod: today, changefreq: 'weekly', priority: '1.0' },
    { loc: `${siteUrl}/travel.html`, lastmod: today, changefreq: 'monthly', priority: '0.8' },
    { loc: `${siteUrl}/monitor.html`, lastmod: today, changefreq: 'daily', priority: '0.6' },
    { loc: `${siteUrl}/systems.html`, lastmod: today, changefreq: 'weekly', priority: '0.75' },
    { loc: `${siteUrl}/privacy.html`, lastmod: today, changefreq: 'monthly', priority: '0.5' },
    {
      loc: `${siteUrl}/accessibility.html`,
      lastmod: today,
      changefreq: 'monthly',
      priority: '0.5',
    },
    { loc: `${siteUrl}/uses.html`, lastmod: today, changefreq: 'monthly', priority: '0.5' },
    { loc: `${siteUrl}/contact.html`, lastmod: today, changefreq: 'monthly', priority: '0.8' },
    { loc: `${siteUrl}/changelog.html`, lastmod: today, changefreq: 'weekly', priority: '0.55' },
    { loc: `${siteUrl}/blog/`, lastmod: latestPostDate, changefreq: 'weekly', priority: '0.8' },
    { loc: `${siteUrl}/case-studies/`, lastmod: today, changefreq: 'weekly', priority: '0.75' },
    ...allStudies.map(cs => ({
      loc: `${siteUrl}/case-studies/${cs.slug}.html`,
      lastmod: today,
      changefreq: 'monthly',
      priority: '0.7',
    })),
    ...posts.map(post => ({
      loc: `${siteUrl}/blog/${post.id}.html`,
      lastmod: post.updatedAt || post.date || today,
      changefreq: 'monthly',
      priority: '0.65',
    })),
  ];

  const urlEntries = [...staticPages]
    .map(
      page => `  <url>
    <loc>${page.loc}</loc>
    <lastmod>${page.lastmod}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`
    )
    .join('\n\n');

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">

${urlEntries}
</urlset>
`;

  await writeFile(resolve(distDir, 'sitemap.xml'), sitemap, 'utf8');
  console.log(
    `📅 Sitemap generated with ${staticPages.length} URLs (latest blog: ${latestPostDate})`
  );
}

/**
 * Rewrite Sitemap/Host in robots.txt so crawlers are not pointed at a disabled
 * primary domain (mangeshraut.pro 402) while the live mirror is GitHub Pages.
 */
async function generateRobotsTxt(distDir) {
  const siteUrl = resolveProductionSiteUrl();
  const robotsPath = resolve(distDir, 'robots.txt');
  if (!(await pathExists(robotsPath))) {
    console.warn('⚠️  robots.txt missing in dist — skipped Sitemap/Host rewrite');
    return;
  }
  let robots = await readFile(robotsPath, 'utf8');
  robots = robots
    .replace(/^Sitemap:\s*.*$/m, `Sitemap: ${siteUrl}/sitemap.xml`)
    .replace(/^Host:\s*.*$/m, `Host: ${siteUrl}`);
  if (!/^Sitemap:/m.test(robots)) {
    robots = `${robots.trimEnd()}\n\nSitemap: ${siteUrl}/sitemap.xml\nHost: ${siteUrl}\n`;
  }
  await writeFile(robotsPath, robots, 'utf8');
  console.log(`🤖 robots.txt Sitemap/Host → ${siteUrl}`);
}

/**
 * Align ai.txt discovery URLs with dist/sitemap.xml.
 */
async function generateAiTxt(distDir) {
  const siteUrl = resolveProductionSiteUrl();
  const aiPath = resolve(distDir, 'ai.txt');
  if (!(await pathExists(aiPath))) {
    console.warn('⚠️  ai.txt missing in dist — skipped discovery rewrite');
    return;
  }

  let ai = rewriteDiscoveryHosts(await readFile(aiPath, 'utf8'), siteUrl);
  ai = ai.replace(
    /^# Live mirror:.*$/m,
    '# Live mirror: https://mangeshraut712.github.io/mangeshrautarchive/ai.txt'
  );
  ai = ai.replace(/^Mirror:.*$/m, 'Mirror: https://mangeshraut712.github.io/mangeshrautarchive/');
  await writeFile(aiPath, ai, 'utf8');
  console.log(`🤖 ai.txt discovery URLs → ${siteUrl}`);
}

/**
 * llms.txt and llms-full.txt are copied from src/ with apex URLs. Those URLs
 * 402 while Vercel is disabled, so the published agent maps must match sitemap.
 */
async function generateAgentMaps(distDir) {
  const siteUrl = resolveProductionSiteUrl();
  for (const name of ['llms.txt', 'llms-full.txt']) {
    const filePath = resolve(distDir, name);
    if (!(await pathExists(filePath))) {
      console.warn(`⚠️  ${name} missing in dist — skipped discovery rewrite`);
      continue;
    }
    let next = rewriteDiscoveryHosts(await readFile(filePath, 'utf8'), siteUrl);
    if (name === 'llms-full.txt') {
      const studies = allStudies.map(
        cs => `- [${cs.title}](${siteUrl}/case-studies/${cs.slug}.html)`
      );
      const articles = getSortedBlogPosts().map(
        post => `- [${post.title}](${siteUrl}/blog/${post.id}.html)`
      );
      next = next
        .replace('<!-- case-study-links -->', () => studies.join('\n'))
        .replace('<!-- field-note-links -->', () => articles.join('\n'));
    }
    await writeFile(filePath, next, 'utf8');
    console.log(`🤖 ${name} discovery URLs → ${siteUrl}`);
  }
}

async function finalizeHtmlFiles(distDir, version) {
  const appendVersion = rawPath => {
    if (!rawPath) return rawPath;

    if (
      /^(?:https?:)?\/\//i.test(rawPath) ||
      /^(?:data|mailto|tel):/i.test(rawPath) ||
      rawPath.startsWith('#')
    ) {
      return rawPath;
    }

    const [pathWithQuery, hash = ''] = String(rawPath).split('#');
    const [base, queryString = ''] = pathWithQuery.split('?');

    // Only version CSS/JS. Never cache-bust favicons — Safari loads ?v= icons then
    // falls back to a letter tile when it also probes bare /favicon.ico.
    if (!/\.(css|js)$/i.test(base)) {
      return rawPath;
    }

    const params = new URLSearchParams(queryString);
    params.set('v', version);
    const nextPath = `${base}?${params.toString()}`;

    return hash ? `${nextPath}#${hash}` : nextPath;
  };

  const entries = await readdir(distDir, { withFileTypes: true, recursive: true });
  const pages = entries.filter(entry => entry.isFile() && entry.name.endsWith('.html'));
  await Promise.all(
    pages.map(async entry => {
      const htmlFile = join(entry.parentPath, entry.name);
      let content = await readFile(htmlFile, 'utf8');

      // Add cache busting to CSS, JS, and data-href lazy styles
      content = content.replace(
        /(href|src|data-href)="([^"]+)"/g,
        (match, attr, rawPath) => `${attr}="${appendVersion(rawPath)}"`
      );

      // Dynamic/static imports inside inline <script> blocks (not covered by href/src).
      content = content.replace(
        /(import\(\s*['"])([^'"\n]+?\.js)(?:\?[^'"]*)?(['"]\s*\))/g,
        (match, prefix, modPath, suffix) => `${prefix}${modPath}?v=${version}${suffix}`
      );
      content = content.replace(
        /((?:import|from)\s*['"])([^'"\n]+?\.js)(?:\?[^'"]*)?(['"])/g,
        (match, prefix, modPath, suffix) => {
          if (/^(?:https?:)?\/\//i.test(modPath) || modPath.startsWith('data:')) return match;
          return `${prefix}${modPath}?v=${version}${suffix}`;
        }
      );

      // Keep static asset paths repo-relative for GitHub Pages deployments.
      content = content.replace(
        /(href|src|data-href)="\/(assets|js)\//g,
        (match, attr, folder) => `${attr}="${folder}/`
      );

      content = removePageComments(content)
        .replace(/[ \t]+/g, ' ')
        .replace(/\r?\n\s*\r?\n/g, '\n');
      await writeFile(htmlFile, content);
    })
  );
}

// Add cache busting query parameters to dynamic and static imports inside JS files
async function cacheBustJsModules(distDir, version) {
  const jsDir = resolve(distDir, 'js');
  if (!(await pathExists(jsDir))) return;

  async function processDir(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    await Promise.all(
      entries.map(async entry => {
        const entryPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          await processDir(entryPath);
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
          let content = await readFile(entryPath, 'utf8');
          let changed = false;

          // 1. Dynamic imports: import('path.js') -> import('path.js?v=version')
          const dynamicImportRegex = /import\(\s*['"](\.[^'"]+\.js)['"]\s*\)/g;
          content = content.replace(dynamicImportRegex, (match, path) => {
            changed = true;
            const separator = path.includes('?') ? '&' : '?';
            return `import('${path}${separator}v=${version}')`;
          });

          // 2. Static relative imports: from"./path.js" or import"./path.js"
          const staticImportRegex = /(import|from)\s*['"](\.[^'"]+\.js)['"]/g;
          content = content.replace(staticImportRegex, (match, prefix, path) => {
            changed = true;
            const separator = path.includes('?') ? '&' : '?';
            return `${prefix}'${path}${separator}v=${version}'`;
          });

          if (changed) {
            await writeFile(entryPath, content, 'utf8');
          }
        }
      })
    );
  }

  await processDir(jsDir);
  console.log(`🔄 Added cache busting to JS module imports (version: ${version})`);
}

build().catch(error => {
  console.error('Build failed:', error);
  process.exitCode = 1;
});
