import { chromium, webkit, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
const base =
  process.env.REVIEW_BASE?.replace(/\/$/, '') ||
  'https://mangeshraut712.github.io/mangeshrautarchive';
const out = process.env.REVIEW_OUT || tmpdir() + '/portfolio-review-' + Date.now();
await mkdir(out, { recursive: true });
async function walk(dir) {
  const items = await readdir(dir, { withFileTypes: true });
  return (
    await Promise.all(
      items.map(e => (e.isDirectory() ? walk(`${dir}/${e.name}`) : `${dir}/${e.name}`))
    )
  ).flat();
}
const files = (await walk('dist')).filter(f => f.endsWith('.html'));
const routes = [],
  utility = [];
for (const file of files) {
  const text = await readFile(file, 'utf8');
  const path = file.slice(4);
  if (/http-equiv=["']refresh/i.test(text) || !/<main\b/i.test(text))
    utility.push({ path, kind: /refresh/i.test(text) ? 'redirect' : 'verification' });
  else routes.push(path);
}
const engines =
  process.env.REVIEW_ENGINES === 'both'
    ? [
        ['chrome', chromium, { channel: 'chrome' }],
        ['webkit', webkit, {}],
      ]
    : [['chrome', chromium, { channel: 'chrome' }]];
const results = [];
const failures = [];
let saveQueue = Promise.resolve();
const save = () =>
  (saveQueue = saveQueue.then(() =>
    writeFile(
      `${out}/results.json`,
      JSON.stringify({ routes, utility, results, failures }, null, 2)
    )
  ));
for (const [engine, type, options] of engines) {
  const browser = await type.launch(options);
  try {
    const check = await browser.newPage();
    for (const { path, kind } of utility) {
      const url = base + path;
      const response = await check.request.get(url);
      if (!response.ok()) throw Error(url + ' ' + response.status());
      if (kind === 'verification') {
        if ((await response.text()).trim() !== (await readFile('dist' + path, 'utf8')).trim())
          throw Error('Verification mismatch ' + url);
      } else {
        const hash = { '/about.html': '#about', '/contact.html': '#contact', '/gh.html': '' }[path];
        if (hash === undefined) throw Error('Missing redirect expectation ' + path);
        await check.goto(url, { waitUntil: 'commit' });
        await check.waitForURL(base + '/' + hash, { waitUntil: 'domcontentloaded' });
        if (hash) await check.locator(hash).waitFor({ state: 'attached' });
      }
    }
    await check.close();
    const tasks = routes.flatMap(path =>
      [375, 768, 1440].flatMap(width => ['light', 'dark'].map(theme => ({ path, width, theme })))
    );
    let cursor = 0;
    async function worker() {
      while (cursor < tasks.length) {
        const { path, width, theme } = tasks[cursor++];
        const key = `${path.replace(/\W/g, '_')}-${width}-${theme}-${engine}`;
        const ctx = await browser.newContext({
          viewport: { width, height: 1000 },
          colorScheme: theme,
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
          extraHTTPHeaders: { 'x-e2e-test': '1' },
        });
        await ctx.addInitScript(t => localStorage.setItem('themeMode', t), theme);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        try {
          const response = await page.goto(base + path, {
            waitUntil: 'domcontentloaded',
            timeout: 45000,
          });
          await page.locator('main').first().waitFor();
          if (path.includes('/blog/') && (await page.locator('.article-body').count()))
            await page.locator('.article-toc__list a').first().waitFor({ state: 'attached' });
          if (path === '/monitor.html') {
            await page.locator('#tab-all').click();
            await page.waitForTimeout(700);
            for (const d of await page.locator('main details').all())
              await d.evaluate(e => (e.open = true));
          }
          const sections =
            !path.includes('/blog/') && !path.includes('/case-studies/')
              ? await page
                  .locator('main section[id]:visible')
                  .evaluateAll(nodes => nodes.map(e => e.id))
              : [];
          for (const id of sections) {
            await page.evaluate(
              id =>
                document
                  .getElementById(id)
                  ?.scrollIntoView({ block: 'center', behavior: 'instant' }),
              id
            );
            await page.waitForTimeout(80);
          }
          for (const el of await page
            .locator(
              'main table:visible, main .article-figure:visible, main .case-study-story:visible'
            )
            .all()) {
            await el.scrollIntoViewIfNeeded();
          }
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(150);
          const metrics = await page.evaluate(() => {
            const visible = e => {
              const r = e.getBoundingClientRect(),
                c = getComputedStyle(e);
              return (
                !e.closest('.sr-only,.visually-hidden,[aria-hidden="true"]') &&
                r.width > 0 &&
                r.height > 0 &&
                c.visibility !== 'hidden' &&
                c.display !== 'none'
              );
            };
            const main = document.querySelector('main');
            const tables = [...main.querySelectorAll('table')].filter(visible).map(t => {
              const p = t.closest('.article-table-wrap') || t.parentElement;
              const th = [...t.querySelectorAll('thead th')];
              return {
                caption: t.caption?.textContent?.trim(),
                columns: th.length,
                visible: p.clientWidth,
                content: p.scrollWidth,
                scrollable: /auto|scroll/.test(getComputedStyle(p).overflowX),
                focusable: p.tabIndex >= 0,
                headers: th.map(e => e.textContent.trim()),
                captionWidth: t.caption?.getBoundingClientRect().width,
              };
            });
            const clipped = [
              ...main.querySelectorAll(
                'h1,h2,h3,h4,.case-study-metric strong,td,th,figcaption,.article-diagram__step,.article-p'
              ),
            ]
              .filter(visible)
              .filter(
                e =>
                  e.scrollWidth > e.clientWidth + 2 &&
                  !/auto|scroll/.test(getComputedStyle(e).overflowX) &&
                  e.clientWidth > 0
              )
              .map(e => ({
                tag: e.tagName,
                cls: e.className,
                text: e.textContent.trim().slice(0, 100),
                width: e.clientWidth,
                content: e.scrollWidth,
              }));
            const anchors = [...main.querySelectorAll('a[href^="#"]')]
              .map(a => a.getAttribute('href').slice(1))
              .filter(id => id && !document.getElementById(decodeURIComponent(id)));
            const images = [...main.querySelectorAll('img')]
              .filter(visible)
              .filter(i => i.complete && !i.naturalWidth && i.getAttribute('src'))
              .map(i => i.getAttribute('src'));
            const probe = document.createElement('span');
            document.body.append(probe);
            probe.style.setProperty('color', 'var(--ui-border)', 'important');
            const border = getComputedStyle(probe).color;
            probe.remove();
            const borders = [
              ...main.querySelectorAll(
                '.article-table-wrap,.article-diagram,.article-overview,.case-study-story'
              ),
            ]
              .filter(visible)
              .flatMap(e => {
                const s = getComputedStyle(e);
                return ['Top', 'Bottom', 'Left', 'Right']
                  .filter(
                    side =>
                      parseFloat(s[`border${side}Width`]) && s[`border${side}Color`] !== border
                  )
                  .map(side => e.className + ':' + side);
              });
            return {
              theme: document.documentElement.getAttribute('data-theme'),
              overflow: document.documentElement.scrollWidth > innerWidth,
              tables,
              clipped,
              anchors,
              images,
              borders,
              rawDirectives: /:::(?:figure|table|diagram|framework)/.test(main.textContent),
            };
          });
          const axe = await new AxeBuilder({ page }).include('main').analyze();
          const violations = axe.violations.map(v => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.map(n => ({ html: n.html, summary: n.failureSummary })),
          }));
          await page.evaluate(() => scrollTo(0, 0));
          if (process.env.REVIEW_SHOTS !== '0') {
            const height = await page.evaluate(() => document.documentElement.scrollHeight);
            await page.screenshot({
              path: `${out}/${key}.jpg`,
              fullPage: height < 16000,
              type: 'jpeg',
              quality: 55,
              timeout: 45000,
            });
            if (height >= 16000) {
              for (const [label, y] of [
                ['middle', height / 2],
                ['end', height],
              ]) {
                await page.evaluate(y => scrollTo(0, y), y);
                await page.screenshot({
                  path: `${out}/${key}-${label}.jpg`,
                  type: 'jpeg',
                  quality: 55,
                });
              }
              await page.evaluate(() => scrollTo(0, 0));
            }
          }
          for (const [i, t] of (await page.locator('main table:visible').all()).entries())
            if (process.env.REVIEW_SHOTS !== '0')
              await expect(async () => {
                await t
                  .locator('xpath=..')
                  .screenshot({ path: `${out}/${key}-table${i}.png`, timeout: 5000 });
              }).toPass({ timeout: 15000 });
          const record = {
            engine,
            path,
            width,
            theme,
            status: response?.status(),
            metrics,
            violations,
            errors,
          };
          results.push(record);
          console.log(
            JSON.stringify({
              engine,
              path,
              width,
              theme,
              overflow: metrics.overflow,
              tables: metrics.tables
                .filter(t => t.content > t.visible + 1)
                .map(t => ({
                  columns: t.columns,
                  width: t.visible,
                  content: t.content,
                  focusable: t.focusable,
                })),
              clipped: metrics.clipped.length,
              anchors: metrics.anchors.length,
              images: metrics.images.length,
              borders: metrics.borders.length,
              violations: violations.map(v => v.id),
              errors,
            })
          );
        } catch (e) {
          failures.push({ engine, path, width, theme, error: String(e) });
          console.log('FAIL', key, String(e));
        } finally {
          await ctx.close();
          await save();
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, () => worker()));
  } finally {
    await browser.close();
  }
}
const issues = results.filter(
  ({ status, theme, metrics: m, violations, errors }) =>
    status !== 200 ||
    m.theme !== theme ||
    m.overflow ||
    m.clipped.length ||
    m.anchors.length ||
    m.images.length ||
    m.borders.length ||
    m.rawDirectives ||
    violations.length ||
    errors.length ||
    m.tables.some(t => t.content > t.visible + 1 && (!t.scrollable || !t.focusable))
);
console.log({
  out,
  pages: routes.length,
  utilities: utility.length,
  states: results.length,
  failures: failures.length,
  issues: issues.length,
});
if (
  !routes.length ||
  failures.length ||
  issues.length ||
  results.length !== routes.length * 6 * engines.length
)
  process.exitCode = 1;
