import { whoburnedmoreProfile as usage } from '../../src/js/data/whoburnedmore-data.js';
import { TEST_COUNTS } from '../../src/js/data/portfolio-public-data.js';
import { codexProfile } from '../../src/js/modules/usage-profiles.js';
import { expect, test } from './helpers/isolated-test.js';
import {
  gotoSite,
  gotoSiteReady,
  scrollSelectorIntoView as scrollIntoViewHelper,
} from './helpers/site.js';

const navSections = [
  'home',
  'about',
  'skills',
  'experience',
  'projects',
  'education',
  'publications',
  'awards',
  'recommendations',
  'certifications',
  'blog',
  'contact',
  'debug-runner-section',
];

const sectionUrlPatterns = {
  projects: /#projects$/,
  education: /#education$/,
  contact: /#contact$/,
};

const waitForTravelMap = async page => {
  const mapContainer = page.locator('#map-container');
  await mapContainer.waitFor({ state: 'attached', timeout: 30_000 });
  await page.waitForFunction(
    () =>
      document.getElementById('map-container')?.dataset.mapReady === 'true' ||
      document.querySelector('#map-container canvas'),
    null,
    { timeout: 45_000 }
  );
  await expect(mapContainer.locator('canvas').first()).toBeVisible({ timeout: 10_000 });
};

const waitForCurrentlyReady = async page => {
  const currentlySection = page.locator('#currently-section');
  await expect(currentlySection).toBeAttached({ timeout: 30_000 });
  await scrollSelectorIntoView(page, '#currently-section');
  await page.waitForSelector('#shows-grid .media-card', { state: 'attached', timeout: 30_000 });
  await page.waitForFunction(
    () => document.getElementById('currently-section')?.dataset.currentlyInit === 'true',
    null,
    { timeout: 20_000 }
  );
};

const scrollSelectorIntoView = scrollIntoViewHelper;

const criticalLayoutChecks = [
  {
    name: 'projects grid',
    selector: '#github-projects-container',
    expectedDisplay: 'grid',
  },
  {
    name: 'education timeline',
    selector: '.education-timeline',
    expectedDisplay: 'block',
  },
  {
    name: 'recommendations grid',
    selector: '.recommendations-grid',
    expectedDisplay: 'grid',
  },
  {
    name: 'certifications grid',
    selector: '.certifications-grid',
    expectedDisplay: 'grid',
  },
];

const criticalOverflowChecks = [
  { name: 'projects content', selector: '#github-projects-container' },
  { name: 'education content', selector: '.education-timeline' },
  { name: 'recommendations content', selector: '.recommendations-grid' },
  { name: 'certifications content', selector: '.certifications-grid' },
];

