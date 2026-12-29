import { workEvidence } from '../../src/js/data/work-evidence.js';
import { blogPosts } from '../../src/js/modules/blog-data.js';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/isolated-test.js';
import { gotoSite, openChatbot } from './helpers/site.js';

test('portrait responds to the first click and remembers the selection', async ({ page }) => {
  await gotoSite(page);
  const toggle = page.locator('#avatar-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('keyboard shortcuts move focus into main content and projects', async ({ page }) => {
  await gotoSite(page);
  await page.waitForLoadState('load');
  await page.locator('a.skip-link[href="#main-content"]').press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
  await page.locator('.hero-cta-secondary').press('Enter');
  await expect(page.locator('#projects')).toBeFocused();
  await expect(page).toHaveURL(/#projects$/);
  await expect(page.locator('#projects-heading')).toBeInViewport();
  await page.keyboard.press('Tab');
  await expect(page.locator('#projects :focus')).toHaveCount(1);
});

test('the closed project preview cannot take focus before its stylesheet loads', async ({
  page,
}) => {
  let releaseStyles;
  const pending = new Promise(resolve => {
    releaseStyles = resolve;
  });
  await page.route('**/projects-showcase-2026.css*', async route => {
    await pending;
    await route.continue();
  });
  await gotoSite(page);
  await page.waitForLoadState('load');
  const projects = page.locator('#projects');
  try {
    await page.locator('.hero-cta-secondary').press('Enter');
    await expect(projects).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#repo-preview-modal')).toBeAttached();
    await expect(page.locator('#repo-preview-modal')).toBeHidden();
    await expect(projects.locator(':focus')).toHaveCount(1);
  } finally {
    releaseStyles();
  }
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(document.querySelector('link[data-lazy-style-key="projects"]').sheet)
      )
    )
    .toBe(true);
  await expect(projects.locator(':focus')).toHaveCount(1);
});

test('page shortcuts leave Ctrl+Home and Ctrl+End to contact fields', async ({ page }) => {
  await gotoSite(page, '/#contact');
  await page.locator('.contact-manual-details > summary').click();
  await expect(page.locator('.a11y-toolbar__main')).toBeAttached();
  // Native caret movement differs by platform. Verify the page leaves the event uncanceled.
  const allowsNativeKey = (selector, key) =>
    page
      .locator(selector)
      .evaluate(
        (element, key) =>
          element.dispatchEvent(
            new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true })
          ),
        key
      );
  for (const key of ['Home', 'End']) {
    for (const field of ['#contact-name', '#contact-message']) {
      await page.locator(field).focus();
      expect(await allowsNativeKey(field, key)).toBe(true);
    }
    expect(await allowsNativeKey('body', key)).toBe(false);
  }
});

