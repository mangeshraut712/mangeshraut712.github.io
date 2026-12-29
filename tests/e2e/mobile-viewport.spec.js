import { expect, test } from './helpers/isolated-test.js';

const pathPrefix = process.env.TEST_TARGET === 'github' ? '/mangeshrautarchive' : '';
const gotoSite = (page, path = '/') =>
  page.goto(`${pathPrefix}${path}`, { waitUntil: 'domcontentloaded' });

test.describe('Mobile viewport fit', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(
      testInfo.project.name.includes('Firefox'),
      'Mobile emulation is not supported in Firefox by Playwright'
    );
  });

  test('homepage has no horizontal document overflow', async ({ page }) => {
    await gotoSite(page);
    await page.waitForSelector('#main-content', { state: 'attached', timeout: 20_000 });
    // mobile-viewport.css is print/onload deferred — wait for load + stylesheet
    await page.waitForLoadState('load');
    await page
      .waitForFunction(
        () =>
          [...document.styleSheets].some(s => {
            try {
              return s.href?.includes('mobile-viewport.css');
            } catch {
              return false;
            }
          }) || !!document.querySelector('link[href*="mobile-viewport.css"]'),
        null,
        { timeout: 15_000 }
      )
      .catch(() => {});

    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      clientW: document.documentElement.clientWidth,
      innerW: window.innerWidth,
      hasMobileCss:
        [...document.styleSheets].some(s => {
          try {
            return s.href?.includes('mobile-viewport.css');
          } catch {
            return false;
          }
        }) || !!document.querySelector('link[href*="mobile-viewport.css"]'),
    }));

    expect(metrics.hasMobileCss).toBe(true);
    expect(metrics.overflow).toBeLessThanOrEqual(2);
  });

  test('hero actions clear floating chrome after scroll', async ({ page }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.waitForSelector('.hero-actions', { state: 'visible' });
    await page.evaluate(() => {
      document
        .querySelector('.hero-actions')
        ?.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await page.waitForTimeout(300);

    const overlap = await page.evaluate(() => {
      const rect = sel => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { t: r.top, b: r.bottom, l: r.left, r: r.right };
      };
      const actions = rect('.hero-actions');
      const toolbar = rect('.a11y-toolbar');
      const chat = rect('#chatbot-toggle');
      const hits = (a, b) => a && b && !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
      return {
        actionsToolbar: hits(actions, toolbar),
        actionsChat: hits(actions, chat),
        actionsMargin: getComputedStyle(document.querySelector('.hero-actions')).marginBottom,
      };
    });

    expect(overlap.actionsToolbar).toBe(false);
    expect(overlap.actionsChat).toBe(false);
    expect(parseFloat(overlap.actionsMargin)).toBeLessThanOrEqual(16);
  });

  test('initial mobile hero content is not covered by floating controls', async ({ page }) => {
    await gotoSite(page);
    await page.waitForSelector('#chatbot-toggle', { state: 'visible' });
    await page.waitForSelector('.hero-text-block', { state: 'visible' });
    await page.waitForTimeout(300);

    const overlaps = await page.evaluate(() => {
      const controls = [
        document.querySelector('#chatbot-toggle'),
        document.querySelector('#website-share-toggle'),
      ];
      const home = document.querySelector('#home');
      const content = [
        '.hero-name',
        '.hero-title',
        '.hero-role-flip',
        '.hero-badge-cluster',
        '.music-card',
        '.hero-description-line',
        '.hero-cta',
      ].flatMap(selector =>
        [...(home?.querySelectorAll(selector) ?? [])].flatMap(element => [
          ...element.getClientRects(),
        ])
      );
      const intersects = (a, b) =>
        a &&
        b &&
        !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);

      return controls.map(control => {
        if (
          !control ||
          getComputedStyle(control).visibility === 'hidden' ||
          getComputedStyle(control).display === 'none' ||
          getComputedStyle(control).opacity === '0'
        ) {
          return false;
        }
        const controlRect = control.getBoundingClientRect();
        if (controlRect.width === 0 || controlRect.height === 0) return false;
        return content.some(contentRect => intersects(contentRect, controlRect));
      });
    });

    expect(overlaps).toEqual([false, false]);
  });

  test('mobile identity stays centered above the bottom utility row', async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 862 });
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.waitForSelector('#chatbot-toggle', { state: 'visible' });
    await page.waitForTimeout(300);

    const layout = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector)?.getBoundingClientRect() ?? null;
      const controls = [
        rect('.a11y-toolbar__main'),
        rect('#website-share-toggle'),
        rect('#chatbot-toggle'),
      ];
      const nameText = rect('.hero-name-text');
      const verified = rect('.hero-verified-badge');
      const nameLeft = Math.min(
        nameText?.left ?? Number.POSITIVE_INFINITY,
        verified?.left ?? Number.POSITIVE_INFINITY
      );
      const nameRight = Math.max(
        nameText?.right ?? Number.NEGATIVE_INFINITY,
        verified?.right ?? Number.NEGATIVE_INFINITY
      );
      const dockCentersY = controls.map(control =>
        control ? control.top + control.height / 2 : Number.POSITIVE_INFINITY
      );
      const ordered = [...controls].sort(
        (first, second) => (first?.left ?? 0) - (second?.left ?? 0)
      );
      const gaps = ordered
        .slice(1)
        .map((control, index) => (control?.left ?? 0) - (ordered[index]?.right ?? 0));

      return {
        nameCenterDelta: Math.abs((nameLeft + nameRight) / 2 - window.innerWidth / 2),
        dockRowDelta: Math.max(...dockCentersY) - Math.min(...dockCentersY),
        dockRightInset:
          window.innerWidth - Math.max(...controls.map(control => control?.right ?? 0)),
        minimumGap: Math.min(...gaps),
        dockBottom: Math.max(...controls.map(control => control?.bottom ?? 0)),
        viewportHeight: window.innerHeight,
      };
    });

    expect(layout.nameCenterDelta).toBeLessThanOrEqual(2);
    expect(layout.dockRowDelta).toBeLessThanOrEqual(2);
    expect(layout.dockRightInset).toBeGreaterThanOrEqual(12);
    expect(layout.minimumGap).toBeGreaterThanOrEqual(8);
    expect(layout.minimumGap).toBeLessThanOrEqual(12);
    expect(layout.dockBottom).toBeLessThanOrEqual(layout.viewportHeight - 12);
  });

  test('mobile hero keeps projects above resume within the first viewport', async ({ page }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');

    const layout = await page.evaluate(() => {
      const projects = document.querySelector('.hero-cta-secondary')?.getBoundingClientRect();
      const resume = document.querySelector('.resume-dropdown-wrapper')?.getBoundingClientRect();
      const about = document.querySelector('#about')?.getBoundingClientRect();
      return {
        projectsTop: projects?.top ?? Number.POSITIVE_INFINITY,
        resumeTop: resume?.top ?? Number.NEGATIVE_INFINITY,
        resumeBottom: resume?.bottom ?? Number.POSITIVE_INFINITY,
        aboutTop: about?.top ?? Number.NEGATIVE_INFINITY,
        viewportHeight: window.innerHeight,
      };
    });

    expect(layout.projectsTop).toBeLessThan(layout.resumeTop);
    expect(layout.resumeBottom).toBeLessThanOrEqual(layout.viewportHeight + 10);
    expect(layout.aboutTop).toBeGreaterThanOrEqual(layout.viewportHeight - 1);
  });

  test('compact resume choices open below without scrolling or colliding with the dock', async ({
    page,
  }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.waitForTimeout(250);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await page.locator('#resume-dropdown-toggle').click();
    await expect(page.locator('#resume-dropdown-menu')).toHaveAttribute('data-placement', 'bottom');

    const layout = await page.evaluate(() => {
      const toggle = document.querySelector('#resume-dropdown-toggle')?.getBoundingClientRect();
      const menu = document.querySelector('#resume-dropdown-menu')?.getBoundingClientRect();
      const dockControls = [
        document.querySelector('.a11y-toolbar'),
        document.querySelector('#website-share-toggle'),
        document.querySelector('#chatbot-toggle'),
      ];
      return {
        gap: toggle && menu ? menu.top - toggle.bottom : Number.NEGATIVE_INFINITY,
        menuBottom: menu?.bottom ?? Number.POSITIVE_INFINITY,
        menuHeight: menu?.height ?? Number.POSITIVE_INFINITY,
        heroTitleOpacity: getComputedStyle(document.querySelector('.hero-title')).opacity,
        scrollAfter: window.scrollY,
        viewportHeight: window.innerHeight,
        dockHidden: dockControls.every(control => {
          if (!control) return true;
          const style = getComputedStyle(control);
          return style.visibility === 'hidden' || style.pointerEvents === 'none';
        }),
      };
    });

    expect(layout.gap).toBeGreaterThanOrEqual(8);
    expect(layout.menuBottom).toBeLessThanOrEqual(layout.viewportHeight - 8);
    expect(layout.menuHeight).toBeLessThanOrEqual(112);
    expect(layout.heroTitleOpacity).toBe('1');
    expect(Math.abs(layout.scrollAfter - scrollBefore)).toBeLessThanOrEqual(1);
    expect(layout.dockHidden).toBe(true);
  });

  test('wide phone hero keeps compact order without duplicate rings', async ({ page }) => {
    await page.setViewportSize({ width: 574, height: 859 });
    await gotoSite(page);
    await page.waitForLoadState('load');

    const layout = await page.evaluate(() => {
      const projects = document.querySelector('.hero-cta-secondary')?.getBoundingClientRect();
      const resume = document.querySelector('.resume-dropdown-wrapper')?.getBoundingClientRect();
      const avatar = document.querySelector('.profile-image-wrapper')?.getBoundingClientRect();
      const image = document.querySelector('#profile-image');
      const wrapper = document.querySelector('.profile-image-wrapper');
      const primary = document.querySelector('.hero-cta-primary');
      const about = document.querySelector('#about')?.getBoundingClientRect();
      return {
        projectsTop: projects?.top ?? Number.POSITIVE_INFINITY,
        resumeTop: resume?.top ?? Number.NEGATIVE_INFINITY,
        resumeBottom: resume?.bottom ?? Number.POSITIVE_INFINITY,
        avatarWidth: avatar?.width ?? Number.POSITIVE_INFINITY,
        imageBorder: image ? getComputedStyle(image).borderTopWidth : '',
        wrapperBorder: wrapper ? getComputedStyle(wrapper).borderTopWidth : '',
        primaryShadow: primary ? getComputedStyle(primary).boxShadow : '',
        primaryBefore: primary ? getComputedStyle(primary, '::before').content : '',
        aboutTop: about?.top ?? Number.NEGATIVE_INFINITY,
        viewportHeight: window.innerHeight,
      };
    });

    expect(layout.projectsTop).toBeLessThan(layout.resumeTop);
    expect(layout.resumeBottom).toBeLessThanOrEqual(layout.viewportHeight + 1);
    expect(layout.avatarWidth).toBeLessThanOrEqual(76);
    expect(layout.imageBorder).toBe('0px');
    expect(layout.wrapperBorder).toBe('2px');
    expect([
      'none',
      'rgba(0, 0, 0, 0) 0px 0px 0px 0px',
      'rgba(0, 113, 227, 0.38) 0px 4px 16px 0px, rgba(0, 0, 0, 0.08) 0px 2px 4px 0px',
      '0 4px 16px rgba(0, 113, 227, 0.38), 0 2px 4px rgba(0, 0, 0, 0.08)',
    ]).toContain(layout.primaryShadow);
    expect(['', 'none', '""']).toContain(layout.primaryBefore);
    expect(layout.aboutTop).toBeGreaterThanOrEqual(layout.viewportHeight - 1);
  });

  test('mobile hero spacing stays balanced without compressing content groups', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 500, height: 862 });
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.waitForTimeout(500);

    const layout = await page.evaluate(() => {
      const nav = document.querySelector('#global-nav')?.getBoundingClientRect();
      const hero = document.querySelector('.hero-layout-wrapper')?.getBoundingClientRect();
      const home = document.querySelector('#home')?.getBoundingClientRect();
      const about = document.querySelector('#about')?.getBoundingClientRect();
      const heroLayout = document.querySelector('.hero-layout-wrapper');
      const heroText = document.querySelector('.hero-text-block');
      return {
        topGap: (hero?.top ?? Number.POSITIVE_INFINITY) - (nav?.bottom ?? 0),
        bottomGap: (home?.bottom ?? 0) - (hero?.bottom ?? Number.POSITIVE_INFINITY),
        heroBottom: hero?.bottom ?? Number.POSITIVE_INFINITY,
        aboutTop: about?.top ?? Number.NEGATIVE_INFINITY,
        viewportHeight: window.innerHeight,
        layoutGap: Number.parseFloat(getComputedStyle(heroLayout).gap),
        textGap: Number.parseFloat(getComputedStyle(heroText).gap),
      };
    });

    expect(Math.abs(layout.topGap - layout.bottomGap)).toBeLessThanOrEqual(24);
    expect(layout.heroBottom).toBeLessThanOrEqual(layout.viewportHeight);
    expect(layout.aboutTop).toBeGreaterThanOrEqual(layout.viewportHeight - 1);
    expect(layout.layoutGap).toBeGreaterThanOrEqual(12);
    expect(layout.textGap).toBeGreaterThanOrEqual(12);
  });

  test('short portrait screens keep the hero buttons above the utility row', async ({ page }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.locator('.a11y-toolbar__main').waitFor();
    for (const [width, height] of [
      [390, 664],
      [375, 667],
      [360, 640],
      [390, 701],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const bottom = document
                .querySelector('#resume-dropdown-toggle')
                .getBoundingClientRect().bottom;
              const top = document.querySelector('.a11y-toolbar__main').getBoundingClientRect().top;
              return top - bottom;
            }),
          { message: `Clearance at ${width} × ${height}` }
        )
        .toBeGreaterThanOrEqual(0);
    }
  });

  test('short mobile hero uses natural scrolling below the navigation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 680 });
    await gotoSite(page);
    await page.waitForLoadState('load');

    const layout = await page.evaluate(() => {
      const nav = document.querySelector('#global-nav')?.getBoundingClientRect();
      const hero = document.querySelector('.hero-layout-wrapper')?.getBoundingClientRect();
      const home = document.querySelector('#home')?.getBoundingClientRect();
      return {
        contentStartsBelowNav: (hero?.top ?? 0) >= (nav?.bottom ?? Number.POSITIVE_INFINITY),
        homeExtendsPastViewport: (home?.bottom ?? 0) > window.innerHeight,
        documentCanScroll: document.documentElement.scrollHeight > window.innerHeight,
      };
    });

    expect(layout.contentStartsBelowNav).toBe(true);
    expect(layout.homeExtendsPastViewport).toBe(true);
    expect(layout.documentCanScroll).toBe(true);
  });

  test('support card keeps both blessing images visible and all crypto options in one row', async ({
    page,
  }) => {
    await gotoSite(page, '/#contact');
    await page.waitForLoadState('load');
    await page.locator('.support-donation-card').scrollIntoViewIfNeeded();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.ganesh-blessing-img')).objectFit === 'contain',
      null,
      { timeout: 15_000 }
    );

    const layout = await page.evaluate(() => {
      const images = [...document.querySelectorAll('.ganesh-blessing-img, .hanuman-blessing-img')];
      const crypto = [...document.querySelectorAll('.crypto-mini-btn')];
      const centers = crypto.map(item => {
        const rect = item.getBoundingClientRect();
        return rect.top + rect.height / 2;
      });
      const card = document.querySelector('.support-donation-card');
      const cardStyle = card ? getComputedStyle(card) : null;
      return {
        imageFits: images.map(image => getComputedStyle(image).objectFit),
        cryptoCount: crypto.length,
        cryptoRowDelta: Math.max(...centers) - Math.min(...centers),
        backgroundImage: cardStyle?.backgroundImage ?? '',
        backdropFilter: cardStyle?.backdropFilter ?? '',
      };
    });

    expect(layout.imageFits).toEqual(['contain', 'contain']);
    expect(layout.cryptoCount).toBe(5);
    expect(layout.cryptoRowDelta).toBeLessThanOrEqual(2);
    expect(layout.backgroundImage).toBe('none');
    expect(['none', '']).toContain(layout.backdropFilter);

    await page.locator('[data-blessing="ganesh"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.locator('[data-blessing="ganesh"]').click();
    await expect(page.locator('.blessing-modal-overlay')).toBeVisible();
  });

  test('earned degree labels use the secondary text color in both themes', async ({ page }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.locator('#education').scrollIntoViewIfNeeded();
    const badge = page.locator('.education-badge.completed').first();
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText('Degree earned');
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(badge).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(badge).toHaveCSS('background-image', 'none');
      await expect(badge).toHaveCSS(
        'color',
        theme === 'dark' ? 'rgb(161, 161, 166)' : 'rgb(98, 98, 104)'
      );
    }
  });

  test('calendar today marker and Sunday labels use accessible reds', async ({ page }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.locator('#calendar-widget').scrollIntoViewIfNeeded();
    await expect(page.locator('.day-cell.today')).toBeVisible();

    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.locator('.day-cell.today')).toHaveCSS(
        'background-color',
        'rgb(215, 0, 21)'
      );
      await expect(page.locator('.ios-weekdays span:first-child').first()).toHaveCSS(
        'color',
        theme === 'dark' ? 'rgb(255, 69, 58)' : 'rgb(195, 34, 25)'
      );
    }
  });

  test('WHOOP scores keep distinct readable tones in both themes', async ({ page }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.locator('#health-section').evaluate(element => {
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await page.waitForFunction(() =>
      [...document.styleSheets].some(sheet => sheet.href?.includes('health-widget.css'))
    );
    const metric = page.locator('#whoop-recovery-card');
    await expect(metric).toBeVisible();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const tones = [
      'metric-green',
      'metric-yellow',
      'metric-red',
      'strain-light',
      'strain-medium',
      'strain-heavy',
    ];
    for (const theme of ['light', 'dark']) {
      await page.evaluate(activeTheme => {
        document.documentElement.classList.toggle('dark', activeTheme === 'dark');
        document.documentElement.dataset.theme = activeTheme;
      }, theme);
      const palette = await metric.evaluate((element, classes) => {
        return classes.map(tone => {
          const sample = element.cloneNode(true);
          sample.removeAttribute('id');
          sample.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
          const value = sample.querySelector('.metric-value');
          value.textContent = '72%';

          sample.classList.remove(...classes);
          sample.classList.add(tone);
          element.after(sample);
          const color = getComputedStyle(value).color;
          sample.remove();
          return color;
        });
      }, tones);
      expect(new Set(palette).size).toBe(tones.length);
      for (const color of palette) {
        const [r, g, b] = color.match(/\d+/g).map(channel => {
          const c = Number(channel) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const ratio = theme === 'dark' ? (luminance + 0.05) / 0.05 : 1.05 / (luminance + 0.05);
        expect(ratio, theme + ' ' + color).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('mobile utility controls stay in a bottom row after scroll', async ({ page }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.waitForSelector('#chatbot-toggle', { state: 'visible' });
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
    await page.waitForTimeout(400);

    const fabLayout = await page.evaluate(() => {
      const rect = sel => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          Number(style.opacity) === 0 ||
          r.width === 0 ||
          r.height === 0
        ) {
          return null;
        }
        return { t: r.top, b: r.bottom, l: r.left, r: r.right, h: r.height };
      };
      const controls = [
        rect('.a11y-toolbar__main'),
        rect('#website-share-toggle'),
        rect('#chatbot-toggle'),
        rect('#go-to-top'),
      ].filter(Boolean);
      const centersY = controls.map(control => (control.t + control.b) / 2);
      const ordered = [...controls].sort((a, b) => a.l - b.l);
      const gaps = ordered.slice(1).map((control, index) => control.l - ordered[index].r);
      return {
        controlCount: controls.length,
        rowDelta: Math.max(...centersY) - Math.min(...centersY),
        rightInset: window.innerWidth - Math.max(...controls.map(control => control.r)),
        bottomInset: window.innerHeight - Math.max(...controls.map(control => control.b)),
        minimumGap: Math.min(...gaps),
      };
    });

    expect(fabLayout.controlCount).toBeGreaterThanOrEqual(3);
    expect(fabLayout.rowDelta).toBeLessThanOrEqual(2);
    expect(fabLayout.rightInset).toBeGreaterThanOrEqual(12);
    expect(fabLayout.bottomInset).toBeGreaterThanOrEqual(12);
    expect(fabLayout.minimumGap).toBeGreaterThanOrEqual(8);
    expect(fabLayout.minimumGap).toBeLessThanOrEqual(12);
  });

  test('travel atlas fits mobile width', async ({ page }) => {
    await gotoSite(page, '/travel.html');
    await page.waitForTimeout(1000);

    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      layoutWidth: document.querySelector('.travel-layout')?.getBoundingClientRect().width ?? 0,
      innerW: window.innerWidth,
    }));

    expect(metrics.overflow).toBeLessThanOrEqual(2);
    expect(metrics.layoutWidth).toBeLessThanOrEqual(metrics.innerW + 1);
  });

  test('projects view-all button stays within mobile viewport', async ({ page }) => {
    await gotoSite(page);
    await page.waitForSelector('#projects', { state: 'visible', timeout: 20_000 });
    await page.locator('#projects').scrollIntoViewIfNeeded();

    const btn = page.locator('.projects-view-all-btn');
    await expect(btn).toBeVisible();

    const box = await btn.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.width).toBeGreaterThan(0);
      expect(box.height).toBeGreaterThan(0);
    }
  });

  test('chatbot shows blurred backdrop and opaque panel on mobile', async ({ page }) => {
    await gotoSite(page);
    await page.waitForLoadState('load');
    await page.locator('#chatbot-toggle').click();
    await page.waitForSelector('#chatbot-widget.visible', { state: 'visible' });

    const state = await page.evaluate(() => {
      const backdrop = document.getElementById('chatbot-backdrop');
      const widget = document.getElementById('chatbot-widget');
      const backdropStyle = backdrop ? getComputedStyle(backdrop) : null;
      const widgetStyle = widget ? getComputedStyle(widget) : null;
      return {
        backdropActive: backdrop?.classList.contains('active'),
        bodyLocked: document.body.classList.contains('chatbot-open'),
        backdropBlur: backdropStyle?.webkitBackdropFilter || backdropStyle?.backdropFilter,
        widgetBg: widgetStyle?.backgroundColor,
      };
    });

    expect(state.backdropActive).toBe(true);
    expect(state.bodyLocked).toBe(true);
    expect(state.backdropBlur).toContain('blur');
    expect(state.widgetBg).toMatch(/rgb/);
  });
});

