/**
 * Apple-Inspired Navbar
 * Matches apple.com navigation behavior exactly.
 * Features: Fixed position, scroll-aware background, section highlighting
 */

const DESKTOP_BREAKPOINT = 1150;
const SCROLLED_THRESHOLD = 50;
const DELTA_THRESHOLD = 4;
const COMPACT_THRESHOLD = 120;

const state = {
  nav: null,
  navLinks: [],
  overlayLinks: [],
  lastY: 0,
  direction: 'still',
  ticking: false,
  observer: null,
  stabilizeTimers: [],
  hashSyncBound: false,
  isCompact: false,
  sectionsCache: null,
  currentActiveSectionId: '',
};

function isDesktop() {
  return window.innerWidth > DESKTOP_BREAKPOINT;
}

/**
 * Update scrolled state for navbar background
 */
function updateScrolledState() {
  if (!state.nav) return;
  const currentY = window.scrollY || window.pageYOffset || 0;
  const isScrolled = currentY > SCROLLED_THRESHOLD;
  state.nav.classList.toggle('scrolled', isScrolled);
  state.nav.dataset.morphState = isScrolled ? 'scrolled' : 'default';
}

function setNavVisibility(hidden) {
  if (!state.nav) return;
  const shouldHide = Boolean(hidden);
  state.nav.classList.toggle('is-hidden', shouldHide);
  state.nav.dataset.navVisibility = shouldHide ? 'hidden' : 'visible';
}

function setMorphState(nextState = 'default') {
  if (!state.nav) return;

  const allowedStates = new Set(['default', 'scrolled', 'hidden']);
  const morphState = allowedStates.has(nextState) ? nextState : 'default';

  state.nav.dataset.morphState = morphState;
  state.nav.classList.toggle('scrolled', morphState === 'scrolled');
  setNavVisibility(morphState === 'hidden');
}

function setCompactState(compact) {
  if (!state.nav) return;

  const shouldCompact = Boolean(compact) && isDesktop();
  if (state.isCompact === shouldCompact) return;

  state.isCompact = shouldCompact;
  state.nav.classList.toggle('is-compact', shouldCompact);
  state.nav.dataset.compactState = shouldCompact ? 'compact' : 'default';
  syncNavRailOverflow();
}

function revealActiveDesktopLink() {
  if (!isDesktop()) return;
  const activeLink = state.navLinks.find(link => link.classList.contains('active'));
  if (!activeLink) return;

  activeLink.scrollIntoView({
    behavior: 'auto',
    block: 'nearest',
    inline: 'nearest',
  });
}

function setActiveLinkBySectionId(sectionId) {
  if (!sectionId) return;
  const allLinks = [...state.navLinks, ...state.overlayLinks];
  const matches = link =>
    link.dataset.navSection === sectionId || link.getAttribute('href') === `#${sectionId}`;
  if (allLinks.every(link => link.classList.contains('active') === matches(link))) return;

  allLinks.forEach(link => {
    const isActive = matches(link);
    link.classList.toggle('active', isActive);
    link.setAttribute('aria-current', isActive ? 'page' : 'false');
    if (!isActive) {
      link.removeAttribute('aria-current');
    }
  });

  revealActiveDesktopLink();
}

function getNavSectionIds() {
  // Sections without a menu entry still occupy the reading band. Clear the
  // highlight there instead of selecting Home or the next section.
  if (document.getElementById('engineering')) {
    return Array.from(document.querySelectorAll('main > section[id]'), section => section.id);
  }
  const links = state.navLinks.length
    ? state.navLinks
    : Array.from(document.querySelectorAll('#global-nav a.nav-link[href^="#"]'));
  return links
    .map(link => link.getAttribute('href'))
    .filter(href => href?.startsWith('#') && href.length > 1)
    .map(href => href.slice(1));
}

