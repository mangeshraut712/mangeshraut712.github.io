import { expect, test } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';

async function openContactCalendar(page) {
  await page.addInitScript(() => {
    window.Calendly = {
      initPopupWidget: options => {
        document.documentElement.dataset.calendlyOpened = options?.url || 'opened';
      },
    };
  });
  await gotoSite(page, '/#contact');
  const calendar = page.locator('#calendar-widget');
  // The calendar loads on intersection, after the initial contact scroll.
  await expect(async () => {
    await calendar.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(calendar.locator('.reminders-search-input')).toBeAttached({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  return { calendar };
}

test.describe('Apple-style Contact Calendar and Smart Reminders', () => {
  test('shows the deduplicated 2026 import and navigates calendar views', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-09T07:00:00Z'));
    await page.route('**/kalnirnay-panchang.json*', route =>
      route.fulfill({
        json: {
          date: '2026-11-09',
          source: 'https://www.kalnirnay.com/',
          tithi: 'Ashwin Amavasya',
          nakshatra: 'Swati',
          yog: 'Saubhagya',
          karan: 'Kinstughna',
          sunrise: '06:45 am',
          sunset: '06:00 pm',
        },
      })
    );
    const { calendar } = await openContactCalendar(page);
    await expect(calendar.locator('.ios-calendar-section')).toBeVisible();
    await expect(calendar.locator('.ios-weekdays')).toBeVisible();
    await expect(calendar.locator('.ios-reminders-section')).toBeVisible();
    await expect(calendar.getByText('Events & Reminders')).toBeVisible();
    await expect(calendar.locator('#contact-panchang')).toBeVisible();
    await expect(page.locator('#contact .calendly-panel')).toBeVisible();

    await calendar.locator('[data-calendar-view="year"]').click();
    await expect(calendar.locator('.calendar-year-month')).toHaveCount(12);
    await calendar.locator('.calendar-year-month[data-month="0"]').click();
    await expect(calendar.locator('.current-month')).toHaveText('January');
    await calendar.locator('.filter-tab[data-filter="all"]').click();
    await expect(calendar.locator('.reminder-card')).not.toHaveCount(0);
    await calendar.locator('[data-calendar-view="week"]').click();
    await expect(calendar.locator('.ios-grid .day-cell:not(.empty)')).toHaveCount(7);
    await calendar.locator('.ios-grid .day-cell:not(.empty)').first().click();
    await expect(calendar.locator('.calendar-day-view')).toBeVisible();
  });

  test('keeps imported events read-only and browser tasks editable', async ({ page }) => {
    const { calendar } = await openContactCalendar(page);
    await calendar.locator('[data-filter="all"]').click();
    const firstCard = calendar.locator('.reminder-card').first();
    await expect(firstCard).not.toHaveClass(/completed/);
    await firstCard.click();
    await expect(firstCard).not.toHaveClass(/completed/);
    await expect(firstCard.locator('.status-circle')).toHaveCount(0);
  });

  test('triggers Calendly popup from consultation panel', async ({ page }) => {
    await openContactCalendar(page);
    const btn = page.locator('.calendly-panel-button').first();
    await expect(btn).toBeVisible();
    await btn.click();

    await expect
      .poll(() => page.locator('html').getAttribute('data-calendly-opened'))
      .toContain('calendly.com');
  });

  test('fits mobile viewports cleanly without horizontal overflow', async ({ page }) => {
    const { calendar } = await openContactCalendar(page);
    await expect(calendar.locator('.ios-widget-wrapper')).toBeVisible();

    const metrics = await page.evaluate(() => {
      const root = document.getElementById('calendar-widget')?.getBoundingClientRect();
      const sections = ['.ios-calendar-section', '.ios-reminders-section'].map(selector => {
        const rect = document
          .querySelector(`#calendar-widget ${selector}`)
          ?.getBoundingClientRect();
        return {
          selector,
          left: rect?.left || 0,
          right: rect?.right || 0,
          width: rect?.width || 0,
        };
      });

      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        root: root ? { left: root.left, right: root.right, width: root.width } : null,
        sections,
      };
    });

    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
    for (const section of metrics.sections) {
      expect(
        section.width,
        `${section.selector} should render with positive width`
      ).toBeGreaterThan(0);
    }
  });
});

test('calendar search keeps the caret between edits and during a refresh', async ({ page }) => {
  const { calendar } = await openContactCalendar(page);
  const input = calendar.locator('.reminders-search-input');
  await input.fill('teamday');
  await input.evaluate(el => el.setSelectionRange(4, 4));
  await page.keyboard.type(' meet ');
  await expect(input).toHaveValue('team meet day');
  await input.evaluate(el => el.setSelectionRange(5, 9, 'backward'));
  await page.evaluate(() => window.calendarWidget.render());
  await expect(input).toBeFocused();
  expect(
    await input.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection])
  ).toEqual([5, 9, 'backward']);
});

test('calendar search keeps the composing input and returns focus after Clear', async ({
  page,
}) => {
  const { calendar } = await openContactCalendar(page);
  const input = calendar.locator('.reminders-search-input');
  await input.focus();
  const retained = await input.evaluate(el => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.value = 'पुणे';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    window.calendarWidget.render();
    const connected = el.isConnected;
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    return connected;
  });
  expect(retained).toBe(true);
  await expect(input).toHaveValue('पुणे');
  await calendar.locator('.calendar-search-clear').press('Enter');
  await expect(input).toBeFocused();
  await page.keyboard.type('next');
  await expect(input).toHaveValue('next');
});

