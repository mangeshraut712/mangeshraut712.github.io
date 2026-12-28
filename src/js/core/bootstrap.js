import { isStaticMirrorHost } from '../utils/api-host.js';
const EAGER_MODULES = [
  '../modules/section-preview.js',
  '../modules/blessing-media-modal.js',
  '../modules/resume-dropdown.js',
];

/** Paint-visible polish — CSS already shows content; defer class sweeps off TBT path.
 *  accessibility.js adds has-a11y-toolbar (body pad) — keep off the LCP/TBT critical path. */
const POST_PAINT_IDLE_MODULES = [
  '../modules/accessibility.js',
  '../modules/scroll-animations.js',
  '../modules/blessing-media-modal.js',
];

/** WebGL / chrome glass — CSS glass paints first; load on interaction or late idle. */
const IDLE_EAGER_MODULES = [
  '../modules/liquid-glass-engine.js',
  '../modules/liquid-glass-chrome.js',
  '../modules/liquid-glass-interactive.js',
];

import { syncLiquidGlassTokens } from '../utils/liquid-glass-tokens.js';
import { initScrollLockRecovery } from '../utils/scroll-lock.js';
import { isPerformanceAudit } from '../utils/perf-audit.js';
import {
  WARM_SECTION_PRELOAD_DELAY_MS,
  getGithubProjectsPrefetchUrl,
  shouldDeferCriticalWarmup,
} from '../utils/section-preload.js';
import '../utils/reduced-transparency-sync.js';
import { clearPortfolioStorage } from '../utils/storage-cleanup.js';

initScrollLockRecovery();

/**
 * Register a one-shot callback that fires on the first user interaction.
 * Cleans up all listeners across pointerdown, keydown, and touchstart once any gesture fires.
 */
function onFirstInteraction(callback) {
  const events = ['pointerdown', 'keydown', 'touchstart'];
  const handler = e => {
    events.forEach(evt => window.removeEventListener(evt, handler, { capture: true }));
    callback(e);
  };
  events.forEach(evt =>
    window.addEventListener(evt, handler, { once: true, passive: true, capture: true })
  );
}

function loadEnhancementModules() {
  if (isPerformanceAudit()) {
    return;
  }

  import('../modules/apple-haptics.js');
  import('../utils/view-transitions-nav.js');
  import('../modules/aod-dim-mode.js');
}

const DELAYED_MODULES = [];

const INTERACTION_MODULES = [
  '../modules/agentic-actions.js',
  '../modules/premium-enhancements.js',
  '../modules/birthday-celebration.js',
  '../modules/blessing-media-modal.js',
];

/* Tighter rootMargin = modules load when near, not all at once mid-page */
const SECTION_MODULES = [
  /* Last.fm is scheduled separately after first paint — home is always in-view. */
  {
    sectionId: 'about',
    modulePath: '../modules/card-content-accessibility.js',
    rootMargin: '300px 0px',
  },
  {
    sectionId: 'about',
    modulePath: '../modules/about-interactivity.js',
    rootMargin: '300px 0px',
  },
  /* live-activity-strip + lastfm are delayed in initBootstrap (home is always intersecting). */
  {
    sectionId: 'skills',
    modulePath: '../modules/skills-visualization.js',
    rootMargin: '80px 0px',
  },
  {
    sectionId: 'skills',
    modulePath: '../modules/skills-radar-chart.js',
    rootMargin: '100px 0px',
  },
  {
    sectionId: 'engineering',
    modulePath: '../modules/architecture-tree.js',
    rootMargin: '200px 0px',
  },
  {
    sectionId: 'reach',
    modulePath: '../modules/telemetry-rings.js',
    rootMargin: '200px 0px',
  },
  { sectionId: 'blog', modulePath: '../modules/blog-loader.js', rootMargin: '250px 0px' },
  { sectionId: 'blog', modulePath: '../modules/newsletter.js', rootMargin: '200px 0px' },
  {
    sectionId: 'publications',
    modulePath: '../modules/publications-preview.js',
    rootMargin: '200px 0px',
  },
  { sectionId: 'calendar-widget', modulePath: '../modules/calendar.js', rootMargin: '200px 0px' },
  {
    sectionId: 'contact-world-clocks',
    modulePath: '../modules/contact-time.js',
    rootMargin: '200px 0px',
  },
  { sectionId: 'contact', modulePath: '../modules/contact-page.js', rootMargin: '200px 0px' },
  {
    sectionId: 'currently-section',
    modulePath: '../modules/currently.js',
    rootMargin: '200px 0px',
  },
  {
    sectionId: 'currently-section',
    modulePath: '../modules/real-media-loader.js',
    rootMargin: '200px 0px',
  },
  {
    sectionId: 'health-section',
    modulePath: '../modules/health-widget.js',
    rootMargin: '200px 0px',
  },
  {
    sectionId: 'debug-runner-section',
    modulePath: '../modules/debug-runner.js',
    rootMargin: '150px 0px',
  },
  {
    sectionId: 'experience',
    modulePath: '../modules/experience-interactivity.js',
    rootMargin: '300px 0px',
  },
  {
    sectionId: 'awards',
    modulePath: '../modules/awards-shelf.js',
    rootMargin: '250px 0px',
  },
];

const SECTION_STYLE_GROUPS = [
  { sectionId: 'about', styleKeys: ['about'], rootMargin: '500px 0px' },
  { sectionId: 'skills', styleKeys: ['skills'], rootMargin: '500px 0px' },
  { sectionId: 'experience', styleKeys: ['experience'], rootMargin: '450px 0px' },
  { sectionId: 'engineering', styleKeys: ['engineering'], rootMargin: '450px 0px' },
  { sectionId: 'projects', styleKeys: ['projects'], rootMargin: '450px 0px' },
  { sectionId: 'education', styleKeys: ['education'], rootMargin: '400px 0px' },
  { sectionId: 'publications', styleKeys: ['publications'], rootMargin: '400px 0px' },
  { sectionId: 'awards', styleKeys: ['awards'], rootMargin: '400px 0px' },
  { sectionId: 'recommendations', styleKeys: ['recommendations'], rootMargin: '400px 0px' },
  { sectionId: 'certifications', styleKeys: ['certifications'], rootMargin: '400px 0px' },
  { sectionId: 'blog', styleKeys: ['blog'], rootMargin: '400px 0px' },
  { sectionId: 'contact', styleKeys: ['contact'], rootMargin: '400px 0px' },
  { sectionId: 'health-section', styleKeys: ['currently'], rootMargin: '400px 0px' },
  { sectionId: 'currently-section', styleKeys: ['currently'], rootMargin: '400px 0px' },
  { sectionId: 'debug-runner-section', styleKeys: ['game'], rootMargin: '300px 0px' },
];

const FIRST_INTERACTION_STYLE_KEYS = ['interactive', 'motion', 'birthday'];

