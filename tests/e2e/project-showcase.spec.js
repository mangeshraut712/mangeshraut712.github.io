import { test, expect } from './helpers/isolated-test.js';
import AxeBuilder from '@axe-core/playwright';

test.use({ serviceWorkers: 'block' });
const repos = Array.from({ length: 106 }, (_, i) => ({
  name:
    i === 0
      ? 'mangeshraut712.github.io'
      : i === 105
        ? 'प्रयोग'
        : `project-${String(i).padStart(3, '0')}`,
  full_name: `mangeshraut712/${i === 0 ? 'mangeshraut712.github.io' : i === 105 ? 'प्रयोग' : `project-${String(i).padStart(3, '0')}`}`,
  description: 'A documented software project.',
  html_url: `https://github.com/mangeshraut712/project-${i}`,
  language: i % 2 ? 'Python' : 'JavaScript',
  stargazers_count: i,
  forks_count: i % 3,
  topics: ['testing'],
  updated_at: '2026-01-01T00:00:00Z',
  pushed_at: '2026-01-01T00:00:00Z',
  owner: { login: 'mangeshraut712' },
}));
async function mockGitHub(page) {
  await page.route('**/api/github/**', async route => {
    const url = new URL(route.request().url());
    const path = url.searchParams.get('path') || url.pathname;
    if (path.includes('/repos/public') || path === '/api/github/repos')
      return route.fulfill({ json: { items: repos.slice(0, 100) } });
    if (path.includes('/users/') && path.includes('/repos'))
      return route.fulfill({ json: repos.slice(100) });
    return route.fulfill({ json: [] });
  });
  await page.route('https://api.github.com/**', route => route.fulfill({ json: [] }));
  await page.route('https://github-contributions-api.jogruber.de/**', route => {
    const year = new URL(route.request().url()).searchParams.get('y');
    return route.fulfill({
      json: {
        contributions: Array.from({ length: 14 }, (_, i) => ({
          date: `${year}-01-${String(i + 1).padStart(2, '0')}`,
          count: i % 3,
          level: i % 3,
        })),
      },
    });
  });
}

// Visiting /#projects schedules hash-alignment retries that can undo a single
// scrollIntoView before IntersectionObserver boots the empty graph shell.
// Keep the graph in view until #gh-total exists; assertions stay unchanged.
async function loadContributionGraph(page) {
  const root = page.locator('#gh-contrib');
  await expect
    .poll(
      async () => {
        await root.scrollIntoViewIfNeeded();
        return page.locator('#gh-total').count();
      },
      { message: 'contribution graph shell did not boot after scrolling into view' }
    )
    .toBe(1);
}