test('homepage navigation loads a focused writing preview', async ({ page }) => {
  await gotoSite(page, '/');
  await expect(page.locator('main')).toBeAttached();
  const menu = page.getByRole('button', { name: 'Open navigation menu' });
  if (await menu.isVisible()) {
    await menu.click();
    await page.locator('#overlay-menu a[href="#blog"]').click();
  } else {
    await page.locator('a.nav-link[href="#blog"]').click();
  }
  await expect(page).toHaveURL(/#blog$/);
  await expect(page.locator('#blog .blog-card')).toHaveCount(4);
  await expect(page.locator('#blog .blog-card--featured-home')).toHaveCount(1);
  await expect(page.locator('#blog .blog-title-link').first()).toHaveAttribute('href', /\/blog\//);
});

test('blog archive opens a full article with its lead image', async ({ page }) => {
  await gotoSite(page, '/blog/');
  await expect(page.locator('.blog-index-title')).toBeVisible();
  await expect(page.locator('.blog-featured')).toHaveCount(1);
  await expect(page.locator('#blog-posts-container .blog-card')).toHaveCount(blogPosts.length);
  const featuredHref = await page.locator('.blog-featured-media').getAttribute('href');
  const featuredArchiveCard = page.locator(
    `#blog-posts-container .blog-card-media[href="${featuredHref}"]`
  );
  await expect(featuredArchiveCard).toHaveCount(1);
  // The featured story is not repeated directly below itself in the default view.
  await expect(featuredArchiveCard).toBeHidden();
  await page
    .locator('#blog-posts-container .blog-card:not([hidden]) .blog-title-link')
    .first()
    .click();
  await expect(page.locator('main h1')).toBeVisible();
  const leadImage = page.locator('.article-figure img').first();
  await expect(leadImage).toBeAttached();
  await leadImage.evaluate(image => {
    image.loading = 'eager';
    image.scrollIntoView({ block: 'center' });
  });
  await expect.poll(() => leadImage.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
});

test('homepage card leads directly to a complete article with section navigation', async ({
  page,
}) => {
  await gotoSite(page, '/');
  await page.locator('#blog-posts-container').scrollIntoViewIfNeeded();
  await expect(page.locator('.blog-home-archive-link a')).toHaveAttribute('href', 'blog/');
  await expect(page.locator('#blog .blog-preview-btn')).toHaveCount(0);
  const readBtn = page.locator('#blog .blog-card .blog-read-btn').first();
  await expect(readBtn).toBeVisible({ timeout: 15_000 });
  await readBtn.click();
  await expect(page).toHaveURL(/\/blog\/[^/]+\.html$/);
  await expect(page.locator('.article-toc__list a').first()).toBeAttached();
  await expect(page.locator('.article-diagram')).toHaveCount(1);
});

test('old homepage preview links reach the complete article', async ({ page }) => {
  await gotoSite(page, '/#blog-read-google-io-2026-developer-insights');
  await expect(page).toHaveURL(/\/blog\/google-io-2026-developer-insights\.html$/);
  await expect(page.locator('main h1')).toBeVisible();
});

test('verified contributions lead into original project cards and wider GitHub activity', async ({
  page,
}) => {
  await page.route('**/api/github/repos**', route =>
    route.fulfill({ json: { items: workEvidence.repositories } })
  );
  await gotoSite(page, '/#projects');
  const operatingView = page.locator('#work-contributions');
  const repositoryList = page.locator('#projects-repos-page');
  await expect(operatingView).toBeAttached();
  await expect(repositoryList).toBeAttached();
  expect(
    await page.evaluate(
      () =>
        document
          .querySelector('#work-contributions')
          .compareDocumentPosition(document.querySelector('#projects-repos-page')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    )
  ).toBeTruthy();
  expect(
    await page.evaluate(
      () =>
        document
          .querySelector('#projects-repos-page')
          .compareDocumentPosition(document.querySelector('#projects-github-page')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    )
  ).toBeTruthy();
  await expect(page.locator('.showcase-project-card').first()).toBeAttached();
  const width = await page.evaluate(() => window.innerWidth);
  expect(
    await page
      .locator('#github-projects-container')
      .evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length)
  ).toBe(width <= 760 ? 1 : width <= 1100 ? 2 : 3);
  await page.locator('#projects-expand-btn').click();
  const cards = page.locator('.showcase-project-card');
  expect(await cards.count()).toBeGreaterThan(10);
  const mediaChecks = await cards.evaluateAll(async elements =>
    Promise.all(
      elements.slice(0, 6).map(async card => {
        const image = card.querySelector('.project-media img');
        if (!image) return false;
        image.loading = 'eager';
        await image.decode().catch(() => {});
        return (
          image.naturalWidth > 0 &&
          Boolean(image.alt) &&
          card.querySelectorAll('.project-signal-grid dd').length === 3
        );
      })
    )
  );
  expect(mediaChecks.every(Boolean)).toBe(true);
  await expect(cards.first().locator('.project-footer .btn-github')).toHaveCount(1);
  await expect(cards.first().locator('.project-more summary')).toBeAttached();
  const previewRepo = await cards
    .first()
    .locator('.project-media-open')
    .getAttribute('data-repo-preview');
  await cards.first().locator('.project-media-open').click();
  const previewImage = page.locator('#repo-preview-modal .project-preview__media img');
  await expect(previewImage).toBeVisible();
  await expect.poll(() => previewImage.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.locator('#repo-preview-modal .blog-modal-close').click();
  await expect(page.locator('#repo-preview-modal')).toBeHidden();
  const currentCard = cards.filter({ has: page.locator(`[data-repo-preview="${previewRepo}"]`) });
  await expect(currentCard.locator('.project-media-open')).toBeFocused();
  await currentCard.locator('.project-more summary').click();
  await expect(currentCard.locator('.project-more-menu')).toBeVisible();
});

test('contact form sends a message and confirms storage', async ({ page }) => {
  let submitted;
  await page.route('**/api/contact', async route => {
    submitted = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        persisted: true,
        id: 'contact-e2e',
        message: 'Saved successfully.',
      }),
    });
  });
  await gotoSite(page, '/#contact');
  await page.locator('.contact-manual-details > summary').click();
  const form = page.locator('#contact-form');
  await form.locator('#contact-name').fill('Ada Lovelace');
  await form.locator('#contact-email').fill('ada@example.com');
  await form.locator('#contact-subject').fill('Project question');
  await form.locator('#contact-message').fill('Please get in touch about this project.');
  await form.locator('button[type="submit"]').click();
  await expect(page.locator('.contact-feedback-toast')).toContainText('Saved successfully.');
  expect(submitted).toMatchObject({ email: 'ada@example.com', subject: 'Project question' });
});

test.describe('AssistMe chat', () => {
  test.use({ serviceWorkers: 'block' });

  test('chatbot renders a streamed answer', async ({ page }) => {
    await page.route('**/api/chat/health', route =>
      route.fulfill({ json: { provider_status: 'online' } })
    );
    await page.route('**/api/chat', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: '{"type":"chunk","content":"Here is **the answer**."}\n{"type":"done","metadata":{"source":"e2e"}}\n',
      });
    });
    await gotoSite(page, '/');
    await openChatbot(page);
    await page.locator('#chatbot-input').fill('Explain the portfolio');
    await page.locator('#chatbot-input').dispatchEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      keyCode: 229,
    });
    await expect(page.locator('#chatbot-input')).toHaveValue('Explain the portfolio');
    await expect(page.locator('#chatbot-messages .user-message')).toHaveCount(0);
    await page.locator('#chatbot-input').press('Enter');
    await expect(page.locator('#chatbot-messages .assistant-message').last()).toContainText(
      'the answer'
    );
    const answer = page.locator('#chatbot-messages .assistant-message').last();
    const details = answer.getByRole('button', { name: 'Details', exact: true });
    await expect(details).toHaveAttribute('aria-expanded', 'false');
    await expect(answer.locator('.meta-details')).toBeHidden();
    await details.click();
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await expect(answer.locator('.meta-details')).not.toContainText('tokens');
    await details.click();
    await expect(answer.locator('.meta-details')).toBeHidden();
    const completedCount = await page.evaluate(() => window.appleIntelligenceChatbot.messageCount);
    await page.evaluate(() => {
      const bot = window.appleIntelligenceChatbot;
      bot.chatAPI.ask = async () => {
        throw new Error('Simulated connection interruption');
      };
      bot.chatAPI.basicQueryProcessing = () => null;
    });
    await page.locator('#chatbot-input').fill('Keep this draft after a connection failure');
    await page.locator('#chatbot-input').press('Enter');
    await expect(page.locator('#chatbot-input')).toHaveValue(
      'Keep this draft after a connection failure'
    );
    await expect(page.locator('#chatbot-messages')).toContainText('Your draft is ready to retry');
    expect(await page.evaluate(() => window.appleIntelligenceChatbot.messageCount)).toBe(
      completedCount
    );
  });
});

