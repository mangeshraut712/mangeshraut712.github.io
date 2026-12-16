import { expect, test } from './helpers/isolated-test.js';
import { gotoSite, openChatbot, sendChatbotDraft } from './helpers/site.js';

test.use({ serviceWorkers: 'block' });

// Hold a real NDJSON stream open until the test releases it. No clock assumptions.
async function start(page, path = '/') {
  await page.route('**/api/chat/health', route => route.fulfill({ json: { online: true } }));
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.turns = [];
    window.fetch = async (url, options) => {
      if (!String(url).endsWith('/api/chat') || options?.method !== 'POST')
        return fetch(url, options);
      window.turns.push(JSON.parse(options.body));
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          const emit = frame => controller.enqueue(encoder.encode(JSON.stringify(frame) + '\n'));
          window.chunk = text => emit({ type: 'chunk', content: text });
          window.finish = answer => {
            if (answer)
              emit({ type: 'done', full_content: answer, metadata: { model: 'fixture' } });
            controller.close();
          };
          options.signal.addEventListener(
            'abort',
            () => controller.error(new DOMException('Stopped', 'AbortError')),
            { once: true }
          );
          window.chunk('First part');
        },
      });
      return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } });
    };
  });
  await gotoSite(page, path);
  await openChatbot(page);
  await sendChatbotDraft(page, 'First question');
  await expect(page.locator('.assistant-message.streaming')).toContainText('First part');
}

test('queue edits and sends once, keeps new drafts and preserves streaming text nodes', async ({
  page,
}) => {
  await start(page);
  await page.evaluate(() => {
    window.originalText = document.querySelector('.streaming .message-content').firstChild;
    window.chunk(' and a little more');
  });
  await expect(page.locator('.assistant-message.streaming')).toContainText('a little more');
  expect(
    await page.evaluate(
      () => window.originalText === document.querySelector('.streaming .message-content').firstChild
    )
  ).toBe(true);
  const input = page.locator('#chatbot-input');
  await input.press('Enter');
  await expect(page.locator('.composer-stop')).toBeVisible();
  await sendChatbotDraft(page, 'Second question');
  await expect(page.locator('.chat-queue')).toContainText('Second question');
  await page.getByRole('button', { name: 'Edit follow-up' }).click();
  await expect(input).toHaveValue('Second question');
  await input.fill('Edited follow-up');
  await page.getByRole('button', { name: 'Queue follow-up' }).click();
  await input.fill('Unsent third draft');
  await input.press('Enter');
  await expect(input).toHaveValue('Unsent third draft');
  expect(await page.evaluate(() => window.turns.length)).toBe(1);
  await page.evaluate(() => window.finish('Finished first reply'));
  await expect(page.locator('.user-message')).toHaveCount(2);
  await expect(page.locator('.assistant-message.streaming')).toContainText('First part');
  const sent = await page.evaluate(() => window.turns);
  expect(sent.map(t => t.message)).toEqual(['First question', 'Edited follow-up']);
  expect(sent[1].messages.at(-1).content).toBe('Finished first reply');
  await page.evaluate(() => window.finish('Finished second reply'));
  await expect(page.locator('.assistant-message').last()).toContainText('Finished second reply');
  await expect(input).toHaveValue('Unsent third draft');
  await expect(page.locator('.chat-queue')).toBeHidden();
  await expect(page.locator('.composer-stop')).toBeHidden();
});

for (const [width, height, theme] of [
  [320, 568, 'light'],
  [390, 844, 'dark'],
  [768, 1024, 'light'],
  [844, 390, 'light'],
  [1440, 900, 'dark'],
]) {
  test('stop pauses a queued follow-up at ' + width + 'px in ' + theme, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(t => localStorage.setItem('theme', t), theme);
    await start(page);
    const input = page.locator('#chatbot-input');
    await sendChatbotDraft(page, 'A follow-up ' + 'word'.repeat(80));
    await expect(page.locator('.chat-queue')).toBeVisible();
    const controls = await page
      .locator('#chatbot-input-wrapper button:visible, .chat-queue button')
      .evaluateAll(nodes =>
        nodes.map(el => [el.offsetWidth, el.offsetHeight, el.getBoundingClientRect().right])
      );
    expect(controls.length).toBeGreaterThanOrEqual(6);
    for (const [w, h, right] of controls) {
      expect(w).toBeGreaterThanOrEqual(44);
      expect(h).toBeGreaterThanOrEqual(44);
      expect(right).toBeLessThanOrEqual(width);
    }
    const widget = await page.locator('#chatbot-widget').boundingBox();
    const send = await page.locator('.chatbot-send-btn').boundingBox();
    expect(send.y + send.height).toBeLessThanOrEqual(widget.y + widget.height);
    expect(widget.y + widget.height).toBeLessThanOrEqual(height);
    if (width === 1440) {
      await page.getByRole('button', { name: 'Expand chat' }).click();
      await expect
        .poll(async () => (await page.locator('#chatbot-widget').boundingBox()).width)
        .toBeGreaterThan(650);
      await page.getByRole('button', { name: 'Collapse chat' }).click();
    }
    if (width === 390) await input.press('Escape');
    else await page.getByRole('button', { name: 'Stop generating' }).click();
    await expect(page.locator('.chat-queue')).toContainText('Paused');
    await expect(page.locator('.chat-stopped')).toBeVisible();
    await expect(page.locator('.assistant-message').last()).toContainText('First part');
    await page.getByRole('button', { name: 'Remove follow-up' }).click();
    await expect(page.locator('.chat-queue')).toBeHidden();
    expect(await page.evaluate(() => window.turns.length)).toBe(1);
    await input.press('ArrowUp');
    await expect(input).toHaveValue('First question');
    await input.press('Shift+Enter');
    await expect(input).toHaveValue('First question\n');
  });
}

