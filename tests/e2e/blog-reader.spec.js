import { test, expect } from './helpers/isolated-test.js';
import { blogPosts } from '../../src/js/modules/blog-data.js';

const base = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4000';
const articleUrl = id => `${base.replace(/\/$/, '')}/blog/${id}.html`;

test('journal search includes the lead article and combines with topic filters', async ({
  page,
}) => {
  await page.goto(`${base.replace(/\/$/, '')}/blog/`);
  const cards = page.locator('#blog-posts-container .blog-card:visible');
  // The default view leaves the lead article to the featured slot above the archive.
  await expect(cards).toHaveCount(blogPosts.length - 1);
  const featuredTitle = await page.locator('#blog-featured-title').innerText();
  await page.getByLabel('Search the journal').fill(featuredTitle);
  await expect(cards).toHaveCount(1);
  await expect(cards.first().locator('.blog-title')).toHaveText(featuredTitle);
  await page.getByLabel('Search the journal').fill('openrouter');
  await expect(cards).toHaveCount(1);
  await page.getByRole('button', { name: 'Apple', exact: true }).click();
  await expect(cards).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No articles found' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(cards).toHaveCount(blogPosts.length - 1);
  await expect(page.getByLabel('Search the journal')).toBeFocused();
  await page.getByLabel('Sort by').selectOption('oldest');
  await expect(cards).toHaveCount(blogPosts.length);
  const dates = await cards.evaluateAll(nodes => nodes.map(node => node.dataset.date));
  expect(dates).toEqual([...dates].sort());
  await page.getByLabel('Sort by').selectOption('title');
  const titles = await cards.locator('.blog-title').allTextContents();
  expect(titles).toEqual([...titles].sort((a, b) => a.trim().localeCompare(b.trim())));
});

test('journal search matches the visible excerpt and category on an article card', async ({
  page,
}) => {
  await page.goto(`${base.replace(/\/$/, '')}/blog/`);
  const cards = page.locator('#blog-posts-container .blog-card');
  const search = page.getByLabel('Search the journal');
  const examples = await cards.evaluateAll(elements =>
    elements.map(card => ({
      id: card.dataset.id,
      queries: ['.blog-title', '.blog-summary', '.blog-kicker'].map(selector =>
        card.querySelector(selector).textContent.trim()
      ),
    }))
  );
  expect(examples.length).toBeGreaterThan(0);
  for (const { id, queries } of examples) {
    for (const query of queries) {
      expect(query.length).toBeGreaterThan(0);
      await search.fill(query);
      await expect(page.locator(`.blog-card[data-id="${id}"]`)).toBeVisible();
    }
  }

  await expect(page.locator('.blog-card[data-search*="undefined"]')).toHaveCount(0);
  await search.fill('undefined');
  await expect(page.locator('#blog-posts-container .blog-card:visible')).toHaveCount(0);
});

test('article reactions keep keyboard focus and persist across reloads', async ({
  page,
  browserName,
}) => {
  await page.goto(articleUrl(blogPosts[0].id));
  const useful = page.locator('[data-reaction="clap"]');
  const save = page.locator('[data-reaction="bookmark"]');
  await useful.press('Enter');
  await expect(useful).toHaveAttribute('aria-pressed', 'true');
  await expect(useful).toBeFocused();
  await page.keyboard.press(
    browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
  );
  await expect(page.locator('[data-reaction="insight"]')).toBeFocused();
  await save.press('Space');
  await expect(save).toBeFocused();
  await page.reload();
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await save.press('Space');
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await expect(useful).toHaveAttribute('aria-pressed', 'true');
});