for (const width of [375, 768, 1440])
  for (const theme of ['light', 'dark']) {
    test(`showcase discovery and preview at ${width}px ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.addInitScript(t => localStorage.setItem('themeMode', t), theme);
      await mockGitHub(page);
      await page.goto('/#projects');
      await expect(page.locator('#stat-repos')).toHaveText('106');
      await expect(page.locator('#stat-active-repos')).toHaveText('0');
      await expect(page.locator('#projects-catalog-status')).toContainText('GitHub catalog');
      const search = page.locator('#project-search-input');
      await search.fill('प्रयोग');
      await expect(page.locator('.showcase-project-card')).toHaveCount(1);
      await search.fill('no-such-project-zzzzz');
      await expect(page.getByRole('button', { name: 'Clear filters', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
      await expect(search).toBeFocused();
      await page.locator('#project-sort-select').selectOption('stars');
      await expect(page.locator('.showcase-project-card').first()).toHaveAttribute(
        'data-repo-name',
        'प्रयोग'
      );
      await page.locator('.project-media-open').first().click();
      const modal = page.locator('#repo-preview-modal');
      await expect(modal).toBeVisible();
      await expect(modal.locator('.blog-modal-close')).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(modal.locator('.blog-preview__close-action-btn')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(modal.locator('.blog-modal-close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();
      await expect(page.locator('.project-media-open').first()).toBeFocused();
      await page.locator('#projects-expand-btn').click();
      await expect(page.locator('.showcase-project-card')).toHaveCount(106);
      await page.locator('#projects-expand-btn').click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false
      );
      await expect(page.locator('#projects-catalog-status')).toContainText('GitHub catalog');
      await loadContributionGraph(page);
      await expect(page.locator('.gh-contrib__settings-btn')).toBeVisible();
      for (const selector of [
        '#projects-refresh-btn',
        '.gh-contrib__settings-btn',
        '.gh-contrib__view-btn',
        '.project-title-btn',
      ]) {
        await expect
          .poll(async () => (await page.locator(selector).first().boundingBox())?.height || 0, {
            message: selector,
          })
          .toBeGreaterThanOrEqual(44);
      }
      await page.locator('.gh-contrib__year:not(.is-active)').first().hover();
      const axe = await new AxeBuilder({ page }).include('#projects').analyze();
      expect(axe.violations).toEqual([]);
    });
  }
test('contribution failure clears stale statistics and offers a working retry', async ({
  page,
}) => {
  await mockGitHub(page);
  let fail = false;
  await page.route('https://github-contributions-api.jogruber.de/**', route =>
    fail
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: {
            contributions: [
              {
                date: `${new URL(route.request().url()).searchParams.get('y')}-01-01`,
                count: 7,
                level: 2,
              },
            ],
          },
        })
  );
  await page.goto('/#projects');
  await expect(page.locator('#projects-catalog-status')).toContainText('GitHub catalog');
  await loadContributionGraph(page);
  await expect(page.locator('#gh-total')).toHaveText('7');
  fail = true;
  await page.locator('.gh-contrib__year').nth(1).click();
  await expect(page.locator('#gh-total')).toHaveText('—');
  await expect(page.locator('#gh-contrib-retry')).toBeVisible();
  fail = false;
  await page.locator('#gh-contrib-retry').click();
  await expect(page.locator('#gh-total')).toHaveText('7');
  await expect(page.locator('#gh-contrib-retry')).toBeHidden();
});
test('initial activity loading stays bounded and heatmap has one keyboard entry', async ({
  page,
}) => {
  await mockGitHub(page);
  const requested = new Set();
  page.on('request', r => {
    const path = new URL(r.url()).searchParams.get('path') || '';
    if (path.includes('/commits?')) requested.add(path.split('/commits')[0]);
  });
  await page.goto('/#projects');
  await expect(page.locator('#stat-repos')).toHaveText('106');
  const visible = await page.locator('.showcase-project-card').count();
  await expect(page.locator('#projects-activity-caption')).toContainText(`${visible}/106`);
  expect(requested.size).toBeLessThanOrEqual(8);
  await expect(page.locator('#projects-catalog-status')).toContainText('GitHub catalog');
  await loadContributionGraph(page);
  const cells = page.locator('.gh-hm__cell[data-label]');
  await expect(cells).toHaveCount(14);
  await expect(page.locator('.gh-hm__cell[tabindex="0"]')).toHaveCount(1);
  await cells.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(cells.nth(7)).toBeFocused();
});

test('work streams distinguish builds and public security work while keeping merge evidence searchable', async ({
  page,
}) => {
  const original = { ...repos[1], name: 'original-app', full_name: 'mangeshraut712/original-app' };
  const hackathon = {
    ...repos[2],
    name: 'fieldfix',
    full_name: 'mangeshraut712/fieldfix',
    topics: ['hackathon'],
  };
  const fork = { ...repos[3], name: 'upstream-fork', fork: true };
  await mockGitHub(page);
  await page.route('**/api/github/repos/public*', route =>
    route.fulfill({ json: { items: [original, hackathon, fork] } })
  );
  await page.goto('/#projects');
  await expect(page.locator('#stat-repos')).toHaveText('3');
  await expect(page.locator('.showcase-project-card')).toHaveCount(1);
  await expect(page.locator('.showcase-project-card')).toHaveAttribute(
    'data-repo-name',
    'original-app'
  );
  await page.locator('[data-work-stream="hackathons"]').click();
  await expect(page.locator('.showcase-project-card')).toHaveAttribute(
    'data-repo-name',
    'fieldfix'
  );
  await expect(page.locator('.work-event-context')).toContainText('Meta Global');
  await page.locator('[data-work-stream="bounties"]').click();
  await expect(page.locator('#work-repository-browser')).toBeHidden();
  await expect(page.locator('#work-bounties')).toContainText('Bugcrowd');
  await expect(page.locator('#work-bounties h3')).toHaveText('$300 bug bounty');
  await expect(page.locator('#work-bounties')).toContainText('separate from the bounty');
  await expect(page.locator('#awards .award-card').first()).toContainText('Bugcrowd');
  await page.locator('.work-ledger summary').click();
  await page.locator('#work-merge-search').fill('apple/pkl-intellij');
  await expect(page.locator('#work-merge-list li')).toHaveCount(1);
  await expect(page.locator('#work-merge-list a')).toHaveAttribute(
    'href',
    'https://github.com/apple/pkl-intellij/pull/294'
  );
  await page.locator('#work-merge-search').fill('not-a-real-contribution-zzzz');
  await expect(page.locator('#work-merge-status')).toContainText('0 merged contributions');
});

test('refresh classifies a new hackathon and deduplicates stable repository identities', async ({
  page,
}) => {
  await mockGitHub(page);
  let catalog = [
    { ...repos[1], id: 101, name: 'new-build', full_name: 'mangeshraut712/new-build' },
  ];
  await page.route('**/api/github/repos/public*', route =>
    route.fulfill({ json: { items: catalog } })
  );
  await page.goto('/#projects');
  await expect(page.locator('.showcase-project-card')).toHaveCount(1);
  catalog = [
    { ...catalog[0], topics: ['portfolio-hackathon'] },
    { ...catalog[0], topics: ['portfolio-hackathon'], full_name: 'MangeshRaut712/new-build' },
  ];
  await page.locator('#projects-refresh-btn').click();
  await expect(page.locator('.showcase-project-card')).toHaveCount(0);
  await page.locator('[data-work-stream="hackathons"]').click();
  await expect(page.locator('.showcase-project-card')).toHaveCount(1);
  await expect(page.locator('.showcase-project-card')).toHaveAttribute(
    'data-repo-name',
    'new-build'
  );
  await page.locator('#projects-refresh-btn').click();
  await expect(page.locator('.showcase-project-card')).toHaveCount(1);
});