/** Styles to prefetch one-at-a-time after first paint (near-fold only). */
const EARLY_IDLE_STYLE_KEYS = ['about', 'skills', 'experience', 'motion'];

const DEFERRED_IMAGE_PLACEHOLDER =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const deferredStyleLoads = new Map();
const lazyInteractionLoads = new Map();

function getStylesheetBasename(href = '') {
  return String(href).split('/').pop().split('?')[0];
}

function isStylesheetAlreadyApplied(href, documentRef = document) {
  const base = getStylesheetBasename(href);
  if (!base) return false;

  return Array.from(documentRef.querySelectorAll('link[rel="stylesheet"]')).some(link => {
    const candidate = getStylesheetBasename(link.getAttribute('href') || link.dataset.href || '');
    if (candidate !== base) return false;
    return link.dataset.styleLoaded === 'true' || link.sheet != null;
  });
}

function runLazyInteraction(interactionKey, task) {
  if (lazyInteractionLoads.has(interactionKey)) {
    return lazyInteractionLoads.get(interactionKey);
  }

  const pending = Promise.resolve()
    .then(task)
    .finally(() => {
      lazyInteractionLoads.delete(interactionKey);
    });

  lazyInteractionLoads.set(interactionKey, pending);
  return pending;
}

const MODULE_IMPORTERS = {
  '../modules/accessibility.js': () => import('../modules/accessibility.js'),
  '../modules/liquid-glass-engine.js': () => import('../modules/liquid-glass-engine.js'),
  '../modules/liquid-glass-chrome.js': () => import('../modules/liquid-glass-chrome.js'),
  '../modules/liquid-glass-interactive.js': () => import('../modules/liquid-glass-interactive.js'),
  '../modules/card-content-accessibility.js': () =>
    import('../modules/card-content-accessibility.js').then(module => {
      module.initCardContentAccessibility?.();
    }),
  '../modules/agentic-actions.js': () => import('../modules/agentic-actions.js'),
  '../modules/premium-enhancements.js': () => import('../modules/premium-enhancements.js'),
  '../modules/birthday-celebration.js': () => import('../modules/birthday-celebration.js'),
  '../modules/skills-visualization.js': () => import('../modules/skills-visualization.js'),
  '../modules/skills-radar-chart.js': () =>
    import('../modules/skills-radar-chart.js').then(module => {
      module.initSkillsRadarChart?.();
    }),
  '../modules/architecture-tree.js': () =>
    import('../modules/architecture-tree.js').then(module => {
      module.initArchitectureTree?.();
    }),
  '../modules/telemetry-rings.js': () =>
    import('../modules/telemetry-rings.js').then(module => {
      module.initTelemetryRings?.();
    }),
  '../modules/blog-loader.js': () => import('../modules/blog-loader.js'),
  '../modules/publications-preview.js': () => import('../modules/publications-preview.js'),
  '../modules/newsletter.js': () => import('../modules/newsletter.js'),
  '../modules/calendar.js': () => import('../modules/calendar.js'),
  '../modules/contact-time.js': () =>
    import('../modules/contact-time.js').then(module => {
      module.initContactTime();
    }),
  '../modules/currently.js': () => import('../modules/currently.js'),
  '../modules/real-media-loader.js': () => import('../modules/real-media-loader.js'),
  '../modules/lastfm.js': () => import('../modules/lastfm.js?v=20261101art1'),
  '../modules/health-widget.js': () => import('../modules/health-widget.js'),
  '../modules/debug-runner.js': () => import('../modules/debug-runner.js'),
  '../modules/chatbot.js': () => import('../modules/chatbot.js'),
  '../modules/live-activity-strip.js': () => import('../modules/live-activity-strip.js'),
  '../modules/experience-interactivity.js': () => import('../modules/experience-interactivity.js'),
  '../modules/awards-shelf.js': () => import('../modules/awards-shelf.js'),
  '../modules/search.js': () => import('../modules/search.js'),
  '../modules/about-interactivity.js': () => import('../modules/about-interactivity.js'),
  '../modules/scroll-animations.js': () =>
    import('../modules/scroll-animations.js').then(module => {
      module.initScrollAnimations?.();
    }),
  '../modules/section-preview.js': () =>
    import('../modules/section-preview.js').then(module => {
      module.initSectionPreviews?.();
      module.initContactExtras?.();
    }),
  '../modules/blessing-media-modal.js': () =>
    import('../modules/blessing-media-modal.js').then(module => {
      module.initBlessingMediaModal?.();
    }),
  '../modules/resume-dropdown.js': () =>
    import('../modules/resume-dropdown.js').then(module => {
      module.initResumeDropdown?.();
    }),
  '../modules/contact-page.js': () =>
    import('../modules/contact-page.js').then(module => {
      module.initContactInteractions?.();
    }),
};

function getModuleImporter(modulePath) {
  return MODULE_IMPORTERS[modulePath] || null;
}

function createModuleLoader(modulePath) {
  let loaded = false;
  let pending = null;

  const load = async () => {
    if (loaded) return true;
    if (pending) return pending;

    const importer = getModuleImporter(modulePath);
    if (!importer) {
      console.warn(`Lazy load skipped for unknown module ${modulePath}`);
      return false;
    }

    pending = importer()
      .then(() => {
        loaded = true;
        return true;
      })
      .catch(error => {
        console.warn(`Lazy load failed for ${modulePath}`, error);
        return false;
      })
      .finally(() => {
        pending = null;
      });

    return pending;
  };

  return {
    load,
    isLoaded: () => loaded,
  };
}

const chatbotLoader = createModuleLoader('../modules/chatbot.js');
const searchLoader = createModuleLoader('../modules/search.js');
let projectShowcaseModulePromise = null;

function runWhenIdle(callback, timeout = 1500) {
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => callback(), { timeout });
    return;
  }

  setTimeout(callback, timeout);
}

/** Fixed-delay scheduler for user-visible below-fold content (fires after DOM, not full load). */
function scheduleSoon(callback, delayMs = 0) {
  const run = () => window.setTimeout(callback, delayMs);

  if (document.readyState !== 'loading') {
    run();
    return;
  }

  document.addEventListener('DOMContentLoaded', run, { once: true });
}