function getVisibleSectionId() {
  // Live layout (offsetTop cache goes stale after lazy CSS/images).
  // Score sections by overlap with a reading band just below the sticky nav.
  const navHeight = state.nav?.offsetHeight || 0;
  const bandTop = navHeight + 72;
  const bandBottom = bandTop + Math.min(300, Math.max(180, window.innerHeight * 0.32));
  const sectionIds = getNavSectionIds();

  let bestId = null;
  let bestScore = -1;

  sectionIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    // Ignore sections fully above the band or mostly below the fold
    if (r.bottom <= bandTop || r.top >= bandBottom) return;
    const overlap = Math.max(0, Math.min(r.bottom, bandBottom) - Math.max(r.top, bandTop));
    // Prefer sections whose heading is near the band (tie-break)
    const headingBias = r.top <= bandBottom && r.top >= bandTop - 40 ? 40 : 0;
    const score = overlap + headingBias;
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  });

  if (bestId) return bestId;
  return window.scrollY <= SCROLLED_THRESHOLD ? sectionIds[0] : null;
}

function clearStabilizeTimers() {
  state.stabilizeTimers.forEach(timerId => window.clearTimeout(timerId));
  state.stabilizeTimers = [];
}

function getSectionOffset() {
  // Keep in sync with CSS scroll-margin-top on sections
  return (state.nav?.offsetHeight || 52) + 20;
}

function withNativeScrollJump(callback) {
  const root = document.documentElement;
  const body = document.body;
  const previousRootBehavior = root.style.scrollBehavior;
  const previousBodyBehavior = body?.style.scrollBehavior || '';

  root.classList.add('native-scroll-jump');
  root.style.scrollBehavior = 'auto';
  if (body) body.style.scrollBehavior = 'auto';

  try {
    callback();
  } finally {
    window.setTimeout(() => {
      root.classList.remove('native-scroll-jump');
      root.style.scrollBehavior = previousRootBehavior;
      if (body) body.style.scrollBehavior = previousBodyBehavior;
    }, 160);
  }
}

function stabilizeScrollToSection(sectionId) {
  clearStabilizeTimers();

  // Cancel timers instantly if the user starts manually scrolling or interacting
  const cancelTimers = () => clearStabilizeTimers();
  window.addEventListener('wheel', cancelTimers, { passive: true, once: true });
  window.addEventListener('touchstart', cancelTimers, { passive: true, once: true });
  window.addEventListener('mousedown', cancelTimers, { passive: true, once: true });
  window.addEventListener('keydown', cancelTimers, { passive: true, once: true });

  // Sections above target can expand during lazy load; re-align across early + late reflow phases.
  const section = document.getElementById(sectionId);
  if (!section) return;
  let previousTop = section.getBoundingClientRect().top + window.scrollY;
  const checkpoints = isDesktop()
    ? [220, 700, 1250, 1850, 2450, 3200]
    : [220, 700, 1250, 1850, 2450, 3400, 4600];
  checkpoints.forEach(delay => {
    const timerId = window.setTimeout(() => {
      const target = document.getElementById(sectionId);
      if (!target || !state.nav) return;
      if (window.location.hash.replace('#', '').trim() !== sectionId) return;

      const expectedTop = getSectionOffset();
      const headingTop = target.getBoundingClientRect().top;
      // A section above the link can also shrink. Only follow that change
      // when it accounts for the entire overshoot, never a reader's scroll.
      const documentTop = headingTop + window.scrollY;
      const layoutDelta = documentTop - previousTop;
      previousTop = documentTop;
      if (headingTop < expectedTop - 18 && headingTop - layoutDelta < expectedTop - 18) return;
      const delta = headingTop - expectedTop;
      if (Math.abs(delta) <= 18) return;

      withNativeScrollJump(() => {
        window.scrollBy({
          top: delta,
          behavior: 'auto',
        });
      });
    }, delay);

    state.stabilizeTimers.push(timerId);
  });
}