test('article reactions report a failed save without changing the count', async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('mangesh-blog-reactions-v2:')) {
        Storage.prototype.setItem = set;
        throw new DOMException('Full', 'QuotaExceededError');
      }
      set.call(this, key, value);
    };
  });
  await page.goto(articleUrl(blogPosts[0].id));
  const save = page.locator('[data-reaction="bookmark"]');
  await save.press('Enter');
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await expect(save.locator('[data-count-for]')).toHaveText('0');
  await expect(save).toBeFocused();
  const status = page.locator('[data-blog-reactions] [role="status"]');
  await expect(status).toContainText('Could not save');
  await page.keyboard.press('Enter');
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await expect(save.locator('[data-count-for]')).toHaveText('1');
  await expect(status).not.toContainText('Could not save');
});

test('article progress ends at the body and sharing copies the canonical URL', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async text => {
          window.copiedArticleUrl = text;
        },
      },
    });
  });
  await page.goto(articleUrl(blogPosts[0].id));
  await page.getByRole('button', { name: 'Copy article link', exact: true }).click();
  await expect(page.locator('#article-copy-status')).toHaveText('Article link copied.');
  expect(await page.evaluate(() => window.copiedArticleUrl)).toBe(
    await page.locator('link[rel="canonical"]').getAttribute('href')
  );
  await page.locator('#article-content').evaluate(node => {
    window.scrollTo({
      top: node.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 2,
      behavior: 'instant',
    });
  });
  await expect(page.locator('#blog-reading-progress')).toHaveCSS(
    'transform',
    'matrix(1, 0, 0, 1, 0, 0)'
  );
});

for (const post of blogPosts) {
  test(`article integrity and responsive themes: ${post.id}`, async ({ page }) => {
    await page.goto(articleUrl(post.id));
    await expect(page.locator('h1')).toHaveText(post.title);
    await expect(page.locator('.article-overview')).toBeVisible();
    const missingAnchors = await page
      .locator('#blog-article-toc a')
      .evaluateAll(links =>
        links
          .map(link => decodeURIComponent(link.hash.slice(1)))
          .filter(id => !document.getElementById(id))
      );
    expect(missingAnchors).toEqual([]);
    await expect(page.locator('.article-table-hint')).toHaveCount(
      await page.locator('.article-table-wrap').count()
    );
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.evaluate(mode => {
          document.documentElement.classList.toggle('dark', mode === 'dark');
          document.documentElement.dataset.theme = mode;
        }, theme);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `${width} ${theme}`
        ).toBe(true);
        for (const wrapper of await page.locator('.article-table-wrap').all()) {
          await expect
            .poll(() =>
              wrapper.evaluate(node => {
                const hint = node.querySelector('.article-table-hint');
                const overflows = node.scrollWidth > node.clientWidth + 1;
                const caption = node.querySelector('caption span')?.getBoundingClientRect();
                const region = node.getBoundingClientRect();
                return (
                  (!caption ||
                    (caption.left >= region.left && caption.right <= region.right + 1)) &&
                  hint.hidden === !overflows &&
                  (!overflows || node.getAttribute('aria-describedby').includes(hint.id))
                );
              })
            )
            .toBe(true);
          if (
            width === 375 &&
            (await wrapper.evaluate(node => node.scrollWidth > node.clientWidth + 1))
          ) {
            await wrapper.focus();
            await wrapper.evaluate(node => (node.scrollLeft = 0));
            await page.keyboard.press('ArrowRight');
            await expect.poll(() => wrapper.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
            await page.keyboard.press('ArrowLeft');
            await expect.poll(() => wrapper.evaluate(node => node.scrollLeft)).toBe(0);
          }
        }
        if (
          width === 375 &&
          ['openai-skydive-computer-use-2026', 'google-gemini-agent-2026'].includes(post.id)
        ) {
          expect(
            await page
              .locator('.article-table-wrap')
              .evaluate(node => node.scrollWidth <= node.clientWidth),
            `${post.id}: complete table visible in ${theme}`
          ).toBe(true);
        }
        const bodyWidth = await page
          .locator('#article-content')
          .evaluate(node => node.getBoundingClientRect().width);
        expect(bodyWidth).toBeLessThanOrEqual(720);
        await expect(page.locator('.article-body .article-p').first()).toHaveCSS(
          'font-size',
          width <= 600 ? '18px' : '19px'
        );
      }
    }
    const images = await page.locator('.article-body img').evaluateAll(async nodes => {
      await Promise.all(nodes.map(node => node.decode().catch(() => {})));
      return nodes.filter(node => !node.naturalWidth).map(node => node.src);
    });
    expect(images).toEqual([]);
    expect(await page.locator('.article-figure__credit a').count()).toBeGreaterThan(0);
  });
}