test.describe('Chrome smoke tests', () => {
  test('homepage renders critical landmarks', async ({ page }) => {
    await gotoSiteReady(page);

    await expect(page).toHaveTitle(/Mangesh Raut/i);
    await expect(page.locator('#global-nav, .global-nav').first()).toBeAttached();
    await expect(page.locator('#main-content')).toBeAttached();
    await expect(page.locator('section#home')).toBeAttached();
    await expect(page.locator('#selected-work, a[href="#selected-work"]')).toHaveCount(0);
    await expect(page.locator('#projects')).toBeAttached();
    await expect(page.locator('#portfolio-reach')).toBeAttached();
    await expect(page.locator('#reach-count')).toBeAttached();
    await expect(page.locator('section#contact')).toBeAttached();
  });

  test('homepage hero keeps a composed first viewport without oversized internal gaps', async ({
    page,
  }) => {
    await gotoSiteReady(page);

    const metrics = await page.locator('#home').evaluate(home => {
      const layout = home.querySelector('.hero-layout-wrapper');
      const layoutStyle = layout ? getComputedStyle(layout) : null;
      const layoutBox = layout?.getBoundingClientRect();
      const homeBox = home.getBoundingClientRect();
      const aboutBox = document.querySelector('#about')?.getBoundingClientRect();
      const boxes = [
        '.hero-image-block',
        '.hero-header',
        '.hero-role-flip',
        '.hero-insights-band',
        '.music-card',
        '.hero-body',
        '.hero-footer',
      ]
        .map(selector => home.querySelector(selector)?.getBoundingClientRect())
        .filter(Boolean);

      return {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        width: home.scrollWidth,
        clientWidth: home.clientWidth,
        layoutDisplay: layoutStyle?.display ?? '',
        layoutDirection: layoutStyle?.flexDirection ?? '',
        centerDelta: layoutBox
          ? Math.abs(layoutBox.left + layoutBox.width / 2 - window.innerWidth / 2)
          : Number.POSITIVE_INFINITY,
        homeBottom: homeBox.bottom,
        aboutTop: aboutBox?.top ?? 0,
        largestGap: boxes
          .slice(1)
          .reduce((max, box, index) => Math.max(max, box.top - boxes[index].bottom), 0),
      };
    });

    expect(metrics.width).toBeLessThanOrEqual(metrics.clientWidth + 1);
    expect(metrics.layoutDisplay).toBe('flex');
    expect(metrics.layoutDirection).toBe('column');
    expect(metrics.centerDelta).toBeLessThanOrEqual(6);
    expect(metrics.homeBottom).toBeGreaterThanOrEqual(metrics.viewportHeight - 1);
    expect(metrics.aboutTop).toBeGreaterThanOrEqual(metrics.viewportHeight - 1);
    expect(metrics.largestGap).toBeLessThan(32);
  });

  test('resume dropdown opens below its button without a translucent panel', async ({ page }) => {
    await gotoSiteReady(page);

    const toggle = page.locator('#resume-dropdown-toggle');
    const menu = page.locator('#resume-dropdown-menu');
    await toggle.click();
    await expect(menu).toHaveAttribute('data-placement', 'bottom');

    const placement = await page.evaluate(() => {
      const toggleBox = document.querySelector('#resume-dropdown-toggle')?.getBoundingClientRect();
      const menuNode = document.querySelector('#resume-dropdown-menu');
      const menuBox = menuNode?.getBoundingClientRect();
      const style = menuNode ? getComputedStyle(menuNode) : null;
      return {
        gap: toggleBox && menuBox ? menuBox.top - toggleBox.bottom : Number.NEGATIVE_INFINITY,
        bottom: menuBox?.bottom ?? Number.POSITIVE_INFINITY,
        height: menuBox?.height ?? Number.POSITIVE_INFINITY,
        viewportHeight: window.innerHeight,
        background: style?.backgroundColor ?? '',
        backdrop: style?.backdropFilter ?? '',
        overflowY: style?.overflowY ?? '',
      };
    });

    expect(placement.gap).toBeGreaterThanOrEqual(6);
    expect(placement.bottom).toBeLessThanOrEqual(placement.viewportHeight + 1);
    expect(placement.height).toBeLessThanOrEqual(112);
    expect(placement.background).toBe('rgb(255, 255, 255)');
    expect(placement.backdrop).toBe('none');
    expect(placement.overflowY).toBe('visible');
    await expect(menu.locator('.resume-dropdown-item')).toHaveCount(2);
    await expect(menu.locator('.resume-menu-header')).toHaveCount(0);
  });

  test('travel atlas search, empty state, and reset flow work', async ({ page }) => {
    test.setTimeout(150_000);
    await gotoSite(page, '/travel');

    await expect(page).toHaveTitle(/Travel Atlas/i);
    await expect(page.locator('#travel-sidebar')).toBeVisible();
    const loadMap = page.locator('#travel-map-load');
    await loadMap.click();
    if (process.env.PORTFOLIO_LOCAL_ONLY === '1') {
      await expect(loadMap).toHaveText(/Retry interactive map/);
    } else {
      await waitForTravelMap(page);
    }
    await expect(page.locator('#travel-results-summary')).toContainText('places across');
    await expect(page.locator('#country-chapters')).toHaveCount(0);

    const stops = page.locator('.travel-stop');
    await expect(stops.first()).toBeVisible({ timeout: 20_000 });
    const initialStopCount = await stops.count();
    expect(initialStopCount).toBeGreaterThan(50);

    const timelineHeight = await page
      .locator('#travel-timeline')
      .evaluate(node => node.scrollHeight);
    const isMobile = page.viewportSize() ? page.viewportSize().width <= 768 : false;
    expect(timelineHeight).toBeGreaterThan(isMobile ? 150 : 300);

    if (isMobile) {
      await expect(page.locator('#spotlight-tour')).toBeHidden();
    } else {
      await page.locator('#spotlight-tour').click();
      await expect(page.locator('#spotlight-tour')).toHaveAttribute('aria-pressed', 'true');
    }

    await page.locator('#place-search').fill('zzzz-no-match');
    if (!isMobile) {
      await expect(page.locator('#spotlight-tour')).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(page.locator('.travel-empty-state')).toBeVisible();

    await page.locator('[data-reset-travel]').click();
    await expect(page.locator('#place-search')).toHaveValue('');
    await expect(page.locator('.travel-stop')).toHaveCount(initialStopCount);

    await page.locator('#place-search').fill('Pune');
    await expect(page.locator('#travel-results-summary')).toContainText('"Pune"');
    await expect(page.locator('.travel-stop')).toHaveCount(2);
    await expect(page.locator('.travel-stop__name')).toHaveText(['Pune', 'Sinhagad Fort']);
  });

  test('skip links are keyboard reachable', async ({ page }) => {
    await gotoSiteReady(page);

    const skipLink = page.locator('.skip-link[href="#home"]').first();

    await expect(skipLink).toHaveAttribute('href', '#home');
    await skipLink.focus();
    await expect(skipLink).toBeFocused();
  });

  test('accessibility toolbar is visible with core actions', async ({ page }) => {
    await gotoSiteReady(page);

    await page.waitForSelector('.a11y-toolbar', { state: 'attached' });
    const toolbar = page.locator('.a11y-toolbar');
    await expect(toolbar).toBeAttached();

    const buttons = toolbar.locator('button');
    await expect(buttons).toHaveCount(7);

    const labels = await buttons.evaluateAll(nodes =>
      nodes.map(node => node.getAttribute('aria-label'))
    );
    expect(labels).toEqual([
      'Accessibility options',
      'Keyboard shortcuts',
      'Increase text size',
      'Decrease text size',
      'Toggle high contrast',
      'Toggle reduce motion',
      'Liquid Glass transparency',
    ]);

    // Accessibility toolbar controls must meet 44×44px touch targets when open.
    await page.locator('.a11y-toolbar__main').click();
    await expect(toolbar).toHaveClass(/is-open/);
    const sizes = await buttons.evaluateAll(nodes =>
      nodes.map(node => {
        const r = node.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      })
    );
    for (const size of sizes) {
      expect(size.w).toBeGreaterThanOrEqual(44);
      expect(size.h).toBeGreaterThanOrEqual(44);
    }

    // Share card entry point must remain present and unchanged by id
    await expect(page.locator('#website-share-toggle')).toHaveCount(1);
  });

  test('system monitor actions respond', async ({ page }) => {
    await gotoSite(page, '/monitor');

    await expect(page.locator('h1')).toHaveText(/System Monitor/i);
    await page.getByRole('tab', { name: 'Diagnostics', exact: true }).click();
    await expect(page.locator('#runtime-snapshot-card')).toBeVisible();

    const statusEl = page.locator('#backend-status');
    await statusEl.waitFor({ state: 'visible', timeout: 10000 });
    await expect(statusEl).not.toHaveText(/Checking/i, { timeout: 15000 });

    await expect(page.locator('#health-checks .health-item').first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('#status-distribution-chart .donut-chart')).toBeVisible({
      timeout: 15000,
    });

    // Verify Services tab view
    await page.locator('#tab-services').click();
    await expect(page.locator('#platform-health-grid .health-item').first()).toBeVisible({
      timeout: 15000,
    });

    const beforeTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );

    await page.locator('.control-center-actions button').first().click();

    // Verify Security tab event filter
    await page.locator('#tab-security').click();
    await page.locator('#event-filter').selectOption('warning');

    // Verify Deployments tab surface refresh
    await page.locator('#tab-deployments').click();
    const refreshButton = page.locator('button', { hasText: 'Refresh Surfaces' });
    await expect(refreshButton).toBeVisible();

    const responsePromise = page
      .waitForResponse(response => response.url().includes('/api/'), { timeout: 10000 })
      .catch(() => null);
    await refreshButton.click();
    await responsePromise;

    // Return to Overview tab to run health checks
    await page.locator('#tab-overview').click();
    const healthChecksPromise = page
      .waitForResponse(response => response.url().includes('/api/monitor/health'), {
        timeout: 10000,
      })
      .catch(() => null);
    await page.locator('#btn-run-health-checks').click();
    await healthChecksPromise;
    await expect(page.locator('#uptime-history-grid .availability-matrix')).toBeVisible({
      timeout: 10000,
    });

    await page.locator('#theme-toggle').click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', beforeTheme || '');

    const afterTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    expect(afterTheme).not.toBe(beforeTheme);
  });

  test('search overlay opens and closes', async ({ page }) => {
    await gotoSiteReady(page);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));

    const openSearch = page.locator('#search-toggle');
    const closeSearch = page.locator('#search-close');
    const searchOverlay = page.locator('#search-overlay');
    const searchInput = page.locator('#search-input');

    await openSearch.waitFor({ state: 'visible' });
    await searchOverlay.waitFor({ state: 'attached' });
    await searchInput.waitFor({ state: 'attached' });

    await expect(searchOverlay).not.toHaveClass(/active/);

    const activateSearch = async () => {
      await openSearch.click();
      await expect(searchOverlay).toHaveClass(/active/, { timeout: 15_000 });
      await expect(searchInput).toBeFocused({ timeout: 10_000 });
    };

    // Search module/styles can lazy-load on first interaction — retry once if needed.
    try {
      await activateSearch();
    } catch {
      await page.waitForTimeout(800);
      await activateSearch();
    }

    await closeSearch.click();
    await expect(searchOverlay).not.toHaveClass(/active/);

    // Keyboard shortcut should also open the overlay after lazy-loading hooks are ready.
    await page.keyboard.press('Control+k');
    await expect(searchOverlay).toHaveClass(/active/, { timeout: 15_000 });
    await expect(searchInput).toBeFocused({ timeout: 10_000 });

    await page.keyboard.press('Escape');
    await expect(searchOverlay).not.toHaveClass(/active/);
  });

  test('contact nav route works', async ({ page }) => {
    await gotoSite(page);

    const isMobile = (page.viewportSize()?.width ?? 1440) <= 1150;
    if (isMobile) {
      await page.locator('#menu-btn').click();
      await page.locator('#overlay-menu').waitFor({ state: 'visible' });
      await page.locator('#overlay-menu a.menu-item[href="#contact"]').click();
    } else {
      await page.locator('a.nav-link[href="#contact"]').first().click();
    }

    await expect(page).toHaveURL(/#contact$/);
    await expect(page.locator('section#contact')).toBeVisible();
  });

  test('mobile overlay menu does not snap the page back near the top', async ({ page }) => {
    const isMobile = page.viewportSize() ? page.viewportSize().width <= 768 : false;
    if (!isMobile) {
      return;
    }

    await gotoSiteReady(page);

    await page.evaluate(() => {
      const scrollHeight = document.documentElement.scrollHeight;
      window.scrollTo({
        top: Math.max(0, scrollHeight - window.innerHeight - 1000),
        behavior: 'instant',
      });
    });
    await page.waitForFunction(() => window.scrollY > 500);

    const beforeY = await page.evaluate(() => window.scrollY);
    await page.locator('#menu-btn').click();
    await page.waitForSelector('body.menu-open');
    await page.locator('#overlay-menu').waitFor({ state: 'visible' });

    const openState = await page.evaluate(beforeScrollY => {
      return {
        beforeY: beforeScrollY,
        bodyClass: document.body.className,
        bodyTop: document.body.style.top,
        duringY: window.scrollY,
        overflow: getComputedStyle(document.body).overflow,
        touchAction: getComputedStyle(document.body).touchAction,
      };
    }, beforeY);

    expect(openState.bodyClass).toContain('menu-open');
    expect(openState.overflow).toBe('hidden');
    expect(openState.touchAction).toBe('none');
    expect(openState.beforeY).toBeGreaterThan(500);
    expect(openState.bodyTop).toBe('');
    expect(openState.duringY).toBeGreaterThan(500);
    await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');
    await page.locator('#close-menu-btn').click();
    await expect(page.locator('body')).not.toHaveClass(/menu-open/);
    await expect(page.locator('#menu-btn')).toBeFocused();
    const restoredY = await page.evaluate(() => window.scrollY);
    expect(Math.abs(restoredY - openState.duringY)).toBeLessThan(800);

    // A fresh scroll must win over any outstanding menu animation.
    await page.evaluate(() => {
      window.scrollTo({ top: window.scrollY - 1100, behavior: 'instant' });
    });
    await page.waitForTimeout(450);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(restoredY - 800);
  });

  test('desktop resize preserves reading position with the menu closed', async ({ page }) => {
    if (page.viewportSize().width < 1200) return;
    await gotoSiteReady(page);
    await page.evaluate(() => window.scrollTo({ top: 2400, behavior: 'instant' }));
    await page.waitForTimeout(600);
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(800);
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width, height: height - 60 });
    await page.waitForTimeout(450);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(80);
  });

  test('support selections fit inside the rounded track', async ({ page }) => {
    await gotoSite(page, '/#contact');
    const track = page.locator('.support-mode-toggle');
    await track.scrollIntoViewIfNeeded();
    for (const button of await track.getByRole('tab').all()) {
      await button.click();
      await expect(button).toHaveAttribute('aria-selected', 'true');
      const fits = await button.evaluate(el => {
        const r = el.getBoundingClientRect();
        const parent = el.parentElement.getBoundingClientRect();
        return (
          parseFloat(getComputedStyle(el).borderRadius) >= r.height / 2 &&
          r.left > parent.left &&
          r.right < parent.right &&
          r.top > parent.top &&
          r.bottom < parent.bottom &&
          el.scrollWidth <= el.clientWidth + 1 &&
          parent.height < r.height * 2
        );
      });
      expect(fits).toBe(true);
    }
  });

  test('navbar fast clicks land on intended sections during lazy loading', async ({ page }) => {
    const targets = ['projects', 'education', 'contact'];
    const context = page.context();

    await Promise.all(
      targets.map(async sectionId => {
        const targetPage = await context.newPage();
        try {
          await gotoSite(targetPage);
          const isMobile = (targetPage.viewportSize()?.width ?? 1440) <= 1150;
          if (isMobile) {
            await targetPage.locator('#menu-btn').click();
            await targetPage.locator('#overlay-menu').waitFor({ state: 'visible' });
            await targetPage.locator(`#overlay-menu a.menu-item[href="#${sectionId}"]`).click();
          } else {
            await targetPage.locator(`a.nav-link[href="#${sectionId}"]`).first().click();
          }

          await expect(targetPage).toHaveURL(sectionUrlPatterns[sectionId]);
        } finally {
          await targetPage.close();
        }
      })
    );
  });

  test('all primary nav sections are reachable', async ({ page }) => {
    test.setTimeout(60_000);
    await gotoSiteReady(page);

    const sectionStates = await page.evaluate(
      ids =>
        ids.map(id => {
          const node = document.querySelector(`section#${id}`);
          if (!node) return { id, exists: false, linkable: false };
          return {
            id,
            exists: true,
            linkable: node.id === id && node.tagName.toLowerCase() === 'section',
            height: node.getBoundingClientRect().height,
          };
        }),
      navSections
    );

    for (const state of sectionStates) {
      expect(state.exists, `${state.id} should exist`).toBe(true);
      expect(state.linkable, `${state.id} should be section-linkable`).toBe(true);
      expect(state.height, `${state.id} should have layout height`).toBeGreaterThan(0);
    }
  });

  test('critical section layouts remain consistent in light/dark themes', async ({ page }) => {
    await gotoSiteReady(page);

    for (const theme of ['light', 'dark']) {
      await page.evaluate(mode => {
        globalThis.document.documentElement.classList.toggle('dark', mode === 'dark');
        globalThis.localStorage.setItem('theme', mode);
      }, theme);
      await page.waitForFunction(mode => {
        return document.documentElement.classList.contains('dark') === (mode === 'dark');
      }, theme);

      await Promise.all(
        criticalLayoutChecks.map(async check => {
          const sectionNode = page.locator(check.selector);
          await expect(sectionNode, `${check.name} exists in ${theme}`).toBeAttached();
          const display = await sectionNode.evaluate(
            node => globalThis.getComputedStyle(node).display
          );
          expect(
            display,
            `${check.name} should render as ${check.expectedDisplay} in ${theme}`
          ).toBe(check.expectedDisplay);
        })
      );
    }
  });

  test('critical sections do not introduce horizontal overflow', async ({ page }) => {
    await gotoSiteReady(page);

    const overflowStates = await page.evaluate(
      checks =>
        checks.map(check => {
          const node = document.querySelector(check.selector);
          return {
            name: check.name,
            exists: Boolean(node),
            overflowPx: node ? node.scrollWidth - node.clientWidth : null,
          };
        }),
      criticalOverflowChecks
    );

    for (const state of overflowStates) {
      expect(state.exists, `${state.name} exists`).toBe(true);
      expect(state.overflowPx, `${state.name} overflow should be measurable`).not.toBeNull();
      expect(state.overflowPx, `${state.name} overflow should be <= 2px`).toBeLessThanOrEqual(2);
    }
  });

  test('contact page removes portfolio reach and keeps currently media deduplicated', async ({
    page,
  }) => {
    await gotoSite(page, '/#contact');
    await waitForCurrentlyReady(page);

    await expect(page.locator('.contact-label', { hasText: 'Portfolio Reach' })).toHaveCount(0);

    const showsTab = page.locator('.currently-tab[data-tab="shows"]');
    const booksTab = page.locator('.currently-tab[data-tab="books"]');

    await showsTab.click();
    await expect(page.locator('#shows-content')).toHaveClass(/active/);

    const showTitles = await page.locator('#shows-grid .media-card h4').allTextContents();
    expect(new Set(showTitles).size, 'show and movie cards should be unique').toBe(
      showTitles.length
    );

    const showPosterSources = await page
      .locator('#shows-grid .media-card .media-poster img')
      .evaluateAll(nodes => nodes.map(node => node.getAttribute('src') || ''));
    expect(
      showPosterSources.every(
        src => src.includes('assets/images/currently/') && /\.(jpg|webp)$/.test(src)
      ),
      'show and movie cards should use local raster poster assets'
    ).toBe(true);

    const screen = page.locator('#shows-content');
    const note = page.locator('#shows-note');
    await expect(note).toBeHidden();
    await expect(screen.locator('.media-note-toggle')).toHaveCount(27);
    const posters = screen.locator('#shows-grid');
    const nextTitle = screen.getByRole('button', { name: 'Next title' });
    const prevTitle = screen.getByRole('button', { name: 'Previous title' });
    await expect(prevTitle).toBeDisabled();
    await nextTitle.click();
    await expect.poll(() => posters.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await prevTitle.click();
    await expect.poll(() => posters.evaluate(el => el.scrollLeft)).toBe(0);
    await screen.getByRole('combobox').selectOption('Movie');
    await screen.getByRole('searchbox').fill('RRR');
    await expect(screen.locator('.show-card:visible')).toHaveCount(1);
    const rrr = screen.getByRole('button', { name: 'Notes for RRR', exact: true });
    await rrr.press('Enter');
    await expect(note).toBeVisible();
    await expect(nextTitle).toBeHidden();
    await expect.poll(() => note.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(note).toContainText('Naatu Naatu');
    await expect(note.getByRole('link', { name: 'Find on IMDb' })).toHaveAttribute(
      'href',
      /imdb.com.*RRR/
    );
    await page.keyboard.press('Escape');
    await expect(note).toBeHidden();
    await expect(rrr).toBeFocused();
    await screen.getByRole('searchbox').fill('not on shelf');
    await expect(screen.locator('output')).toHaveText('No matching titles');
    await screen.getByRole('searchbox').clear();
    await screen.getByRole('combobox').selectOption('');
    await screen.getByRole('button', { name: 'View all' }).click();
    await expect(screen.locator('#shows-grid')).toHaveCSS('display', 'grid');
    await screen.getByRole('button', { name: 'Notes for CID', exact: true }).click();
    await note.locator('[data-next-note]').click();
    await expect(note.locator('h4')).toHaveText('Mirzapur');
    await note.locator('[data-close-note]').click();

    await booksTab.scrollIntoViewIfNeeded();
    await booksTab.click();
    await expect(page.locator('#books-content')).toHaveClass(/active/);

    const bookTitles = await page.locator('#books-grid .book-card h4').allTextContents();
    expect(new Set(bookTitles).size, 'book cards should be unique').toBe(bookTitles.length);

    const bookCoverSources = await page
      .locator('#books-grid .book-cover-img')
      .evaluateAll(nodes => nodes.map(node => node.getAttribute('src') || ''));
    expect(
      bookCoverSources.every(
        src => src.includes('assets/images/currently/') && /\.(jpg|webp)$/.test(src)
      ),
      'book cards should use local raster cover assets'
    ).toBe(true);

    expect(bookTitles[0]).toBe('Atomic Habits');
    expect(bookTitles).toHaveLength(9);
    for (const card of await page.locator('.book-card').all()) {
      await expect(card.locator('li')).toHaveCount(6);
      await expect(card.locator('input[type=checkbox]')).toHaveCount(3);
      await expect(card.locator('dd')).toHaveCount(3);
    }
    const shelf = page.locator('#books-grid');
    await page.locator('#book-next').click();
    await expect.poll(() => shelf.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await page.locator('#book-prev').click();
    await expect.poll(() => shelf.evaluate(el => el.scrollLeft)).toBe(0);
    await page.locator('#book-expand').click();
    await expect(page.locator('#books-grid')).toHaveCSS('display', 'grid');
    if (page.viewportSize().width >= 1200) {
      const cards = page.locator('#books-grid .book-card');
      await expect
        .poll(() =>
          cards.evaluateAll(
            ([a, b]) => a.offsetTop === b.offsetTop && a.offsetLeft !== b.offsetLeft
          )
        )
        .toBe(true);
    }
    await page.locator('#book-genre').selectOption('Marathi');
    await expect(page.locator('.book-card:visible')).toHaveCount(2);
    await page.locator('#book-search').fill('guruji');
    await expect(page.locator('.book-card:visible')).toHaveCount(1);
    await page.getByRole('button', { name: 'Open notes for Shyamchi Aai' }).click();
    const task = page.locator('.book-card:visible input').first();
    await task.check();
    await expect(task).toBeChecked();
    await page.locator('#book-search').fill('Dune');
    await expect(page.locator('#book-count')).toHaveText('No matching books');
    await expect(page.locator('.book-card:visible')).toHaveCount(0);
  });

  test('mobile overlay preserves the reading position during late section loading', async ({
    page,
    hasTouch,
  }) => {
    if (page.viewportSize().width > 768) return;
    await gotoSite(page, '/#currently-tab-books');
    const title = page.locator('.book-card h4').first();
    await expect(title).toBeInViewport();
    const activate = selector =>
      hasTouch ? page.locator(selector).tap() : page.locator(selector).click();
    await expect(page.locator('html')).toHaveClass(/section-anchoring/);
    await expect(page.locator('#currently-tab-books')).toHaveAttribute('aria-selected', 'true');
    await activate('#menu-btn');
    await expect(page.locator('body')).toHaveClass(/menu-open/);
    const top = () => title.evaluate(node => node.getBoundingClientRect().top);
    const before = await top();
    const growth = await page.locator('#projects').evaluate(section => {
      section.style.setProperty('transition', 'none', 'important');
      const initial = section.offsetHeight;
      section.style.setProperty('min-height', initial + 1600 + 'px', 'important');
      return section.offsetHeight - initial;
    });
    expect(growth).toBeGreaterThanOrEqual(1600);
    await activate('#close-menu-btn');
    await expect(page.locator('body')).not.toHaveClass(/menu-open/);
    await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(3);
    await expect(title).toBeInViewport();
  });

  test('direct Books link opens readable Atomic Habits notes', async ({ page }) => {
    await gotoSite(page, '/#currently-tab-books');
    const first = page.locator('.book-card').first();
    await expect(first.locator('h4')).toHaveText('Atomic Habits');
    await expect(first.locator('h4')).toBeInViewport();
    await page.emulateMedia({ colorScheme: 'dark' });
    const notes = first.locator('.note-body');
    const toggle = first.locator('summary');
    await expect(notes).toBeHidden();
    await expect(toggle).toHaveCSS('display', 'flex');
    await expect(toggle).toHaveCSS('color', 'rgb(121, 71, 34)');
    await toggle.press('Enter');
    await expect(notes).toBeVisible();
    await expect(first.locator('.note-body')).toHaveCSS('background-color', 'rgb(253, 251, 247)');
    if (page.viewportSize().width >= 1024) {
      await expect
        .poll(() => first.evaluate(el => el.offsetWidth / el.parentElement.clientWidth))
        .toBeGreaterThan(0.96);
    }
    if (page.viewportSize().width <= 768) {
      // Reproduce a low shelf with the arrows still tappable and notes below the fold.
      await page.locator('#book-next').evaluate(button => {
        window.scrollBy({
          top: button.getBoundingClientRect().top - window.innerHeight + 160,
          behavior: 'instant',
        });
      });
      await expect(notes).not.toBeInViewport();
    }
    await page.locator('#book-next').click();
    const second = page.locator('.book-card').nth(1);
    await expect(second.locator('.note-body')).toBeInViewport();
    await expect(notes).toBeHidden();
    await page.locator('#book-prev').click();
    await expect(notes).toBeInViewport();
    await toggle.press('Space');
    await expect(notes).toBeHidden();
    await expect(first.locator('.note-cover h4')).toHaveCSS('color', 'rgb(38, 31, 25)');
  });

  test('contact offers the visitor MCP URL and both connector setup paths', async ({ page }) => {
    await gotoSite(page, '/#contact');
    const panel = page.locator('.inbox-connect');
    await expect(panel).toHaveCSS('display', 'block');
    const endpoint = 'https://portfolio-contact-mcp.mangeshraut712.workers.dev/mcp';
    await expect(panel.locator('code')).toBeHidden();
    for (const [name, target] of [
      ['ChatGPT', 'https://chatgpt.com/'],
      ['Claude', 'https://claude.ai/new'],
    ]) {
      const url = new URL(
        await panel.getByRole('link', { name, exact: true }).getAttribute('href')
      );
      expect(url.origin + url.pathname).toBe(target);
      expect(url.searchParams.get('q')).toContain(endpoint);
      expect(url.searchParams.get('q')).toContain('confirm');
    }
    await expect(panel.getByRole('link', { name: 'ChatGPT Dots' })).toHaveAttribute(
      'href',
      'https://chatgpt.com/dots/'
    );
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(panel.locator('.inbox-apps img')).toHaveCount(5);
    for (const name of ['Claude', 'Codex', 'ChatGPT Dots', 'Grok Bot']) {
      await expect(panel.locator(`[aria-label="${name}"] img`)).toHaveCSS('filter', 'none');
    }
    const grok = panel.getByRole('button', { name: 'Grok Bot' });
    await grok.click();
    await expect(panel.getByText(/In Grok Bot/)).toBeVisible();
    await expect(grok).toHaveAttribute('aria-expanded', 'true');
    await grok.click();
    await expect(panel.locator('code')).toBeHidden();
    await panel.getByRole('button', { name: 'Codex' }).click();
    await expect(panel.locator('code')).toBeVisible();
    await expect(panel.locator('code')).toHaveText(endpoint);
    await expect(panel.locator('details a')).toHaveCount(2);
    const copy = panel.getByRole('button', { name: 'Copy MCP server URL' });
    await expect(copy).toHaveAttribute('data-copy-text', endpoint);
    await copy.click();
    await expect(page.locator('#shadcn-copy-toast')).toHaveText('MCP server URL copied');
    await expect(panel.getByText(/Reconnecting starts a new mailbox/)).toBeVisible();
    await panel.locator('summary').press('Enter');
    await expect(panel.locator('code')).toBeHidden();
  });

  test('city explorer switches landmarks, time and camera', async ({ page }) => {
    await page.goto('cities.html');
    await expect(page.locator('#status')).toBeHidden();
    await expect(page.locator('h1')).toHaveText('Shaniwar Wada');
    await page.locator('#roads').selectOption('Bajirao Road');
    await page.locator('#philly').click();
    await page.locator('#roads').selectOption('Market Street');
    await expect(page.locator('h1')).toHaveText('City Hall');
    await page.locator('#year').press('Home');
    await expect(page.locator('output[for=year]')).toHaveText('1916');
    await page.locator('#hour').press('Home');
    await expect(page.locator('output[for=hour]')).toHaveText('00:00');
    await page.locator('#view').click();
    await expect(page.locator('#view')).toHaveText('Aerial view');
    await page.locator('#forward').click();
    await expect(page.locator('#roads')).toHaveValue('Market Street');
    await page.locator('#reset').click();
    await expect(page.locator('#year')).toHaveValue('2026');
    await expect(page.locator('#view')).toHaveText('Street view');
  });

  test('music tab renders featured listening state with high-quality artwork', async ({ page }) => {
    await gotoSite(page, '/#contact');
    await waitForCurrentlyReady(page);
    const musicTab = page.locator('.currently-tab[data-tab="music"]');
    await musicTab.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      document.querySelector('.currently-tab[data-tab="music"]')?.click();
    });
    await expect(page.locator('#music-content')).toHaveClass(/active/);

    await page.waitForFunction(
      () => {
        const loading = document.getElementById('music-loading');
        const empty = document.getElementById('music-empty');
        const recentCount = document.querySelectorAll(
          '#recent-tracks-container .recent-track-card'
        ).length;

        return (
          loading &&
          getComputedStyle(loading).display === 'none' &&
          (recentCount > 0 || (empty && getComputedStyle(empty).display !== 'none'))
        );
      },
      { timeout: 20000 }
    );

    const musicState = await page.evaluate(() => ({
      featuredDisplay: getComputedStyle(document.getElementById('now-playing-card')).display,
      emptyDisplay: getComputedStyle(document.getElementById('music-empty')).display,
      firstShelfArtwork:
        document
          .querySelector('#recent-tracks-container .recent-track-card img')
          ?.getAttribute('src') || '',
      firstShelfArtist:
        document
          .querySelector('#recent-tracks-container .recent-track-card .media-info p')
          ?.textContent?.trim() || '',
      recentArtwork:
        document
          .querySelector('#recent-tracks-container .recent-track-card img')
          ?.getAttribute('src') || '',
      recentCount: document.querySelectorAll('#recent-tracks-container .recent-track-card').length,
    }));

    // If empty state is shown (no API configured), skip detailed checks
    if (musicState.emptyDisplay !== 'none') {
      expect(musicState.featuredDisplay).toBe('none');
      return;
    }

    // Music shelf now renders as one uniform row rather than a distinct featured panel.
    expect(musicState.featuredDisplay).toBe('none');
    expect(musicState.firstShelfArtist.length).toBeGreaterThan(0);
    expect(musicState.recentCount).toBeGreaterThan(0);
    expect(
      musicState.firstShelfArtwork.includes('/300x300/') ||
        musicState.firstShelfArtwork.includes('/600x600/') ||
        musicState.firstShelfArtwork.includes('/600x600bb.') ||
        musicState.firstShelfArtwork.includes('/1000x1000/') ||
        musicState.firstShelfArtwork.startsWith('data:image/')
    ).toBe(true);
    expect(
      musicState.recentArtwork.includes('/300x300/') ||
        musicState.recentArtwork.includes('/600x600/') ||
        musicState.recentArtwork.includes('/600x600bb.') ||
        musicState.recentArtwork.includes('/1000x1000/') ||
        musicState.recentArtwork.startsWith('data:image/')
    ).toBe(true);
    expect(musicState.recentArtwork.includes('/64s/')).toBe(false);
    expect(musicState.recentArtwork.includes('/34s/')).toBe(false);
  });

  test('uses page renders profile sources, all recorded tools and release checks', async ({
    page,
  }) => {
    await gotoSite(page, '/uses.html#keynote-slide-3');
    const tools = page.locator('[data-usage-tools] li');
    await expect(tools).toHaveCount(usage.tools.length);
    await expect(tools.first()).toBeVisible();
    for (const [index, tool] of usage.tools.entries()) {
      await expect(tools.nth(index)).toContainText(tool.name);
      await expect(tools.nth(index)).toContainText(tool.tokens);
    }
    await page.locator('#keynote-tab-2').click();
    const profiles = page.locator('[data-usage-profiles] a');
    await expect(profiles.first()).toHaveAttribute('href', codexProfile.url);
    await expect(profiles.first()).toContainText(codexProfile.lifetime);
    await expect(profiles.last()).toHaveAttribute('href', usage.profileUrl);
    await expect(profiles.last()).toContainText(usage.lifetimeBurn);
    await page.locator('#keynote-tab-4').click();
    const checks = page.locator('#keynote-slide-4');
    await expect(checks).toBeVisible();
    await expect(checks).toContainText(TEST_COUNTS.pytest + ' tests');
    await expect(checks).toContainText(TEST_COUNTS.criticalBrowser + ' critical journeys');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(2);
  });
});