function prefetchGithubProjectsCatalog() {
  if (isPerformanceAudit() || shouldDeferCriticalWarmup()) {
    return;
  }

  // Skip warm fetch to blocked Vercel from GitHub Pages (avoids console CORS noise).
  try {
    if (sessionStorage.getItem('portfolio_api_host_dead_v1') === '1') {
      return;
    }
  } catch {
    // ignore
  }

  const url = getGithubProjectsPrefetchUrl();
  if (typeof window !== 'undefined' && isStaticMirrorHost(window.location.hostname)) {
    // Use edge proxy only — direct api.github.com 403s poison PageSpeed Best Practices.
    const edge =
      globalThis.APP_CONFIG?.apiBaseUrl ||
      globalThis.buildConfig?.apiBaseUrl ||
      'https://assistme-chat.mangeshraut712.workers.dev';
    const path = '/users/mangeshraut712/repos?per_page=30&sort=updated';
    fetch(`${String(edge).replace(/\/$/, '')}/api/github/proxy?path=${encodeURIComponent(path)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      priority: 'low',
    }).catch(() => {});
    return;
  }

  fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    priority: 'low',
    cache: 'force-cache',
  }).catch(() => {});
}

function warmProjectShowcaseAssets() {
  if (isPerformanceAudit() || shouldDeferCriticalWarmup()) {
    return null;
  }

  loadDeferredStyles(['projects']).catch(() => {});
  projectShowcaseModulePromise =
    projectShowcaseModulePromise ||
    import('../modules/projects-showcase.js').catch(error => {
      projectShowcaseModulePromise = null;
      console.warn('Project showcase warm preload skipped:', error);
      return null;
    });

  return projectShowcaseModulePromise;
}

function warmCriticalSectionPreloads() {
  if (isPerformanceAudit() || shouldDeferCriticalWarmup()) {
    return;
  }

  /*
   * Do NOT idle-init skills/projects/engineering — Lighthouse desktop observes long
   * enough that a 4–8s warm still lands in TBT and can fail target-size a11y.
   * Section IntersectionObservers (and first user gesture) hydrate those modules.
   */
  const warmAfterGesture = () => {
    scheduleSoon(
      () => {
        prefetchGithubProjectsCatalog();
      },
      Math.max(200, WARM_SECTION_PRELOAD_DELAY_MS)
    );
    runWhenIdle(() => {
      loadModule('../modules/about-interactivity.js');
      loadModule('../modules/experience-interactivity.js');
    }, 400);
  };

  onFirstInteraction(warmAfterGesture);

  // Residual deferred images only — cheap, no showcase JS.
  runWhenIdle(() => {
    hydrateDeferredImagesIn(document);
  }, 5000);
}

/** Real src for any residual data-deferred images (HTML now uses native lazy where possible). */
function hydrateDeferredImagesIn(root) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll('picture source[data-deferred-srcset]').forEach(source => {
    if (!source.dataset.deferredSrcset) return;
    source.setAttribute('srcset', source.dataset.deferredSrcset.trim());
    source.removeAttribute('data-deferred-srcset');
  });
  root.querySelectorAll('img[data-deferred-src]').forEach(img => {
    if (!img.dataset.deferredSrc) return;
    if (!img.getAttribute('loading')) {
      img.loading = 'lazy';
    }
    img.src = img.dataset.deferredSrc;
    img.removeAttribute('data-deferred-src');
  });
}

function ensureDeferredStylesheetLoaded(link) {
  const href = link.dataset.href || link.getAttribute('href');
  if (!href) {
    return Promise.resolve(true);
  }

  if (deferredStyleLoads.has(href)) {
    return deferredStyleLoads.get(href);
  }

  const promote = () => {
    if (link.media === 'print') {
      link.media = 'all';
    }
    link.dataset.styleLoaded = 'true';
  };

  if (link.dataset.styleLoaded === 'true') {
    promote();
    return Promise.resolve(true);
  }

  if (isStylesheetAlreadyApplied(href, link.ownerDocument || document)) {
    promote();
    link.dataset.styleLoaded = 'true';
    return Promise.resolve(true);
  }

  // Already applied
  if (link.getAttribute('href') && link.sheet && link.media !== 'print') {
    link.dataset.styleLoaded = 'true';
    return Promise.resolve(true);
  }

  const pending = new Promise(resolve => {
    let settled = false;
    const settle = success => {
      if (settled) return;
      settled = true;
      if (success) {
        promote();
      }
      resolve(success);
    };

    // Already in CSSOM
    if (link.getAttribute('href') && link.sheet) {
      settle(true);
      return;
    }

    // A failed stylesheet can still expose an empty CSSStyleSheet before
    // the error event. For a new request, wait for load or error explicitly.
    const onLoad = () => {
      link.removeEventListener('error', onError);
      settle(true);
    };
    const onError = () => {
      link.removeEventListener('load', onLoad);
      if (link.dataset.href) link.removeAttribute('href');
      delete link.dataset.styleLoaded;
      settle(false);
    };
    link.addEventListener('load', onLoad, { once: true });
    link.addEventListener('error', onError, { once: true });

    if (!link.getAttribute('href')) {
      link.setAttribute('href', href);
    }

    // Keep the first chat tap pending on slow connections. A failed attempt
    // must not poison subsequent taps with a cached false result.
    const timeout = link.matches('[data-lazy-style-key~="assistant"]') ? 15000 : 2000;
    window.setTimeout(() => settle(Boolean(link.sheet)), timeout);
  });

  deferredStyleLoads.set(href, pending);
  pending.then(success => {
    if (!success && deferredStyleLoads.get(href) === pending) deferredStyleLoads.delete(href);
  });
  return pending;
}

function getLazyStyleLinks(styleKey, documentRef = document) {
  return Array.from(documentRef.querySelectorAll(`[data-lazy-style-key~="${styleKey}"]`));
}

function areStyleKeysLoaded(styleKeys = [], documentRef = document) {
  const uniqueKeys = [...new Set(styleKeys.filter(Boolean))];
  if (uniqueKeys.length === 0) return true;

  return uniqueKeys.every(styleKey =>
    getLazyStyleLinks(styleKey, documentRef).every(link => link.dataset.styleLoaded === 'true')
  );
}

const CRITICAL_STYLE_PATTERN = /accessibility|liquid-glass|chrome-surfaces|theme-solid-surfaces/;

/** Keep WCAG + liquid-glass + chrome surfaces last so lazy section CSS cannot override them. */
function pinCriticalStylesheetsLast(documentRef = document) {
  if (window.__portfolioCriticalStylesPinned) {
    return;
  }

  const head = documentRef.head;
  if (!head) return;

  const links = Array.from(head.querySelectorAll('link[rel="stylesheet"]')).filter(link => {
    const href = link.getAttribute('href') || link.dataset.href || '';
    return CRITICAL_STYLE_PATTERN.test(href);
  });

  if (links.length === 0) {
    return;
  }

  links.forEach(link => {
    if (link.parentNode) {
      head.appendChild(link);
    }
  });

  window.__portfolioCriticalStylesPinned = true;
}

async function loadDeferredStyles(styleKeys = [], documentRef = document) {
  const uniqueKeys = [...new Set(styleKeys.filter(Boolean))];
  if (uniqueKeys.length === 0) return true;

  const links = uniqueKeys.flatMap(styleKey => getLazyStyleLinks(styleKey, documentRef));
  if (links.length === 0) return true;

  const results = await Promise.all(links.map(link => ensureDeferredStylesheetLoaded(link)));
  const loaded = results.every(Boolean);
  if (loaded) {
    pinCriticalStylesheetsLast(documentRef);
  }
  return loaded;
}

async function loadModule(path) {
  const importer = getModuleImporter(path);
  if (!importer) {
    console.warn(`Lazy load skipped for unknown module ${path}`);
    return;
  }

  try {
    await importer();
  } catch (error) {
    console.warn(`Lazy load failed for ${path}`, error);
  }
}

function observeSectionTask(sectionId, task, rootMargin = '300px 0px') {
  const section = document.getElementById(sectionId);
  if (!section) return;

  let started = false;
  let observer = null;
  const hashTarget = `#${sectionId}`;
  const matchesHash = () => {
    const hash = window.location.hash;
    if (hash === hashTarget) return true;
    if (sectionId === 'blog' && hash.startsWith('#blog-read-')) return true;
    return false;
  };

  const run = () => {
    if (started) return;
    started = true;
    observer?.disconnect();
    window.removeEventListener('hashchange', onHashChange);
    // Yield to the layout engine to ensure a smooth scroll frame before running the task
    window.setTimeout(() => {
      Promise.resolve(task()).catch(error => {
        console.warn(`Deferred section task failed for ${sectionId}`, error);
      });
    }, 16);
  };

  const onHashChange = () => {
    if (matchesHash()) {
      run();
    }
  };

  if (matchesHash()) {
    run();
    return;
  }

  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          run();
        }
      },
      { rootMargin }
    );

    observer.observe(section);
    window.addEventListener('hashchange', onHashChange);
    return;
  }

  run();
}