test('closing while streaming holds the next turn and a new chat clears it', async ({ page }) => {
  await start(page, '/systems.html');
  await sendChatbotDraft(page, 'A private follow-up');
  await page.locator('.chatbot-close-btn').click();
  await openChatbot(page);
  await expect(page.locator('.chat-queue')).toContainText('Paused');
  await expect(page.locator('#chatbot-messages')).toHaveAttribute('aria-busy', 'false');
  await page.locator('#chatbot-clear-btn').click();
  await expect(page.locator('.chat-queue')).toBeHidden();
  await expect(page.locator('.welcome-message')).toBeVisible();
  expect(await page.evaluate(() => window.turns.length)).toBe(1);
});

test('retry uses the interrupted question and keeps a separate draft', async ({ page }) => {
  await start(page);
  const input = page.locator('#chatbot-input');
  await input.fill('Separate draft');
  await page.evaluate(() => window.finish());
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('.assistant-message.streaming')).toContainText('First part');
  expect(await page.evaluate(() => window.turns.map(t => t.message))).toEqual([
    'First question',
    'First question',
  ]);
  await expect(input).toHaveValue('Separate draft');
  await page.evaluate(() => window.finish('A complete retry.'));
  await expect(page.locator('.assistant-message').last()).toContainText('A complete retry.');
});

test('paste and drop stage files for the queued question only', async ({ page }) => {
  await start(page);
  for (const type of ['paste', 'drop']) {
    await page.locator('#chatbot-input').evaluate((input, type) => {
      const data = new DataTransfer();
      data.items.add(new File(['Example'], type + '.txt', { type: 'text/plain' }));
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, type === 'paste' ? 'clipboardData' : 'dataTransfer', {
        value: data,
      });
      input.dispatchEvent(event);
    }, type);
    await expect(page.locator('.chatbot-attach-preview')).toContainText(type + '.txt');
  }
  await sendChatbotDraft(page, 'Compare these files');
  await expect(page.locator('.chat-queue')).toContainText('2 attached');
  await expect(page.locator('.chatbot-attach-preview')).toHaveCount(0);
  await page.evaluate(() => window.finish('Previous answer'));
  await expect.poll(() => page.evaluate(() => window.turns.length)).toBe(2);
  const requests = await page.evaluate(() => window.turns);
  expect(requests[0].attachments).toBeUndefined();
  expect(requests[1].attachments.map(file => file.name)).toEqual(['paste.txt', 'drop.txt']);
  await page.evaluate(() => window.finish('Files compared'));
  await expect(page.locator('.assistant-message').last()).toContainText('Files compared');
});

test('regenerating an earlier reply preserves intervening turns and the draft', async ({
  page,
}) => {
  await start(page);
  await page.evaluate(() => window.finish('First reply'));
  await expect(page.locator('.assistant-message').last()).toContainText('First reply');
  await sendChatbotDraft(page, 'Another question');
  await expect(page.locator('.streaming')).toContainText('First part');
  await page.evaluate(() => window.finish('Second reply'));
  await expect(page.locator('.assistant-message').last()).toContainText('Second reply');
  await page.locator('#chatbot-input').fill('Third draft');
  await page.getByRole('button', { name: 'Regenerate', exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => window.turns.length)).toBe(3);
  const last = await page.evaluate(() => window.turns.at(-1));
  expect(last.message).toBe('First question');
  expect(last.messages.at(-1).content).toBe('Second reply');
  await page.evaluate(() => window.finish('New first answer'));
  await expect(page.locator('.assistant-message').last()).toContainText('New first answer');
  await expect(page.locator('#chatbot-input')).toHaveValue('Third draft');
  await expect(page.locator('.assistant-message')).toHaveCount(3);
});

test('summarizing leaves files staged and out of the summary request', async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.finish('First reply'));
  await expect(page.locator('.assistant-message').last()).toContainText('First reply');
  await page.locator('#chatbot-attach-input').setInputFiles({
    name: 'draft.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Unsent draft'),
  });
  await expect(page.locator('.chatbot-attach-preview')).toContainText('draft.txt');
  await page.locator('#chatbot-plus-btn').click();
  await page.getByRole('menuitem', { name: 'Summarize chat' }).click();
  await expect.poll(() => page.evaluate(() => window.turns.length)).toBe(2);
  expect(await page.evaluate(() => window.turns[1].attachments)).toBeUndefined();
  await page.evaluate(() => window.finish('Summary complete'));
  await expect(page.locator('.assistant-message').last()).toContainText('Summary complete');
  await expect(page.locator('.chatbot-attach-preview')).toContainText('draft.txt');
});