test('homepage has no serious accessibility violations', async ({ page }) => {
  await gotoSite(page, '/');
  await expect(page.locator('main')).toBeAttached();
  await page.waitForLoadState('load');
  await page.locator('#skills').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => !document.getElementById('skills-loading'));
  // Include deferred Contact styles and controls in the homepage contrast check.
  await page.locator('#currently-section').scrollIntoViewIfNeeded();
  await expect(page.locator('#shows-grid .media-note-toggle').first()).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(result.violations.filter(item => ['critical', 'serious'].includes(item.impact))).toEqual(
    []
  );
});

test('mobile homepage fits and floating controls stay in a horizontal row', async ({ page }) => {
  await gotoSite(page, '/');
  await expect(page.locator('main')).toBeAttached();
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 4000));
    await expect(page.locator('#go-to-top')).toBeVisible();
    for (const dark of [false, true]) {
      await page.evaluate(value => document.documentElement.classList.toggle('dark', value), dark);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
        .toBeLessThanOrEqual(1);
      await page.mouse.move(0, 0);
      await expect
        .poll(() =>
          page
            .locator('.a11y-toolbar__main, #website-share-toggle, #chatbot-toggle, #go-to-top')
            .evaluateAll(controls => {
              const positions = controls.map(control => control.getBoundingClientRect().y);
              return Math.max(...positions) - Math.min(...positions);
            })
        )
        .toBeLessThanOrEqual(1);
      const bounds = await page
        .locator('.a11y-toolbar__main, #website-share-toggle, #chatbot-toggle, #go-to-top')
        .evaluateAll(controls =>
          controls.map(control => {
            const rect = control.getBoundingClientRect();
            return {
              x: rect.x,
              y: rect.y,
              right: rect.right,
              bottom: rect.bottom,
              width: rect.width,
              height: rect.height,
            };
          })
        );
      expect(bounds).toHaveLength(4);
      expect(
        Math.max(...bounds.map(rect => rect.y)) - Math.min(...bounds.map(rect => rect.y))
      ).toBeLessThanOrEqual(1);
      for (const rect of bounds) {
        expect(Math.round(rect.width)).toBeGreaterThanOrEqual(44);
        expect(Math.round(rect.height)).toBeGreaterThanOrEqual(44);
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.right).toBeLessThanOrEqual(width);
        expect(rect.bottom).toBeLessThanOrEqual(height);
      }
      const sorted = bounds.sort((a, b) => a.x - b.x);
      for (let index = 1; index < sorted.length; index++) {
        expect(sorted[index].x - sorted[index - 1].right).toBeGreaterThanOrEqual(8);
      }
      await page.locator('.a11y-toolbar__main').click();
      const panel = page.locator('.a11y-toolbar__panel');
      await expect(panel).toBeVisible();
      await expect
        .poll(() => panel.evaluate(element => element.getBoundingClientRect().top))
        .toBeGreaterThanOrEqual(0);
      await page.getByRole('button', { name: 'Liquid Glass transparency', exact: true }).click();
      const popover = page.locator('.a11y-glass-popover');
      await expect(popover).toBeVisible();
      await expect
        .poll(() => popover.evaluate(element => element.getBoundingClientRect().bottom))
        .toBeLessThanOrEqual(height);
      const popoverBounds = await popover.boundingBox();
      expect(popoverBounds.x).toBeGreaterThanOrEqual(0);
      expect(popoverBounds.y).toBeGreaterThanOrEqual(0);
      expect(popoverBounds.x + popoverBounds.width).toBeLessThanOrEqual(width);
      await popover.locator('.a11y-glass-popover__close').click();
      if (
        await page
          .locator('.a11y-toolbar')
          .evaluate(element => element.classList.contains('is-open'))
      ) {
        await page.locator('.a11y-toolbar__main').click();
      }
    }
  }
});