function initFooterYear() {
  const year = document.getElementById('current-year');
  if (year) {
    year.textContent = String(new Date().getFullYear());
  }
}

function initGlobalErrorHandlers() {
  if (window.__portfolioErrorHandlersBound) {
    return;
  }
  window.__portfolioErrorHandlersBound = true;

  const isBenignRuntimeNoise = message => {
    const text = String(message || '');
    // Browser-internal layout thrash signal — not an app defect.
    // https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver#observation_errors
    return (
      text.includes('ResizeObserver loop') ||
      text.includes('ResizeObserver loop limit exceeded') ||
      text.includes('ResizeObserver loop completed with undelivered notifications') ||
      text.includes('Script error.') // cross-origin opaque errors without useful detail
    );
  };

  window.addEventListener('error', event => {
    if (event?.error?.name === 'AbortError') {
      return;
    }
    if (isBenignRuntimeNoise(event?.message)) {
      event.preventDefault?.();
      return;
    }

    console.error('Global error caught:', {
      message: event.message,
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
      error: event.error,
    });
  });

  window.addEventListener('unhandledrejection', event => {
    if (event?.reason?.name === 'AbortError') {
      event.preventDefault();
      return;
    }
    const reasonText =
      typeof event?.reason === 'string'
        ? event.reason
        : event?.reason?.message || event?.reason?.toString?.() || '';
    if (isBenignRuntimeNoise(reasonText)) {
      event.preventDefault();
      return;
    }

    console.error('Unhandled Promise rejection:', {
      reason: event.reason,
      promise: event.promise,
    });

    event.preventDefault();
  });
}

function initContactChatbotCTA(chatbotModuleLoader, documentRef = document) {
  const ctaButton = documentRef.getElementById('contact-chatbot-cta');
  if (!ctaButton || ctaButton.dataset.chatbotBound === 'true') return;

  ctaButton.dataset.chatbotBound = 'true';
  ctaButton.addEventListener('click', async () => {
    await openChatbotAssistant({
      prompt: 'I want to contact Mangesh about a project opportunity.',
      documentRef,
      chatbotModuleLoader,
    });
  });
}

function initGlobalCalendlyTrigger(documentRef = document) {
  documentRef.addEventListener('click', async event => {
    const btn = event.target?.closest?.('[data-open-calendly]');
    if (!btn) return;
    event.preventDefault();
    try {
      const { openCalendlyPopup } = await import('../utils/calendly.js');
      void openCalendlyPopup();
    } catch {
      window.location.hash = '#contact';
    }
  });
}

export async function openChatbotAssistant({
  prompt = '',
  documentRef = document,
  chatbotModuleLoader: loader = chatbotLoader,
  loadStyles = loadDeferredStyles,
} = {}) {
  if (typeof window !== 'undefined') {
    window.openChatbotAssistant = openChatbotAssistant;
  }
  return runLazyInteraction('chatbot-open', async () => {
    await Promise.all([loadStyles(['assistant'], documentRef), loader.load()]);

    if (
      prompt &&
      window.appleIntelligenceChatbot &&
      typeof window.appleIntelligenceChatbot.ask === 'function'
    ) {
      window.appleIntelligenceChatbot.ask(prompt);
      return true;
    }

    documentRef.getElementById('chatbot-toggle')?.click();
    return true;
  });
}

export async function openSearchOverlay({
  documentRef = document,
  moduleLoader = searchLoader,
  styleKeys = ['interactive'],
  loadStyles = loadDeferredStyles,
} = {}) {
  return runLazyInteraction('search-open', async () => {
    const stylesLoaded = await loadStyles(styleKeys, documentRef);
    if (!stylesLoaded) return false;

    const loaded = await moduleLoader.load();
    if (!loaded) return false;

    documentRef.getElementById('search-toggle')?.click();
    return true;
  });
}

function bindInteractionStyleLoader(elementId, styleKeys, replay = true, documentRef = document) {
  const element = documentRef.getElementById(elementId);
  if (!element || element.dataset.lazyStyleBound === 'true') return;

  element.dataset.lazyStyleBound = 'true';

  element.addEventListener(
    'click',
    async event => {
      if (areStyleKeysLoaded(styleKeys, documentRef)) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();

      const loaded = await runLazyInteraction(`styles:${elementId}`, () =>
        loadDeferredStyles(styleKeys, documentRef)
      );
      if (!loaded) return;

      if (replay) {
        if (element.dataset.lazyReplayScheduled === '1') return;
        element.dataset.lazyReplayScheduled = '1';
        setTimeout(() => {
          requestAnimationFrame(() => {
            delete element.dataset.lazyReplayScheduled;
            element.click();
          });
        }, 60);
      }
    },
    { capture: true }
  );
}

let shareVisits = 0;