function syncSectionHash(sectionId) {
  const href = `#${sectionId}`;
  if (window.location.hash === href) {
    return;
  }

  try {
    window.history.pushState(null, '', href);
  } catch {
    window.location.hash = sectionId;
  }

  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function scrollToSection(sectionId) {
  const target = document.getElementById(sectionId);
  if (!target || !state.nav) return;

  // Clear previous focus ring
  document.querySelectorAll('section.nav-target-focus').forEach(el => {
    el.classList.remove('nav-target-focus');
  });

  const navOffset = getSectionOffset();
  const top = target.getBoundingClientRect().top + window.scrollY - navOffset;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const distance = Math.abs((window.scrollY || window.pageYOffset || 0) - top);
  // Prefer instant jump for long distances so the full section lands correctly
  const useSmoothScroll = !prefersReducedMotion && distance <= window.innerHeight * 1.75;

  const targetTop = Math.max(0, top);

  const finishFocus = () => {
    target.classList.add('nav-target-focus');
    window.setTimeout(() => target.classList.remove('nav-target-focus'), 1100);
    // Snap once more after paint so lazy CSS/images don't leave a gap under the island
    window.requestAnimationFrame(() => {
      if (!state.stabilizeTimers.length || window.location.hash !== '#' + sectionId) return;
      const delta = target.getBoundingClientRect().top - navOffset;
      if (Math.abs(delta) > 8) {
        withNativeScrollJump(() => {
          window.scrollBy({ top: delta, behavior: 'auto' });
        });
      }
    });
  };

  stabilizeScrollToSection(sectionId);
  if (useSmoothScroll) {
    window.scrollTo({
      top: targetTop,
      behavior: 'smooth',
    });
    state.stabilizeTimers.push(
      window.setTimeout(finishFocus, Math.min(520, 180 + distance * 0.12))
    );
  } else {
    withNativeScrollJump(() => {
      window.scrollTo({
        top: targetTop,
        behavior: 'auto',
      });
    });
    finishFocus();
  }
}

function closeOverlayMenu() {
  if (!document.body.classList.contains('menu-open')) return;
  document.body.classList.remove('menu-open');
  const overlayMenu = document.getElementById('overlay-menu');
  overlayMenu?.style.setProperty('display', 'none', 'important');
  overlayMenu?.setAttribute('aria-hidden', 'true');
  overlayMenu?.setAttribute('inert', '');
  const menuToggle = document.getElementById('menu-btn');
  menuToggle?.setAttribute('aria-expanded', 'false');
}

function bindNavLinks() {
  state.navLinks.forEach(link => {
    if (link.dataset.navBound === 'true') return;
    link.dataset.navBound = 'true';

    link.addEventListener('click', event => {
      const href = link.getAttribute('href');
      if (!href || !href.startsWith('#')) return;

      const sectionId = href.slice(1);
      event.preventDefault();
      if (sectionId === 'projects') {
        window.__ensureProjectsShowcase?.();
      }
      setActiveLinkBySectionId(sectionId);
      scrollToSection(sectionId);
      syncSectionHash(sectionId);
    });
  });
}

function bindOverlayLinks() {
  state.overlayLinks.forEach(link => {
    if (link.dataset.navBound === 'true') return;
    link.dataset.navBound = 'true';

    link.addEventListener('click', event => {
      const href = link.getAttribute('href');
      if (!href || !href.startsWith('#')) return;

      const sectionId = href.slice(1);
      if (!document.getElementById(sectionId)) return;

      event.preventDefault();
      // Never restore previous scroll position when navigating to a chosen section
      closeOverlayMenu();
      if (sectionId === 'projects') {
        window.__ensureProjectsShowcase?.();
      }
      setActiveLinkBySectionId(sectionId);
      scrollToSection(sectionId);
      syncSectionHash(sectionId);
    });
  });
}

function bindHashSync() {
  if (state.hashSyncBound) return;
  state.hashSyncBound = true;

  window.addEventListener('hashchange', () => {
    const id = window.location.hash.replace('#', '').trim();
    if (id) {
      setActiveLinkBySectionId(id);
    }
    // Native fragment jumps (View projects, Skip to Projects) can keep
    // smooth-scrolling while lazy sections resize, which leaves the heading
    // above the viewport. Reuse the same settled section jump as the navbar.
    if (id === 'projects' && document.getElementById('projects')) {
      window.__ensureProjectsShowcase?.();
      scrollToSection('projects');
    }
  });
}

function bindScrollWheelForDesktopNav() {
  const navRail = state.nav?.querySelector('.nav-links.scrollable-nav');
  if (!navRail || navRail.dataset.wheelBound === 'true') return;
  navRail.dataset.wheelBound = 'true';

  navRail.addEventListener(
    'wheel',
    event => {
      if (!isDesktop()) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      navRail.scrollLeft += event.deltaY;
    },
    { passive: true }
  );
}

function bindKeyboardNavigation() {
  const navRail = state.nav?.querySelector('.nav-links.scrollable-nav');
  if (!navRail || navRail.dataset.keyboardBound === 'true') return;
  navRail.dataset.keyboardBound = 'true';

  if (!navRail.hasAttribute('tabindex')) {
    navRail.tabIndex = 0;
  }
  if (!navRail.hasAttribute('aria-label')) {
    navRail.setAttribute('aria-label', 'Primary sections');
  }

  navRail.addEventListener('keydown', event => {
    if (!isDesktop()) return;

    const supportedKeys = new Set(['ArrowRight', 'ArrowLeft', 'Home', 'End']);
    if (!supportedKeys.has(event.key)) return;

    const links = state.navLinks;
    if (!links.length) return;

    const focusedIndex = links.indexOf(document.activeElement);
    const activeIndex = links.findIndex(link => link.classList.contains('active'));
    let nextIndex = focusedIndex >= 0 ? focusedIndex : Math.max(0, activeIndex);

    if (event.key === 'ArrowRight') {
      nextIndex = Math.min(links.length - 1, nextIndex + 1);
    } else if (event.key === 'ArrowLeft') {
      nextIndex = Math.max(0, nextIndex - 1);
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = links.length - 1;
    }

    const targetLink = links[nextIndex];
    if (!targetLink) return;

    event.preventDefault();
    targetLink.focus({ preventScroll: true });
    targetLink.scrollIntoView({
      behavior: 'auto',
      block: 'nearest',
      inline: 'nearest',
    });
  });
}

function initSectionObserver() {
  const sections = getNavSectionIds()
    .map(id => document.getElementById(id))
    .filter(Boolean);
  if (!sections.length || !('IntersectionObserver' in window)) return;

  if (state.observer) {
    state.observer.disconnect();
  }

  state.observer = new IntersectionObserver(
    () => {
      // Always resolve with the band scorer — ratio ranking mis-highlights tall sections
      // (e.g. Projects stays active while Awards is the reading focus).
      const id = getVisibleSectionId();
      if (id) {
        state.currentActiveSectionId = id;
        setActiveLinkBySectionId(id);
      }
    },
    {
      threshold: [0, 0.15, 0.35, 0.55, 0.75],
      rootMargin: '-12% 0px -40% 0px',
    }
  );

  sections.forEach(section => state.observer.observe(section));
}

function updateSmartNavbar() {
  if (!state.nav) return;

  const currentY = Math.max(0, window.scrollY || window.pageYOffset || 0);
  const delta = currentY - state.lastY;

  if (delta > DELTA_THRESHOLD) {
    state.direction = 'down';
  } else if (delta < -DELTA_THRESHOLD) {
    state.direction = 'up';
  } else {
    state.direction = 'still';
  }

  // Update scrolled state for background effect (apple.com style)
  updateScrolledState();

  const isNearTop = currentY <= SCROLLED_THRESHOLD + 8;
  const canCompact = isDesktop() && currentY > COMPACT_THRESHOLD;
  if (isNearTop || !canCompact) {
    setCompactState(false);
  } else if (state.direction === 'down') {
    setCompactState(true);
  } else if (state.direction === 'up') {
    setCompactState(false);
  }

  // Update active link for top of page immediately without DOM querying
  if (isNearTop) {
    if (state.currentActiveSectionId !== 'home') {
      state.currentActiveSectionId = 'home';
      setActiveLinkBySectionId('home');
    }
  }

  state.lastY = currentY;
}

let sectionSpyTimer = null;
function scheduleVisibleSectionCheck() {
  if (sectionSpyTimer) return;
  sectionSpyTimer = window.setTimeout(() => {
    sectionSpyTimer = null;
    const currentY = Math.max(0, window.scrollY || window.pageYOffset || 0);
    if (currentY <= SCROLLED_THRESHOLD + 8) {
      if (state.currentActiveSectionId !== 'home') {
        state.currentActiveSectionId = 'home';
        setActiveLinkBySectionId('home');
      }
      return;
    }
    const visibleSectionId = getVisibleSectionId();
    if (visibleSectionId && visibleSectionId !== state.currentActiveSectionId) {
      state.currentActiveSectionId = visibleSectionId;
      setActiveLinkBySectionId(visibleSectionId);
    }
  }, 100);
}

function handleSmartNavbar() {
  updateSmartNavbar();
}

function handleScrollAwareChatbot() {
  // Stable floating action dock — no layout thrash
}

function onScroll() {
  if (state.ticking) return;
  state.ticking = true;
  requestAnimationFrame(() => {
    handleSmartNavbar();
    state.ticking = false;
  });
  scheduleVisibleSectionCheck();
}

function onResize() {
  if (!state.nav) return;
  const desktop = isDesktop();

  if (!desktop) {
    setCompactState(false);
  }

  setNavVisibility(false);

  if (desktop) {
    closeOverlayMenu();
  }

  revealActiveDesktopLink();
  syncNavRailOverflow();
}

function dedupeNavLinks(links) {
  const seen = new Set();
  return links.filter(link => {
    const href = (link.getAttribute('href') || '').trim();
    if (!href) return false;
    if (seen.has(href)) {
      // Hide accidental duplicate anchors in the island rail
      link.hidden = true;
      link.setAttribute('aria-hidden', 'true');
      link.style.display = 'none';
      return false;
    }
    seen.add(href);
    return true;
  });
}

function initSmartNavbar() {
  if (window.__smartNavbarInitialized) {
    return;
  }

  state.nav = document.querySelector('.global-nav.dynamic-island, .global-nav');
  if (!state.nav) return;

  window.__smartNavbarInitialized = true;

  state.navLinks = dedupeNavLinks(
    Array.from(state.nav.querySelectorAll('.nav-link[href^="#"], .nav-link[data-nav-section]'))
  );
  state.overlayLinks = dedupeNavLinks(
    Array.from(
      document.querySelectorAll(
        '#overlay-menu .menu-item[href^="#"], #overlay-menu .menu-item[data-nav-section]'
      )
    )
  );
  state.lastY = Math.max(0, window.scrollY || window.pageYOffset || 0);

  window.__smartNavbarHandlesDynamicIsland = true;
  state.nav.dataset.smartNav = 'true';
  state.nav.dataset.morphState = 'default';
  state.nav.dataset.navVisibility = 'visible';
  state.nav.dataset.compactState = 'default';

  bindNavLinks();
  bindOverlayLinks();
  bindHashSync();
  bindScrollWheelForDesktopNav();
  bindKeyboardNavigation();
  initSectionObserver();
  syncNavRailOverflow();

  const initialHash = window.location.hash.replace('#', '').trim();
  setActiveLinkBySectionId(initialHash || getVisibleSectionId() || 'home');
  if (
    initialHash &&
    !initialHash.startsWith('currently-tab-') &&
    document.getElementById(initialHash)
  ) {
    scrollToSection(initialHash);
  }
  updateSmartNavbar();
  updateScrolledState();

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('load', syncNavRailOverflow, { once: true });
  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    document.fonts.ready.then(syncNavRailOverflow).catch(() => {});
  }
}