test('calendar search preserves native undo and redo while filtering', async ({ page }) => {
  const { calendar } = await openContactCalendar(page);
  const input = calendar.locator('.reminders-search-input');
  await input.fill('meeting');
  await page.evaluate(() => window.calendarWidget.render());
  await input.evaluate(el => el.setSelectionRange(0, 4));
  await page.keyboard.press('s');
  await expect(input).toHaveValue('sing');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(input).toHaveValue('meeting');
  expect(await page.evaluate(() => window.calendarWidget.searchQuery)).toBe('meeting');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(input).toHaveValue('sing');
  expect(await page.evaluate(() => window.calendarWidget.searchQuery)).toBe('sing');
});

test('calendar search keeps the next control when composition ends', async ({
  page,
  browserName,
}) => {
  const { calendar } = await openContactCalendar(page);
  const input = calendar.locator('.reminders-search-input');
  await input.focus();
  const retained = await input.evaluate(el => {
    const tab = document.querySelector('.filter-tab[data-filter="all"]');
    el.dispatchEvent(new CompositionEvent('compositionstart'));
    el.value = 'पुणे';
    el.dispatchEvent(new CompositionEvent('compositionend'));
    return tab.isConnected && el.isConnected;
  });
  expect(retained).toBe(true);
  // WebKit on macOS skips buttons with plain Tab by default.
  await page.keyboard.press(
    browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
  );
  await expect(calendar.locator('.calendar-search-clear')).toBeFocused();
});

test('calendar search recovers from missing composition events', async ({ page }) => {
  const { calendar } = await openContactCalendar(page);
  const input = calendar.locator('.reminders-search-input');
  await input.focus();
  await input.evaluate(el => {
    el.value = 'draft';
    el.dispatchEvent(new InputEvent('input', { isComposing: true }));
    window.calendarWidget.render();
  });
  await expect(input).toHaveValue('draft');
  await input.evaluate(el => el.dispatchEvent(new CompositionEvent('compositionstart')));
  await input.fill('confirmed');
  expect(await page.evaluate(() => window.calendarWidget.searchQuery)).toBe('confirmed');
  await input.evaluate(el => {
    el.dispatchEvent(new CompositionEvent('compositionstart'));
    el.value = 'final';
    el.blur();
  });
  expect(await page.evaluate(() => window.calendarWidget.searchQuery)).toBe('final');
});

for (const query of ['', 'Synthetic']) {
  test(`calendar refresh survives composition ${query ? 'commit' : 'cancellation'}`, async ({
    page,
  }) => {
    const { calendar } = await openContactCalendar(page);
    const input = calendar.locator('.reminders-search-input');
    await page.evaluate(() => {
      const widget = window.calendarWidget;
      widget.stopSync();
      widget.date = new Date(2026, 0, 1);
      widget.reminders = [];
      widget.render();
    });
    await expect(calendar.locator('.event-dot')).toHaveCount(0);
    await input.focus();
    const retained = await input.evaluate((el, query) => {
      el.dispatchEvent(new CompositionEvent('compositionstart'));
      el.value = 'draft';
      const filter = document.querySelector('.filter-tab[data-filter="all"]');
      const widget = window.calendarWidget;
      widget.reminders.push({
        id: 'sample',
        category: 'events',
        dateKey: '2026-01-15',
        text: 'Synthetic event',
      });
      widget.render();
      const active = el.isConnected && el === document.activeElement && el.value === 'draft';
      el.value = query;
      el.dispatchEvent(new CompositionEvent('compositionend'));
      return active && el.isConnected && filter.isConnected;
    }, query);
    expect(retained).toBe(true);
    await expect(calendar.locator('[data-date-key="2026-01-15"] .event-dot')).toHaveCount(1);
    await expect(calendar.locator('[data-filter="events"]')).toContainText('(1)');
    await expect(calendar.locator('.reminder-card')).toHaveCount(1);
    await expect(input).toHaveValue(query);
  });
}

test('calendar sync preserves the command palette return target', async ({ page }) => {
  const { calendar } = await openContactCalendar(page);
  const field = calendar.locator('.reminders-search-input');
  await field.fill('meeting');
  await field.press('ControlOrMeta+k');
  const modal = page.locator('#search-input');
  await expect(modal).toBeFocused();
  await page.evaluate(async () => {
    const widget = window.calendarWidget;
    widget.stopSync();
    const original = window.fetch;
    try {
      window.fetch = () => Promise.resolve(Response.json({ configured: false }));
      widget.startSync();
    } finally {
      window.fetch = original;
    }
  });
  await page.waitForFunction(() => !window.calendarWidget.syncPending);
  await expect(modal).toBeFocused();
  await modal.press('Escape');
  await expect(field).toHaveValue('meeting');
  await expect(field).toBeFocused();
});

test('calendar sync advances year progress without replacing the search field', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2027, 11, 31, 12));
  const { calendar } = await openContactCalendar(page);
  const progress = calendar.locator('.year-progress-track');
  await expect(progress).toHaveAttribute('value', '365');
  const input = calendar.locator('.reminders-search-input');
  await input.focus();
  await page.clock.setFixedTime(new Date(2028, 0, 1, 12));
  const updated = await input.evaluate(el => {
    window.calendarWidget.render({ sync: true });
    return [el === document.activeElement, document.querySelector('.year-progress-track').value];
  });
  expect(updated).toEqual([true, 1]);
  await expect(progress).toHaveAttribute('max', '366');
  await expect(progress).toHaveAttribute('aria-label', 'Year 2028 progress');
  await expect(calendar.locator('.year-progress-caption')).toContainText('365 days left');
});