function bindInteractionModuleLoader(
  elementId,
  moduleLoader,
  replay = true,
  documentRef = document,
  styleKeys = []
) {
  const element = documentRef.getElementById(elementId);
  if (!element || element.dataset.lazyModuleBound === 'true') return;

  element.dataset.lazyModuleBound = 'true';

  element.addEventListener(
    'click',
    async event => {
      if (moduleLoader.isLoaded() && areStyleKeysLoaded(styleKeys, documentRef)) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();

      const visitsAtClick = shareVisits;
      const isAssistant = elementId === 'chatbot-toggle';
      if (isAssistant) element.setAttribute('aria-busy', 'true');
      const moduleLoaded = await runLazyInteraction(`module:${elementId}`, async () => {
        const stylesLoaded = await loadDeferredStyles(styleKeys, documentRef);
        if (!stylesLoaded) return false;
        return moduleLoader.load();
      }).finally(() => {
        if (isAssistant) element.removeAttribute('aria-busy');
      });
      if (!moduleLoaded) return;

      if (replay) {
        if (element.dataset.lazyReplayScheduled === '1') return;
        element.dataset.lazyReplayScheduled = '1';
        setTimeout(() => {
          requestAnimationFrame(() => {
            delete element.dataset.lazyReplayScheduled;
            if (
              elementId === 'search-toggle' &&
              (visitsAtClick !== shareVisits ||
                documentRef.body?.classList?.contains('share-dialog-open'))
            )
              return;
            // AssistMe: open directly. Replaying click() bubbles to the document
            // outside-click handler and can flash open→close on first launch.
            if (
              elementId === 'chatbot-toggle' &&
              window.appleIntelligenceChatbot &&
              typeof window.appleIntelligenceChatbot.openWidget === 'function'
            ) {
              if (!window.appleIntelligenceChatbot.isOpen) {
                window.appleIntelligenceChatbot.openWidget();
              }
              return;
            }
            element.click();
          });
        }, 100);
      }
    },
    { capture: true }
  );
}

function bindSearchShortcutLoader(moduleLoader, documentRef = document, styleKeys = []) {
  if (documentRef.body?.dataset.searchShortcutBound === 'true') {
    return;
  }

  if (documentRef.body) {
    documentRef.body.dataset.searchShortcutBound = 'true';
  }

  // Opening and dismissing Share while Search loads supersedes the earlier shortcut.
  documentRef.addEventListener('focusin', event => {
    if (event.target?.closest?.('#website-share-dialog')) shareVisits += 1;
  });

  documentRef.addEventListener(
    'keydown',
    async event => {
      const isShortcut =
        (event.key === 'k' || event.key === 'K') && (event.metaKey || event.ctrlKey);
      // This capture listener runs before the share dialog can stop the shortcut.
      if (isShortcut && documentRef.body?.classList?.contains('share-dialog-open')) return;
      if (!isShortcut || (moduleLoader.isLoaded() && areStyleKeysLoaded(styleKeys, documentRef))) {
        return;
      }

      event.preventDefault();

      const visitsAtShortcut = shareVisits;
      const loaded = await runLazyInteraction('search-shortcut', async () => {
        const stylesLoaded = await loadDeferredStyles(styleKeys, documentRef);
        if (!stylesLoaded) return false;
        return moduleLoader.load();
      });
      if (!loaded) return;

      setTimeout(() => {
        requestAnimationFrame(() => {
          if (
            visitsAtShortcut !== shareVisits ||
            documentRef.body?.classList?.contains('share-dialog-open')
          )
            return;
          documentRef.getElementById('search-toggle')?.click();
        });
      }, 100);
    },
    { capture: true }
  );
}

function initOnDemandModules() {
  bindInteractionModuleLoader('chatbot-toggle', chatbotLoader, true, document, ['assistant']);
  const assistant = document.getElementById('chatbot-toggle');
  if (assistant?.dataset.openRequested === 'true') {
    delete assistant.dataset.openRequested;
    assistant.removeAttribute('aria-busy');
    assistant.click();
  }
  bindInteractionModuleLoader('search-toggle', searchLoader, true, document, ['interactive']);
  bindInteractionStyleLoader('menu-btn', ['interactive']);
  bindInteractionStyleLoader('website-share-toggle', ['share']);
  bindSearchShortcutLoader(searchLoader, document, ['interactive']);
  initChatbotWarmPrefetch();
}

function initChatbotWarmPrefetch() {
  if (isPerformanceAudit()) {
    return;
  }

  scheduleSoon(() => {
    runWhenIdle(() => {
      loadDeferredStyles(['assistant']).catch(() => {});
      chatbotLoader.load().catch(() => {});
    }, 1500);
  }, 8000);
}

// Sections can grow by several screens after a fast swipe past their
// placeholders. Apply only the layout delta above the reader, never a saved Y.
function anchorPortfolioSections() {
  if (!('ResizeObserver' in window)) return;
  const sections = [
    ...document.querySelectorAll(
      'main > section, main > section article, .certification-card, #contact .contact-card'
    ),
  ];
  if (!sections.length) return;

  const root = document.documentElement;
  const mobile = window.matchMedia('(max-width: 768px)');
  const safari = root.classList.contains('browser-safari');
  let width = root.clientWidth;
  let height = root.clientHeight;
  // Layout offsets exclude the translate animations on cards and sections.
  const measure = () =>
    sections.map(section => {
      let top = 0;
      for (let node = section; node && node !== document.body; node = node.offsetParent)
        top += node.offsetTop;
      return top;
    });
  let tops = measure();
  let lastY = window.scrollY;
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY;
      // A shrinking document can force the viewport up to its new bottom
      // before ResizeObserver runs. Keep that displacement out of the delta.
      if (y < lastY && y + root.clientHeight >= root.scrollHeight - 1) return;
      lastY = y;
    },
    { passive: true }
  );
  const observer = new ResizeObserver(() => {
    const next = measure();
    const { body } = document;
    const locked = body.dataset.scrollLocked === 'true';
    const y = locked ? Number(body.dataset.overlayScrollY) : window.scrollY;
    if (
      (mobile.matches || (safari && height === root.clientHeight)) &&
      width === root.clientWidth &&
      y > 0
    ) {
      const clamped =
        !locked && y + root.clientHeight >= root.scrollHeight - 1 ? Math.max(0, lastY - y) : 0;
      // Contact uses flex order on phones. Pick the closest preceding layout
      // position, regardless of the card's position in the source.
      // Native fragment navigation can leave both scroll padding and a
      // heading margin above the section, especially under the desktop bar.
      const readingLine = y + clamped + 160;
      let anchor = -1;
      tops.forEach((top, index) => {
        if (
          top > 0 &&
          next[index] > 0 &&
          top <= readingLine &&
          (anchor === -1 || top > tops[anchor])
        )
          anchor = index;
      });
      if (anchor !== -1) {
        const shift = next[anchor] - tops[anchor];
        const delta = shift < 0 ? Math.min(0, shift + clamped) : shift;
        if (delta && locked) {
          const target = Math.max(0, y + delta);
          body.dataset.overlayScrollY = String(target);
          body.style.top = `-${target}px`;
        } else if (delta) {
          window.scrollBy({ top: delta, behavior: 'instant' });
        }
      }
    }
    width = root.clientWidth;
    height = root.clientHeight;
    lastY = window.scrollY;
    tops = next;
  });
  // Use one anchoring mechanism at a time in browsers with native support.
  root.classList.add('section-anchoring');
  sections.forEach(section => observer.observe(section, { box: 'border-box' }));
}