test('reach stays clear of mobile controls and displays only fresh minute counts', async ({
  page,
}) => {
  let fresh = true;
  let offline = false;
  await page.route('**/analytics/reach*', route => {
    if (offline) return route.fulfill({ status: 503, body: '' });
    return route.fulfill({
      json: {
        success: true,
        ga_enabled: true,
        source: 'google_analytics',
        total_reach: 42,
        insights: {
          realtime_fresh: fresh,
          top_countries: [{ country: 'India', users: 195 }],
          realtime_countries: [
            { country: 'Canada', users: 3 },
            { country: 'Japan', users: 1 },
          ],
          active_users_last_30_mins: 4,
          active_users_per_minute: route.request().url().includes('minutes=1')
            ? [2, ...Array(13).fill(0), 4]
            : undefined,
        },
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await gotoSite(page);
  const toggle = page.locator('#portfolio-reach');
  const panel = page.locator('#reach-flyout');
  const bars = panel.locator('#reach-realtime-bars');
  await Promise.all([page.waitForRequest('**/analytics/reach?minutes=1'), toggle.click()]);
  const countries = panel.locator('.reach-realtime-countries-block');
  await expect(countries).toContainText('TOP COUNTRIES · REAL-TIME');
  await expect(countries).toContainText('Canada');
  await expect(bars.locator('span')).toHaveCount(15);
  await expect(bars.locator('span').nth(1)).toHaveCSS('height', '0px');
  for (const [width, height] of [
    [320, 568],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const rect = id => document.getElementById(id).getBoundingClientRect();
          const flyout = rect('reach-flyout');
          return (
            flyout.height > 0 &&
            flyout.top >= rect('global-nav').bottom &&
            flyout.bottom <= rect('chatbot-toggle').top
          );
        })
      )
      .toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  offline = true;
  await toggle.click();
  await expect(bars).toHaveText('No minute data');
  await expect(panel.locator('#reach-realtime-value')).toHaveText('—');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  offline = false;
  fresh = false;
  await toggle.click();
  await expect(bars).toHaveText('No minute data');
  await expect(countries).toContainText('TOP COUNTRIES · LAST 30 DAYS');
  await expect(countries).toContainText('India');
  await expect(countries).not.toContainText('Canada');
  await expect(panel.locator('#reach-realtime-value')).toHaveText('—');
});