function syncNavRailOverflow() {
  const navRail = state.nav?.querySelector('.nav-links.scrollable-nav');
  if (!navRail) return;
  const overflowing = navRail.scrollWidth > navRail.clientWidth + 2;
  navRail.classList.toggle('is-overflowing', overflowing);
}

function initNavRailResizeObserver() {
  const navRail = state.nav?.querySelector('.nav-links.scrollable-nav');
  if (!navRail || typeof ResizeObserver === 'undefined') return;
  if (state.railObserver) {
    state.railObserver.disconnect();
  }
  state.railObserver = new ResizeObserver(() => {
    requestAnimationFrame(syncNavRailOverflow);
  });
  state.railObserver.observe(navRail);
}

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    () => {
      initSmartNavbar();
      initNavRailResizeObserver();
    },
    {
      once: true,
    }
  );
} else {
  initSmartNavbar();
  initNavRailResizeObserver();
}

/**
 * Cleanup function for the navbar
 */
function destroySmartNavbar() {
  clearStabilizeTimers();

  if (state.observer) {
    state.observer.disconnect();
    state.observer = null;
  }

  if (state.railObserver) {
    state.railObserver.disconnect();
    state.railObserver = null;
  }

  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('resize', onResize);

  if (state.nav) {
    state.nav.dataset.smartNav = 'false';
    state.nav.dataset.navVisibility = 'visible';
    state.nav.dataset.compactState = 'default';
  }

  state.nav = null;
  state.navLinks = [];
  state.overlayLinks = [];
  state.isCompact = false;
}

export {
  handleSmartNavbar,
  handleScrollAwareChatbot,
  initSmartNavbar,
  destroySmartNavbar,
  setMorphState,
  setNavVisibility,
  updateScrolledState,
};