test('article reactions leave previous saves intact when a read fails', async ({ page }) => {
  await page.goto(articleUrl(blogPosts[0].id));
  const save = page.locator('[data-reaction="bookmark"]');
  const useful = page.locator('[data-reaction="clap"]');
  await save.press('Enter');
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (key === 'mangesh-blog-reactions-v1') {
        Storage.prototype.getItem = get;
        throw new DOMException('Unavailable', 'SecurityError');
      }
      return get.call(this, key);
    };
  });
  await useful.press('Enter');
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await expect(useful).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-blog-reactions] [role="status"]')).toContainText(
    'Could not save'
  );
  await useful.press('Enter');
  await page.reload();
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await expect(useful).toHaveAttribute('aria-pressed', 'true');
});

test('article reactions respect the action shown in another open tab', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  const url = articleUrl(blogPosts[0].id);
  await Promise.all([page.goto(url), other.goto(url)]);
  const saves = [page, other].map(tab => tab.locator('[data-reaction="bookmark"]'));
  for (const pressed of [true, false]) {
    for (const save of saves) {
      await save.press('Enter');
      await expect(save).toHaveAttribute('aria-pressed', String(pressed));
      await expect(save.locator('[data-count-for]')).toHaveText(pressed ? '1' : '0');
    }
  }
});

test('independent tab edits survive a stale read and preserve older reactions', async ({
  page,
  context,
}) => {
  const post = blogPosts[0].id;
  const url = articleUrl(post);
  const other = await context.newPage();
  await page.goto(url);
  await page.evaluate(id => {
    localStorage.setItem(
      'mangesh-blog-reactions-v1',
      JSON.stringify({
        [id]: { counts: { insight: 4 }, mine: { insight: true } },
      })
    );
  }, post);
  await Promise.all([page.reload(), other.goto(url)]);
  await other.evaluate(() => {
    const key = 'mangesh-blog-reactions-v1';
    const snapshot = localStorage.getItem(key);
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      return name === key ? snapshot : get.call(this, name);
    };
  });
  await page.locator('[data-reaction="clap"]').press('Enter');
  await other.locator('[data-reaction="bookmark"]').press('Enter');
  await page.locator('[data-reaction="insight"]').press('Enter');
  await page.reload();
  for (const id of ['clap', 'bookmark']) {
    await expect(page.locator(`[data-reaction="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.locator('[data-reaction="insight"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-count-for="insight"]')).toHaveText('3');
});

test('a tab running the previous reaction script can undo a newer save', async ({ page }) => {
  const id = blogPosts[0].id;
  await page.goto(articleUrl(id));
  const save = page.locator('[data-reaction="bookmark"]');
  await save.press('Enter');
  const legacy = await page.evaluate(postId => {
    const key = 'mangesh-blog-reactions-v1';
    const store = JSON.parse(localStorage.getItem(key) || '{}');
    const entry = store[postId];
    if (!entry?.mine.bookmark) return false;
    // Previous clients edit the shared record in place.
    delete entry.mine.bookmark;
    entry.counts.bookmark -= 1;
    localStorage.setItem(key, JSON.stringify(store));
    return true;
  }, id);
  expect(legacy).toBe(true);
  await page.reload();
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await expect(save.locator('[data-count-for]')).toHaveText('0');
});