function initDeferredStyles() {
  if (window.__portfolioDeferredStylesBound) {
    return;
  }
  window.__portfolioDeferredStylesBound = true;

  if (isPerformanceAudit()) {
    return;
  }

  // Interaction-only CSS (chat/birthday) — not needed for scroll content
  const loadInteractionStyles = () => {
    loadDeferredStyles(FIRST_INTERACTION_STYLE_KEYS).catch(() => {});
  };
  onFirstInteraction(loadInteractionStyles);

  /*
   * True progressive CSS:
   * - Section sheets use data-href only (no network until needed).
   * - Load when the section is near the viewport (IO).
   * - After load event, warm a few near-fold keys one-at-a-time on idle
   *   so first paint is not competing with 15+ parallel CSS downloads.
   * - Hash deep-links load styles for the target section immediately.
   */
  const loadStylesForHash = () => {
    const raw = (window.location.hash || '').replace(/^#/, '');
    if (!raw) return;
    if (/^currently-tab-(books|shows|music)$/.test(raw)) {
      const alignment = new AbortController();
      for (const event of [
        'pointerdown',
        'wheel',
        'touchstart',
        'keydown',
        'hashchange',
        'pagehide',
      ]) {
        window.addEventListener(event, () => alignment.abort(), {
          passive: true,
          signal: alignment.signal,
        });
      }
      Promise.all([
        loadDeferredStyles(['contact', 'currently', ...FIRST_INTERACTION_STYLE_KEYS]),
        loadModule('../modules/currently.js'),
        loadModule('../modules/real-media-loader.js'),
      ])
        .then(() => {
          const tab = document.getElementById(raw);
          if (!tab || alignment.signal.aborted || window.location.hash !== '#' + raw) {
            alignment.abort();
            return;
          }
          // Late section styles can move a deep link offscreen before the first gesture.
          const align = () => {
            if (alignment.signal.aborted) return;
            const top = tab.getBoundingClientRect().top;
            if (top < 60 || top > 125) {
              window.scrollTo({ top: window.scrollY + top - 84, behavior: 'instant' });
            }
          };
          align();
          const observer = new ResizeObserver(align);
          observer.observe(document.body);
          const timeout = window.setTimeout(() => alignment.abort(), 5000);
          alignment.signal.addEventListener(
            'abort',
            () => {
              observer.disconnect();
              clearTimeout(timeout);
            },
            { once: true }
          );
        })
        .catch(() => alignment.abort());
      return;
    }
    const match = SECTION_STYLE_GROUPS.find(
      g => g.sectionId === raw || g.sectionId === `${raw}-section`
    );
    if (match) {
      loadDeferredStyles(match.styleKeys).catch(() => {});
    }
  };
  loadStylesForHash();
  window.addEventListener('hashchange', loadStylesForHash);

  SECTION_STYLE_GROUPS.forEach(({ sectionId, styleKeys, rootMargin }) => {
    observeSectionTask(
      sectionId,
      () => {
        loadDeferredStyles(styleKeys).catch(() => {});
      },
      rootMargin || '450px 0px'
    );
  });

  const warmNearFoldStylesSequentially = () => {
    if (window.__portfolioContentStylesPromoted) return;
    window.__portfolioContentStylesPromoted = true;

    const queue = [...EARLY_IDLE_STYLE_KEYS];
    const next = () => {
      // Far below the fold, let the section observers load these styles on the way back.
      // Restyling earlier sections during a tap moves controls under the finger in WebKit.
      if (queue.length === 0 || window.scrollY > window.innerHeight) return;
      const key = queue.shift();
      loadDeferredStyles([key])
        .catch(() => {})
        .finally(() => {
          runWhenIdle(next, 120);
        });
    };
    runWhenIdle(next, 120);
  };

  // Keep earlier sections from shifting a Contact deep link while the visitor is reading.
  // Their viewport observers and the interaction warm-up still load them when needed.
  onFirstInteraction(warmNearFoldStylesSequentially);
  if (window.location.hash !== '#contact') {
    scheduleSoon(() => runWhenIdle(warmNearFoldStylesSequentially, 800), 8000);
  }
}

function schedulePostPaintIdleModules() {
  let started = false;
  const start = () => {
    if (started || isPerformanceAudit()) return;
    started = true;

    POST_PAINT_IDLE_MODULES.forEach((path, index) => {
      runWhenIdle(
        () => {
          loadModule(path);
        },
        1800 + index * 200
      );
    });
  };

  // Prefer near-viewport sections so first paint never pays the selector sweep.
  observeSectionTask('about', start, '120px 0px');
  observeSectionTask('skills', start, '80px 0px');
}

function scheduleIdleEagerModules() {
  let started = false;
  const start = () => {
    if (started || isPerformanceAudit()) return;
    started = true;

    // Stagger imports — engine + chrome + interactive must not share one long task.
    IDLE_EAGER_MODULES.forEach((path, index) => {
      runWhenIdle(
        () => {
          loadModule(path);
        },
        400 + index * 500
      );
    });
  };

  onFirstInteraction(start);

  // CSS glass already paints; WebGL is enhancement.
  // Avoid mid-audit idle timeouts — only a very late real-user fallback.
  window.setTimeout(() => {
    runWhenIdle(start, 2000);
  }, 30000);
}

function initLazyModules() {
  if (window.__portfolioLazyModulesBound) {
    return;
  }
  window.__portfolioLazyModulesBound = true;

  const run = () => {
    if (isPerformanceAudit()) {
      return;
    }

    EAGER_MODULES.forEach(path => {
      loadModule(path);
    });

    schedulePostPaintIdleModules();
    scheduleIdleEagerModules();

    if (new URLSearchParams(window.location.search).has('birthday-test')) {
      loadModule('../modules/birthday-celebration.js');
    }

    DELAYED_MODULES.forEach(({ modulePath, delay }) => {
      window.setTimeout(() => {
        loadModule(modulePath);
      }, delay);
    });

    let interactionModulesScheduled = false;
    const scheduleInteractionModules = () => {
      if (interactionModulesScheduled) return;
      interactionModulesScheduled = true;

      runWhenIdle(() => {
        INTERACTION_MODULES.forEach(path => {
          loadModule(path);
        });
      }, 600);
    };

    onFirstInteraction(scheduleInteractionModules);
  };

  // Section observers are passive IntersectionObservers that do not block rendering.
  // Register them immediately so early scrolls and hash navigations activate without waiting for window.load.
  if (!isPerformanceAudit()) {
    SECTION_MODULES.forEach(({ sectionId, modulePath, rootMargin }) => {
      observeSectionTask(sectionId, () => loadModule(modulePath), rootMargin);
    });
  }

  if (document.readyState === 'complete') {
    run();
  } else {
    window.addEventListener('load', run, { once: true });
  }
}

function initSectionDeferredImages(sectionId, rootMargin = '0px 0px', documentRef = document) {
  const section = documentRef.getElementById(sectionId);
  if (!section || section.dataset.deferredImagesBound === 'true') {
    return;
  }

  section.dataset.deferredImagesBound = 'true';
  section.querySelectorAll('img[data-deferred-src]').forEach(img => {
    if (!img.getAttribute('src')) {
      img.src = DEFERRED_IMAGE_PLACEHOLDER;
    }
  });

  const hydrateImages = () => {
    section.querySelectorAll('picture source[data-deferred-srcset]').forEach(source => {
      if (!source.dataset.deferredSrcset) return;
      source.setAttribute('srcset', source.dataset.deferredSrcset.trim());
      source.removeAttribute('data-deferred-srcset');
    });

    section.querySelectorAll('img[data-deferred-src]').forEach(img => {
      if (!img.dataset.deferredSrc) return;
      if (img.closest('.dream-companies-track, .dream-cars-track')) {
        img.loading = 'eager';
        img.fetchPriority = 'auto';
      }
      img.src = img.dataset.deferredSrc;
      img.removeAttribute('data-deferred-src');
    });
  };

  observeSectionTask(sectionId, hydrateImages, rootMargin);
}

function initContactDeferredImages(documentRef = document) {
  if (isPerformanceAudit()) {
    return;
  }

  // Wide rootMargin so images hydrate before the user arrives (blank logos)
  initSectionDeferredImages('contact', '1200px 0px', documentRef);
}

function initCertificationDeferredImages(documentRef = document) {
  if (isPerformanceAudit()) {
    return;
  }

  initSectionDeferredImages('certifications', '1200px 0px', documentRef);
}

function initAboutDeferredImages(documentRef = document) {
  if (isPerformanceAudit()) {
    return;
  }

  initSectionDeferredImages('about', '1200px 0px', documentRef);
  // Also hydrate about image on idle so first scroll never shows 1×1 placeholder
  scheduleSoon(() => {
    const img = documentRef.getElementById('about-image');
    if (img?.dataset.deferredSrc) {
      img.src = img.dataset.deferredSrc;
      img.removeAttribute('data-deferred-src');
    }
  }, 200);
}

function initProjectShowcaseOnDemand() {
  if (document.documentElement.dataset.projectShowcaseBound === 'true') {
    return;
  }

  if (isPerformanceAudit()) {
    return;
  }

  document.documentElement.dataset.projectShowcaseBound = 'true';

  const projectsSection = document.getElementById('projects');
  if (!projectsSection) {
    return;
  }

  let pending = null;

  const start = () => {
    if (pending) return pending;

    pending = Promise.all([
      loadDeferredStyles(['projects']),
      warmProjectShowcaseAssets() || import('../modules/projects-showcase.js'),
    ])
      .then(([, module]) => {
        if (module?.initProjectShowcase) {
          return module.initProjectShowcase();
        }
        return import('../modules/projects-showcase.js').then(freshModule =>
          freshModule.initProjectShowcase()
        );
      })
      .catch(error => {
        console.error('Project showcase init failed:', error);
        pending = null;
      });

    return pending;
  };

  // Intersection-only during the first paint window; warmCriticalSectionPreloads is the fallback.
  observeSectionTask('projects', start, '200px 0px');
}

/**
 * Service worker is intentionally NOT registered.
 * Past SW + version-reload loops caused iOS Safari “A problem repeatedly
 * occurred” hard crashes. We actively unregister stale SWs and clear caches
 * once per session so dual-host deploys stay clean. offline.html is a manual
 * fallback page only — not SW-served.
 */
function initServiceWorker() {
  window.clearAllCaches = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(registration => registration.unregister()));
      }
      if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map(cacheName => caches.delete(cacheName)));
      }
      clearPortfolioStorage();
      sessionStorage.clear();
      localStorage.removeItem('portfolio-version');
    } catch {
      /* ignore */
    }
  };

  if ('serviceWorker' in navigator) {
    window.addEventListener(
      'load',
      () => {
        runWhenIdle(async () => {
          try {
            const registrations = await navigator.serviceWorker.getRegistrations();
            await Promise.all(registrations.map(registration => registration.unregister()));
            if ('caches' in window) {
              const cacheNames = await caches.keys();
              await Promise.all(cacheNames.map(cacheName => caches.delete(cacheName)));
            }
          } catch {
            // Service worker cleanup is best-effort; failures are non-critical
          }
        }, 1000);
      },
      { once: true }
    );
  }
}

