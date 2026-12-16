import { mkdir, writeFile } from 'fs/promises';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { upstreamStudies } from '../../src/js/data/upstream-studies.js';
import { caseStudies } from '../../src/js/modules/case-studies-data.js';
import { SITE_URL as CANONICAL_SITE_URL } from '../../src/js/data/portfolio-public-data.js';
import {
  APPLE_TOUCH_ICON_180,
  ASSET_VER,
  GITHUB_PAGES_ORIGIN,
  PWA_ICON_192,
  PWA_ICON_512,
  fontAwesomeStylesheet,
  faviconLinks,
  pagesIconUrl,
} from './asset-version.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Public discovery metadata follows the confirmed static-site canonical URL.
// OpenRouter configuration must not redirect it to an unavailable app host.
const SITE_URL = CANONICAL_SITE_URL.replace(/\/$/, '');
const ASSET_PREFIX = '..';
export const allStudies = [...upstreamStudies, ...caseStudies];

function escapeHTML(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMetrics(cs) {
  if (!cs.metrics?.length) return '';
  return `<div class="case-study-metrics">${cs.metrics
    .map(
      m => `<div class="case-study-metric lg-glass-card">
        <strong${String(m.value).length > 8 ? ' class="case-study-metric-value--long"' : ''}>${escapeHTML(m.value)}</strong>
        <span>${escapeHTML(m.label)}</span>
      </div>`
    )
    .join('')}</div>`;
}

function renderVideo(cs) {
  if (!cs.videoUrl) return '';
  const label = cs.videoLabel || 'Watch demo';
  return `<div class="case-study-video lg-glass-card">
    <p class="systems-eyebrow">Demo</p>
    <a class="case-study-video-link" href="${escapeHTML(cs.videoUrl)}" target="_blank" rel="noopener noreferrer">
      <i class="fab fa-youtube" aria-hidden="true"></i>
      ${escapeHTML(label)}
    </a>
  </div>`;
}

function renderNavigation(title, directory = false) {
  return `
    <nav class="monitor-page-nav case-study-nav" aria-label="Case study navigation">
      <div class="monitor-page-nav__left">
        <a class="monitor-page-nav__home" href="${ASSET_PREFIX}/" aria-label="Home">
          <img src="${ASSET_PREFIX}/assets/images/profile-icon.png" alt="" width="28" height="28" />
        </a>
        <a class="monitor-page-nav__back" aria-label="Back to ${directory ? 'Projects' : 'Systems notebook'}" href="${ASSET_PREFIX}/${directory ? '#projects' : 'systems.html#projects'}">
          <i class="fas fa-chevron-left" aria-hidden="true"></i>
          <span>${directory ? 'Projects' : 'Notebook'}</span>
        </a>
      </div>
      <div class="monitor-page-nav__brand">
        <span class="monitor-page-nav__kicker">${directory ? 'Portfolio' : 'Case study'}</span>
        <span class="monitor-page-nav__label">${escapeHTML(title)}</span>
      </div>
      <div class="monitor-page-nav__actions">
        <button id="theme-toggle" class="monitor-page-nav__theme" type="button" aria-label="Toggle theme">
          <span id="theme-toggle-icon" aria-hidden="true"></span>
        </button>
      </div>
    </nav>`;
}

function renderCaseStudyBody(cs) {
  return `
    ${renderNavigation(cs.title)}
    <main class="systems-container case-study-page" id="main-content">
      <header class="case-study-header">
        <p class="systems-eyebrow">Project story</p>
        <h1>${escapeHTML(cs.title)}</h1>
        <p class="case-study-tagline">${escapeHTML(cs.tagline)}</p>
        <div class="case-study-evidence-bar">
          ${cs.prUrl ? `<a href="${escapeHTML(cs.prUrl)}">Merged pull request</a>` : ''}
          ${cs.repoUrl ? `<a href="${escapeHTML(cs.repoUrl)}" target="_blank" rel="noopener noreferrer">Repository</a>` : ''}
          ${cs.sourceUrl ? `<a href="${escapeHTML(cs.sourceUrl)}" target="_blank" rel="noopener noreferrer">Inspect source</a>` : ''}
          ${cs.demoUrl ? `<a href="${escapeHTML(cs.demoUrl)}" target="_blank" rel="noopener noreferrer">Live demo</a>` : ''}
          ${cs.architectureAnchor ? `<a href="${ASSET_PREFIX}/${escapeHTML(cs.architectureAnchor)}">Architecture</a>` : ''}
          ${cs.blogHref ? `<a href="${ASSET_PREFIX}/${escapeHTML(cs.blogHref)}">Related writing</a>` : ''}
        </div>
      </header>

      ${renderMetrics(cs)}
      ${renderVideo(cs)}

      <article class="case-study-story lg-glass-card">
        ${
          cs.sections
            ? cs.sections
                .map(
                  ([heading, text]) =>
                    `<div class="case-study-step"><h2>${escapeHTML(heading)}</h2><p>${escapeHTML(text)}</p></div>`
                )
                .join('')
            : `<div class="case-study-step" id="architecture"><h2>Problem</h2><p>${escapeHTML(cs.problem)}</p></div>
        <div class="case-study-step"><h2>Why existing solutions fail</h2><p>${escapeHTML(cs.whyExistingFail)}</p></div>
        <div class="case-study-step"><h2>My approach</h2><p>${escapeHTML(cs.approach)}</p></div>
        <div class="case-study-step"><h2>Tradeoffs</h2><p>${escapeHTML(cs.tradeoffs)}</p></div>
        <div class="case-study-step"><h2>Results</h2><ul>${cs.results.map(r => `<li>${escapeHTML(r)}</li>`).join('')}</ul></div>
        <div class="case-study-step"><h2>What I would improve</h2><ul>${cs.improvements.map(r => `<li>${escapeHTML(r)}</li>`).join('')}</ul></div>
        <div class="case-study-stack">${cs.stack.map(s => `<span>${escapeHTML(s)}</span>`).join('')}</div>`
        }

      </article>

      ${
        cs.sections
          ? `<nav aria-label="More upstream case studies"><h2>More upstream fixes</h2><ul>${upstreamStudies
              .filter(other => other.slug !== cs.slug)
              .map(
                other =>
                  `<li><a href="./${escapeHTML(other.slug)}.html">${escapeHTML(other.title)}</a></li>`
              )
              .join('')}</ul></nav>`
          : ''
      }

      <footer class="systems-footer-links">
        <a href="./">All case studies</a>
        <a href="${ASSET_PREFIX}/#projects">All projects</a>
        <a href="${ASSET_PREFIX}/">Portfolio home</a>
        <a href="../privacy.html">Privacy</a>
        <a href="../accessibility.html">Accessibility</a>
      </footer>
    </main>
  `;
}

function renderDirectory() {
  const items = allStudies.map(study => {
    const upstream = upstreamStudies.includes(study);
    const repo = (study.prUrl || study.repoUrl || '')
      .replace('https://github.com/', '')
      .split('/pull/')[0];
    const keywords = [repo, ...(study.stack || [])].join(' ');
    return `<li data-kind="${upstream ? 'upstream' : 'project'}" data-keywords="${escapeHTML(keywords)}">
      <a href="./${escapeHTML(study.slug)}.html">
        <span class="study-kind">${upstream ? 'Open source' : 'Project'}</span>
        <div>
          <h2>${escapeHTML(study.title)}</h2>
          <p>${escapeHTML(study.tagline)}</p>
        </div>
        <span class="study-chevron" aria-hidden="true">›</span>
      </a>
    </li>`;
  });
  return `${renderNavigation('Case studies', true)}
    <main class="systems-container study-directory" id="main-content">
      <header class="case-study-header">
        <h1>Case studies</h1>
        <p class="case-study-tagline">How I built my projects and fixed bugs in open-source software.</p>
      </header>
      <div class="study-tools" hidden>
        <input type="search" id="study-search" aria-label="Search case studies" placeholder="Search topics, tools or repos" />
        <div role="group" aria-label="Filter case studies">
          <button type="button" data-filter="all" aria-pressed="true">All</button>
          <button type="button" data-filter="project" aria-pressed="false">Projects</button>
          <button type="button" data-filter="upstream" aria-pressed="false">Open source</button>
        </div>
        <span role="status" id="study-count"></span>
        <button type="button" id="study-reset" hidden>Clear filters</button>
      </div>
      <ul class="study-list">${items.join('')}</ul>
      <footer class="systems-footer-links">
        <a href="../#projects">All projects</a>
        <a href="../systems.html">Systems notebook</a>
        <a href="../privacy.html">Privacy</a>
        <a href="../accessibility.html">Accessibility</a>
      </footer>
    </main>
    <script type="module" src="../js/modules/study-directory.js?v=${ASSET_VER}"></script>`;
}

function pageShell({ title, description, canonical, body, directory = false }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/foundation.css?v=${ASSET_VER}" />
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="description" content="${escapeHTML(description)}" />
    <meta name="author" content="Mangesh Raut" />
    <link rel="canonical" href="${canonical}" />
    <title>${escapeHTML(title)}</title>
    <meta property="og:type" content="${directory ? 'website' : 'article'}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:title" content="${escapeHTML(title)}" />
    <meta property="og:description" content="${escapeHTML(description)}" />
    <meta property="og:image" content="${GITHUB_PAGES_ORIGIN}/assets/images/home.png" />
    <meta property="og:image:width" content="3024" />
    <meta property="og:image:height" content="1722" />
    <meta property="og:image:alt" content="${escapeHTML(title)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHTML(title)}" />
    <meta name="twitter:description" content="${escapeHTML(description)}" />
    <meta name="twitter:image" content="${GITHUB_PAGES_ORIGIN}/assets/images/home.png" />
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "${directory ? 'CollectionPage' : 'TechArticle'}",
        "headline": "${escapeHTML(title)}",
        "description": "${escapeHTML(description)}",
        "url": "${canonical}",
        "image": "${GITHUB_PAGES_ORIGIN}/assets/images/home.png",
        "author": {
          "@type": "Person",
          "name": "Mangesh Raut",
          "url": "${SITE_URL}/"
        },
        "publisher": {
          "@type": "Person",
          "name": "Mangesh Raut",
          "url": "${SITE_URL}/"
        }
      }
    </script>
    ${faviconLinks('../')}
    <link rel="apple-touch-icon" href="${pagesIconUrl(APPLE_TOUCH_ICON_180)}" sizes="180x180" />
    <link rel="apple-touch-icon-precomposed" href="${pagesIconUrl(APPLE_TOUCH_ICON_180)}" sizes="180x180" />
    <link rel="apple-touch-icon" href="${pagesIconUrl(PWA_ICON_192)}" sizes="192x192" />
    <link rel="apple-touch-icon-precomposed" href="${pagesIconUrl(PWA_ICON_192)}" sizes="192x192" />
    <link rel="apple-touch-icon" href="${pagesIconUrl(PWA_ICON_512)}" sizes="512x512" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/apple-design-system.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/sitewide-design-system.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/monitor.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/liquid-glass.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/systems.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/theme-solid-surfaces.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/accessibility.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/apple-platform-features.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/chrome-surfaces.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${ASSET_PREFIX}/assets/css/ux-polish-fixes.css?v=${ASSET_VER}" />
    <link rel="stylesheet" href="${fontAwesomeStylesheet(ASSET_PREFIX)}" media="print" onload="this.media='all'" />
    <noscript><link rel="stylesheet" href="${fontAwesomeStylesheet(ASSET_PREFIX)}" /></noscript>
    <script src="${ASSET_PREFIX}/js/utils/liquid-glass-boot.js?v=${ASSET_VER}"></script>
    <script src="${ASSET_PREFIX}/js/utils/theme-head.js?v=${ASSET_VER}"></script>
    <script src="${ASSET_PREFIX}/js/utils/deferred-analytics.js?v=${ASSET_VER}" defer></script>
  </head>
  <body class="systems-page case-study-standalone">
    <div class="skip-links" role="navigation" aria-label="Skip links">
      <a href="#main-content" class="skip-link">Skip to main content</a>
    </div>
    ${body}
    <script type="module" src="${ASSET_PREFIX}/js/core/subpage-chrome.js?v=${ASSET_VER}"></script>
    <script type="module" src="${ASSET_PREFIX}/js/utils/theme.js"></script>
  </body>
</html>`;
}

export async function generateCaseStudyPages(distDir) {
  const outDir = resolve(distDir, 'case-studies');
  await mkdir(outDir, { recursive: true });

  await writeFile(
    resolve(outDir, 'index.html'),
    pageShell({
      title: 'Case studies | Mangesh Raut',
      description:
        'Explore engineering projects and open-source fixes by Mangesh Raut. Search by topic, technology or repository.',
      canonical: `${SITE_URL}/case-studies/`,
      body: renderDirectory(),
      directory: true,
    })
  );

  await Promise.all(
    allStudies.map(async cs => {
      const canonical = `${SITE_URL}/case-studies/${cs.slug}.html`;
      const html = pageShell({
        title: `${cs.title} | Mangesh Raut`,
        description: cs.tagline,
        canonical,
        body: renderCaseStudyBody(cs),
      });
      await writeFile(resolve(outDir, `${cs.slug}.html`), html, 'utf8');
    })
  );

  console.log(`📐 Generated ${allStudies.length} case studies and directory in case-studies/`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const distDir = resolve(__dirname, '../../dist');
  generateCaseStudyPages(distDir).catch(error => {
    console.error(error);
    process.exit(1);
  });
}