test('laptop and mobile navigation expose every page and restore keyboard focus', async ({
  page,
}) => {
  // Desktop/laptop viewport: direct link rail is visible, mobile menu button is hidden
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoSite(page, '/');
  const desktopLinks = page.locator('.global-nav .nav-links');
  await expect(desktopLinks).toBeVisible();
  await expect(desktopLinks.getByRole('link', { name: 'Uses', exact: true })).toBeVisible();
  await expect(desktopLinks.getByRole('link', { name: 'Changelog', exact: true })).toBeVisible();
  for (const width of [1151, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => desktopLinks.evaluate(rail => rail.scrollWidth - rail.clientWidth))
      .toBe(0);
  }
  const menu = page.getByRole('button', { name: 'Open navigation menu' });
  await expect(menu).toBeHidden();

  // Mobile/tablet viewport: direct link rail is hidden, mobile menu button is visible
  await page.setViewportSize({ width: 820, height: 900 });
  await expect(desktopLinks).toBeHidden();
  await expect(menu).toBeVisible();
  await menu.click();
  const dialog = page.getByRole('dialog', { name: 'Site navigation' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Uses', exact: true })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Changelog', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close navigation menu' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('link', { name: 'Changelog', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close navigation menu' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(menu).toBeFocused();
});

test('travel map remains reachable and can retry a failed download', async ({ page }) => {
  let downloadAttempts = 0;
  await page.route('**/maplibre-gl.js', route => {
    downloadAttempts += 1;
    return route.abort('failed');
  });
  await page.setViewportSize({ width: 1440, height: 950 });
  await gotoSite(page, '/travel.html');
  const load = page.locator('#travel-map-load');
  await expect(load).toBeInViewport();
  await load.click();
  await expect(load).toHaveText(/Retry interactive map/);
  await expect(page.locator('#travel-map-prompt-status')).toContainText('places list');
  await expect(load).toBeEnabled();
  await load.click();
  await expect.poll(() => downloadAttempts).toBe(2);
  await expect(load).toHaveText(/Retry interactive map/);
  await expect(page.locator('#map-container')).toHaveAttribute('aria-busy', 'false');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(load).toBeInViewport();
});

test('contact calendar scrolls, clocks use timezones, and stale Panchang stays hidden', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-10-01T05:00:00Z'));
  await page.route('**/kalnirnay-panchang.json?*', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        source: 'https://www.kalnirnay.com/',
        date: '2026-09-30',
        tithi: 'Outdated source value',
      }),
    })
  );
  await gotoSite(page, '/#contact');
  await page.waitForFunction(() => window.__smartNavbarInitialized === true);
  await page.keyboard.press('PageDown');
  await page.locator('#calendar-widget').scrollIntoViewIfNeeded();
  await expect(page.locator('.world-clock:visible')).toHaveCount(3);
  await page.getByRole('button', { name: 'View 3 more clocks' }).click();
  await expect(page.locator('.world-clock:visible')).toHaveCount(6);
  await page.getByRole('button', { name: 'Show fewer clocks' }).click();
  await expect(page.locator('.world-clock:visible')).toHaveCount(3);
  const expectedTimes = ['1:00 AM', '6:00 AM', '10:30 AM', '2:00 PM', '3:00 PM', '7:00 AM'];
  await expect
    .poll(() => page.locator('.world-clock time').allTextContents())
    .toEqual(expectedTimes);
  await expect(page.locator('#contact-panchang')).not.toContainText('Outdated source value');
  await expect(page.locator('#contact-panchang')).toBeHidden();
  await expect(page.locator('.calendar-snapshot-note,.card-source')).toHaveCount(0);
  await expect(page.getByRole('progressbar', { name: 'Year 2026 progress' })).toHaveAttribute(
    'value',
    '274'
  );
  const leftCards = await page
    .locator('.contact-column')
    .first()
    .locator(':scope > .contact-card')
    .evaluateAll(cards =>
      cards.slice(0, 2).map(card => card.querySelector('h3').textContent.trim())
    );
  expect(leftCards).toEqual(['Follow me', 'Send a message']);
  await page.locator('.filter-tab[data-filter="all"]').click();
  await expect(page.locator('.reminder-card:visible')).toHaveCount(5);
  await page.getByRole('button', { name: /View all \d+ items/ }).click();
  const list = page.locator('#reminders-list-container');
  await list.scrollIntoViewIfNeeded();
  await list.focus();
  await page.keyboard.press('PageDown');
  await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await list.evaluate(element => element.clientHeight < element.scrollHeight)).toBe(true);
  const add = page.getByRole('button', { name: 'Add new reminder' });
  await add.click();
  const modal = page.getByRole('dialog', { name: 'New reminder' });
  await expect(modal).toBeVisible();
  await expect(modal).not.toContainText('Antigravity');
  await modal.getByRole('button', { name: 'Save reminder' }).focus();
  await page.keyboard.press('Tab');
  await expect(modal.getByRole('button', { name: 'Close modal' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(add).toBeFocused();
  await add.click();
  await modal
    .getByRole('textbox', { name: 'Reminder details in natural language' })
    .fill('Follow up tomorrow at 3pm');
  await modal.getByRole('button', { name: 'Save reminder' }).click();
  await expect(modal).toBeHidden();
  await page.locator('.filter-tab[data-filter="reminders"]').click();
  await expect(list).toContainText('Follow up');
  await page.reload();
  await page.waitForFunction(() => window.__smartNavbarInitialized === true);
  await page.keyboard.press('PageDown');
  await page.locator('#calendar-widget').scrollIntoViewIfNeeded();
  await page.locator('.filter-tab[data-filter="reminders"]').click();
  await expect(list).toContainText('Follow up');
});

test('monitor search is named and pages send baseline security headers', async ({ page }) => {
  const home = await page.request.get('/');
  expect(home.ok()).toBeTruthy();
  expect(home.headers()['x-content-type-options']).toBe('nosniff');
  expect(home.headers()['x-frame-options']).toBe('SAMEORIGIN');
  expect(home.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(home.headers()['permissions-policy']).toContain('microphone=(self)');

  await gotoSite(page, '/monitor');
  await page.getByRole('tab', { name: 'Security & Logs' }).click();
  const search = page.getByRole('searchbox', { name: 'Search system events' });
  await expect(search).toBeVisible();
  await search.fill('health');
  await expect(search).toHaveValue('health');
  await expect(page.locator('button:not([type])')).toHaveCount(0);
});
