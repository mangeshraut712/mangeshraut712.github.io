import { expect, test } from './helpers/isolated-test.js';
import { gotoSite, openChatbot, sendChatbotDraft } from './helpers/site.js';

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/chat/health', route => route.fulfill({ json: { online: true } }));
  await page.route('**/api/personalization/**', route =>
    route.fulfill({ json: { mode: 'client_local' } })
  );
});

test('a first press while the homepage is loading opens AssistMe once', async ({ page }) => {
  let resume;
  const gate = new Promise(resolve => {
    resume = resolve;
  });
  await page.route('**/js/core/bootstrap.js*', async route => {
    await gate;
    await route.continue();
  });
  await gotoSite(page);
  const toggle = page.locator('#chatbot-toggle');
  try {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-busy', 'true');
  } finally {
    resume();
  }
  await expect(page.locator('#chatbot-input')).toBeVisible({ timeout: 20000 });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#chatbot-input').press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('privacy preferences discard cancelled edits, isolate tab history and honor memory off', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 730 });
  await gotoSite(page);
  await openChatbot(page);
  const shield = page.locator('#chatbot-privacy-btn');
  const memory = page.locator('#memory-enabled');
  const retention = page.locator('#memory-retention');
  const toggle = page.locator('label:has(#memory-enabled)');
  const save = page.locator('#privacy-dashboard #save-btn');
  await sendChatbotDraft(page, '17 + 4');
  await expect(page.locator('.assistant-message').last()).toContainText('21');
  await shield.click();
  await toggle.click();
  await expect(retention).toBeDisabled();
  await page.locator('#privacy-dashboard #cancel-btn').click();
  await shield.click();
  await expect(memory).toBeChecked();
  await retention.selectOption('session');
  await save.click();
  await expect(page.locator('#chatbot-input')).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('assistme-chat-session-v1'))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem('assistme-chat-session-v1'))).toContain(
    '17 + 4'
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openChatbot(page);
  await expect(page.locator('.user-message')).toContainText('17 + 4');
  await shield.click();
  await toggle.click();
  await save.click();
  await expect(page.locator('.user-message')).toHaveCount(0);
  await sendChatbotDraft(page, '19 + 5');
  await expect(page.locator('.assistant-message').last()).toContainText('24');
  expect(
    await page.evaluate(() =>
      [localStorage, sessionStorage].flatMap(store =>
        Object.keys(store).filter(k => k.startsWith('assistme-chat-session'))
      )
    )
  ).toEqual([]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openChatbot(page);
  await expect(page.locator('.welcome-message')).toBeVisible();
  await expect(page.locator('.user-message')).toHaveCount(0);
});

test('experience follow-ups stay on topic when the reply mentions latency', async ({ page }) => {
  await page.route('**/api/chat', route =>
    route.fulfill({
      json: {
        answer: 'Mangesh worked on latency improvements in cloud services and FastAPI at Aramark.',
      },
    })
  );
  await gotoSite(page);
  await openChatbot(page);
  await sendChatbotDraft(page, "Tell me about Mangesh's experience");
  await expect(page.locator('.assistant-message').last()).toContainText('latency');
  await expect(page.locator('.assistant-message.streaming')).toHaveCount(0);
  await expect(page.locator('.followup-chip')).toHaveText([
    'Current role?',
    'Key achievements?',
    'Industry domains?',
  ]);
});
for (const [prompt, slug] of [
  ['Open the blog post about OpenAI Skydive', 'openai-skydive-computer-use-2026'],
  ['Read the Google Gemini Agent article', 'google-gemini-agent-2026'],
  ['Open the article about OpenAI DevDay', 'openai-devday-2026'],
]) {
  test(prompt, async ({ page }) => {
    await gotoSite(page);
    await openChatbot(page);
    await sendChatbotDraft(page, prompt);
    await expect(page).toHaveURL(new RegExp('/blog/' + slug + '(?:\\.html)?$'));
    await expect(page.locator('h1').first()).toBeVisible();
  });
}

test('phone settings fit, persist and apply the selected reply style only to the outgoing request', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 740 });
  let sent;
  await page.route('**/api/chat', route => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json: { answer: 'A compiler translates code into another language.' } });
  });
  await gotoSite(page);
  await openChatbot(page);
  await page.locator('#chatbot-privacy-btn').click();
  const panel = page.locator('#privacy-dashboard');
  await expect(panel).toBeVisible();
  const select = panel.locator('#response-length');
  await select.selectOption('concise');
  await panel.locator('#technical-level').selectOption('beginner');
  await panel.locator('#communication-style').selectOption('casual');
  const size = await select.evaluate(el => ({ height: el.offsetHeight, width: el.offsetWidth }));
  expect(size.height).toBeGreaterThanOrEqual(44);
  expect(size.width).toBeGreaterThan(220);
  await panel.locator('label:has(#github-integration)').click();
  await expect(panel.locator('.privacy-action-link').first()).toBeHidden();
  await panel.locator('#save-btn').click();
  const question = 'Explain a compiler';
  await sendChatbotDraft(page, question);
  await expect(page.locator('.assistant-message').last()).toContainText('translates');
  expect(sent.message).toContain('concise, beginner level, casual');
  await expect(page.locator('.user-message')).toHaveText(question);
  await page.locator('#chatbot-privacy-btn').click();
  await expect(select).toHaveValue('concise');
  await expect(panel.locator('#github-integration')).not.toBeChecked();
});

test('slow assistant styles preserve the first tap and failed requests can retry', async ({
  page,
}) => {
  let attempts = 0;
  let releaseStyles;
  const gate = new Promise(resolve => {
    releaseStyles = resolve;
  });
  await page.route('**/assets/css/ai-assistant.css*', async route => {
    attempts++;
    if (attempts === 1) return route.abort('failed');
    // Simulate a stylesheet response arriving after the old two-second cutoff.
    await Promise.all([gate, new Promise(resolve => setTimeout(resolve, 2500))]);
    await route.continue();
  });
  await gotoSite(page);
  const launch = page.locator('#chatbot-toggle');
  await expect(launch).toHaveAttribute('data-lazy-module-bound', 'true');
  await launch.click();
  await expect.poll(() => attempts).toBe(1);
  await expect(launch).not.toHaveAttribute('aria-busy', 'true');
  try {
    await launch.click();
    await expect.poll(() => attempts).toBe(2);
    await expect(launch).toHaveAttribute('aria-busy', 'true');
  } finally {
    releaseStyles();
  }
  await expect(page.locator('#chatbot-input')).toBeVisible({ timeout: 20000 });
  await expect(launch).toHaveAttribute('aria-expanded', 'true');
  await expect(launch).not.toHaveAttribute('aria-busy', 'true');
});