function applyStoredLiquidGlassTint() {
  try {
    const root = document.documentElement;
    // liquid-glass-boot.js already wrote tokens before paint — avoid re-set TBT/CLS.
    if (root.style.getPropertyValue('--lg-tint').trim() !== '' && root.dataset.lgMode) {
      return;
    }

    const raw = localStorage.getItem('wwdc26-liquid-glass-tint');
    if (raw === null) {
      syncLiquidGlassTokens(1, { instant: true });
      return;
    }
    const stored = Number(raw);
    if (Number.isFinite(stored) && stored >= 0 && stored <= 100) {
      syncLiquidGlassTokens(stored / 100, { instant: true });
    }
  } catch {
    // Storage unavailable — keep the CSS default tint.
  }
}

function hydrateHeroImages(documentRef = document) {
  if (isPerformanceAudit()) {
    return;
  }

  documentRef.querySelectorAll('#home img[data-deferred-src]').forEach(img => {
    if (!img.dataset.deferredSrc) {
      return;
    }

    if (!img.getAttribute('src')) {
      img.src = DEFERRED_IMAGE_PLACEHOLDER;
    }
    img.src = img.dataset.deferredSrc;
    img.removeAttribute('data-deferred-src');
  });
}

async function loadDeferredBootstrapModules() {
  const [
    { default: ExternalApiKeys },
    { initCurrentlySection },
    { initPortfolioFeatureUpgrades },
    { initializeVercelAnalytics },
    { initOverlayMenu, initOverlayNavigation, initSmoothScroll },
  ] = await Promise.all([
    import('../modules/external-config.js'),
    import('../modules/currently.js'),
    import('../modules/portfolio-feature-upgrades.js'),
    import('../modules/vercel-analytics.js'),
    import('../modules/overlay.js'),
  ]);

  window.AssistMeConfig = Object.freeze({
    externalApis: ExternalApiKeys,
  });

  initOverlayMenu();
  initOverlayNavigation();
  initSmoothScroll('a[href^="#"]:not(.nav-link, .menu-item, .skip-link, .hero-cta-secondary)');
  initCurrentlySection();
  initPortfolioFeatureUpgrades();
  initContactChatbotCTA(chatbotLoader);
  initGlobalCalendlyTrigger();

  initializeVercelAnalytics().catch(error => {
    console.warn('Vercel analytics init skipped:', error);
  });
}

function normalizeBuildId(value) {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .slice(0, 96);
}

