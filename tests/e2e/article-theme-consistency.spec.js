import { test, expect } from './helpers/isolated-test.js';
import { blogPosts } from '../../src/js/modules/blog-data.js';
import { caseStudies } from '../../src/js/modules/case-studies-data.js';
import { upstreamStudies } from '../../src/js/data/upstream-studies.js';

const routes = [
  ...blogPosts.map(post => `/blog/${post.id}.html`),
  ...[...caseStudies, ...upstreamStudies].map(study => `/case-studies/${study.slug}.html`),
];

for (const width of [375, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`every article and case study at ${width}px in ${theme}`, async ({ page }) => {
      test.setTimeout(240000);
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.addInitScript(value => localStorage.setItem('themeMode', value), theme);
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator('main')).toBeVisible();
        const problems = await page.evaluate(() => {
          const probe = document.createElement('span');
          probe.style.setProperty('transition', 'none', 'important');
          document.body.append(probe);
          const color = token => {
            probe.style.setProperty('color', `var(${token})`, 'important');
            return getComputedStyle(probe).color;
          };
          const border = color('--ui-border');
          const control = color('--ui-control-border');
          const surface = color('--ui-surface');
          const problems = [];
          for (const element of document.querySelectorAll(
            '.article-evidence-nav, .article-table-wrap, .article-inline-code, .article-reactions, .article-header, .article-footer, .article-overview, .article-diagram, .article-framework, .article-embed-card, .case-study-story, .case-study-video, .case-study-evidence-bar a'
          )) {
            const css = getComputedStyle(element);
            const expected = element.matches('.article-embed-card, .case-study-evidence-bar a')
              ? control
              : border;
            for (const side of ['Top', 'Bottom', 'Left', 'Right']) {
              if (parseFloat(css[`border${side}Width`]) && css[`border${side}Color`] !== expected)
                problems.push(`${element.className} ${side} border ${css[`border${side}Color`]}`);
            }
            if (
              element.matches(
                '.article-evidence-nav, .article-table-wrap, .article-inline-code, .case-study-evidence-bar a'
              ) &&
              css.backgroundColor !== surface
            )
              problems.push(`${element.className} surface ${css.backgroundColor}`);
          }
          if (document.documentElement.scrollWidth > innerWidth) problems.push('Page overflows');
          probe.remove();
          return problems;
        });
        expect(problems, route).toEqual([]);
        if (route.startsWith('/blog/')) {
          const reaction = page.locator('.article-reaction').first();
          await reaction.press('Enter');
          await expect(reaction, route).toHaveAttribute('aria-pressed', 'true');
          await expect(reaction, route).toHaveCSS('background-color', 'rgb(0, 113, 227)');
          await expect(reaction, route).toHaveCSS('color', 'rgb(255, 255, 255)');
        }
      }
    });
  }
}