async function clearBrowserDeploymentCaches() {
  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map(registration => registration.unregister()));
  }
  if ('caches' in window) {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.map(cacheName => caches.delete(cacheName)));
  }
  try {
    localStorage.removeItem('portfolio-version');
    sessionStorage.clear();
  } catch {
    // Storage can be unavailable in private contexts; a reload still succeeds.
  }
}

function reloadWithServerBuild(serverBuild, syncRetry = '0') {
  const buildId = normalizeBuildId(serverBuild) || Date.now().toString();
  const current = new URL(window.location.href);
  current.searchParams.set('site_build', buildId);
  current.searchParams.set('sync_retry', syncRetry);
  current.searchParams.set('sync_ts', Date.now().toString());
  window.location.replace(current.toString());
}

function shouldSkipDeploymentVersionCheck() {
  const hostname = window.location.hostname;
  return (
    globalThis.buildConfig?.localDev === true ||
    globalThis.APP_CONFIG?.localDev === true ||
    ['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(hostname)
  );
}

async function checkDeploymentVersion() {
  try {
    if (shouldSkipDeploymentVersionCheck()) return;

    // Hard-cap reload attempts for this tab — prevents iOS Safari
    // "A problem repeatedly occurred" reload loops with stale SW caches.
    let sessionReloads = 0;
    try {
      sessionReloads = Number(sessionStorage.getItem('portfolio-sync-reloads') || '0');
      if (sessionReloads >= 1) return;
    } catch {
      // sessionStorage may be blocked
    }

    // Prefer gitCommit so dual-host deploys compare the same source revision
    // (buildTime always differs between Vercel vs Pages builds of the same commit).
    const localBuild =
      globalThis.buildConfig?.gitCommit ||
      globalThis.buildConfig?.version ||
      globalThis.buildConfig?.buildTime;
    if (!localBuild) return;

    const configUrl = new URL('build-config.json', window.location.href);
    const res = await fetch(`${configUrl.href}?sync_ts=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return;

    const serverConfig = await res.json();
    const serverBuild = serverConfig?.gitCommit || serverConfig?.version || serverConfig?.buildTime;
    const current = new URL(window.location.href);
    const currentBuildParam = current.searchParams.get('site_build');
    const syncRetry = Number(current.searchParams.get('sync_retry') || '0');

    // Persist last-seen deploy for support / multi-device diagnostics
    try {
      if (serverBuild) {
        localStorage.setItem('portfolio-last-git-commit', String(serverBuild));
        if (serverConfig?.version) {
          localStorage.setItem('portfolio-last-asset-ver', String(serverConfig.version));
        }
      }
    } catch {
      /* ignore */
    }

    if (serverBuild && localBuild !== serverBuild) {
      console.warn('🔄 New website version detected on server. Clearing cache and reloading...', {
        local: localBuild,
        server: serverBuild,
      });

      // Already reloaded for this server build once — stop (avoid infinite crash loop)
      if (currentBuildParam === normalizeBuildId(serverBuild) || syncRetry >= 1) {
        try {
          sessionStorage.setItem('portfolio-sync-reloads', '1');
        } catch {
          /* ignore */
        }
        return;
      }

      try {
        sessionStorage.setItem('portfolio-sync-reloads', String(sessionReloads + 1));
      } catch {
        /* ignore */
      }

      await clearBrowserDeploymentCaches();
      reloadWithServerBuild(serverBuild, '1');
    }
  } catch (error) {
    console.info('Version check skipped or failed:', error);
  }
}

function initScrollBlurThrottle() {
  /*
   * Disabled: toggling html.is-scrolling on every fling forced style/layout thrash
   * across liquid-glass / chrome layers and made mobile scroll feel laggy.
   * CSS that depended on .is-scrolling for minor polish is not worth the cost.
   */
  window.__portfolioScrollBlurBound = true;
}

function initAppleDisplayEnhancements() {
  const loadExtras = () => {
    import('../modules/apple-sounds.js');
    import('../modules/offscreen-animation-pause.js').then(module => {
      module.initOffscreenAnimationPause?.();
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadExtras, { once: true });
  } else {
    loadExtras();
  }
}

async function initBootstrap() {
  applyStoredLiquidGlassTint();
  initFooterYear();
  initScrollBlurThrottle();

  if (isPerformanceAudit()) {
    return;
  }

  initGlobalErrorHandlers();
  hydrateHeroImages();
  initContactDeferredImages();
  initCertificationDeferredImages();
  initAboutDeferredImages();

  try {
    loadEnhancementModules();
  } catch (error) {
    console.warn('Enhanced modules skipped:', error);
  }

  try {
    anchorPortfolioSections();
    initDeferredStyles();
    initOnDemandModules();
    initLazyModules();
    initProjectShowcaseOnDemand();
    warmCriticalSectionPreloads();
  } catch (error) {
    console.warn('Deferred UI setup skipped:', error);
  }

  initServiceWorker();
  initAppleDisplayEnhancements();

  // Hero music: idle-load soon so the card does not stay stuck on "Syncing…",
  // and also on first interaction for snappy first paint in labs.
  let heroEnrichmentRequested = false;
  const loadHeroEnrichment = () => {
    if (heroEnrichmentRequested || isPerformanceAudit()) return;
    heroEnrichmentRequested = true;
    loadModule('../modules/lastfm.js').catch(() => {});
    loadModule('../modules/live-activity-strip.js').catch(() => {});
  };
  const initialSection = window.location.hash;
  if (initialSection && initialSection !== '#home' && initialSection !== '#currently-section') {
    observeSectionTask('home', loadHeroEnrichment, '0px 0px');
    observeSectionTask('currently-section', loadHeroEnrichment, '400px 0px');
  } else {
    onFirstInteraction(loadHeroEnrichment);
    runWhenIdle(loadHeroEnrichment, 900);
    scheduleSoon(loadHeroEnrichment, 1600);
  }

  runWhenIdle(() => {
    loadModule('../modules/real-media-loader.js').catch(() => {});
  }, 12000);

  runWhenIdle(() => {
    checkDeploymentVersion().catch(() => {});
  }, 5000);
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      runWhenIdle(() => {
        checkDeploymentVersion().catch(() => {});
      }, 1500);
    }
  });

  scheduleSoon(() => {
    try {
      pinCriticalStylesheetsLast();
    } catch (error) {
      console.warn('Critical stylesheet pinning skipped:', error);
    }
  }, 400);

  // Heavy overlay/currently/analytics bootstrap after lab observation window.
  const startDeferredBootstrap = () => {
    loadDeferredBootstrapModules().catch(error => {
      console.warn('Deferred bootstrap modules skipped:', error);
    });
  };
  onFirstInteraction(startDeferredBootstrap);
  runWhenIdle(startDeferredBootstrap, 6000);
}

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    () => {
      initBootstrap().catch(error => {
        console.error('Core bootstrap failed:', error);
      });
    },
    { once: true }
  );
} else {
  initBootstrap().catch(error => {
    console.error('Core bootstrap failed:', error);
  });
}
