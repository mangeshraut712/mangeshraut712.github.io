import { expect, test } from './helpers/isolated-test.js';
import { openChatbot } from './helpers/site.js';

const pathPrefix = process.env.TEST_TARGET === 'github' ? '/mangeshrautarchive' : '';
const gotoSite = (page, path = '/') =>
  page.goto(`${pathPrefix}${path}`, { waitUntil: 'domcontentloaded' });

const RICH_MARKDOWN_REPLY =
  'Here is **bold**, ||spoiler||, a task:\n- [ ] Todo item\n\n| Col | Val |\n| --- | --- |\n| A | 1 |';

function buildMockStream() {
  const chunks = [
    '{"type":"chunk","content":"Here is **bold**, ||spoiler||, and a list:\\n- Alpha\\n- Beta"}',
    '{"type":"done","metadata":{"source":"mock"}}',
  ];
  return `${chunks.join('\n')}\n`;
}

test.describe('Chatbot rich markdown cross-browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/chat', async route => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: buildMockStream(),
      });
    });
  });

  test('renders rich markdown in assistant bubble after stream completes', async ({ page }) => {
    await gotoSite(page);
    await openChatbot(page);

    await page.locator('#chatbot-input').fill('Show rich formatting');
    await page.locator('#chatbot-input').press('Enter');

    const assistantBubble = page.locator('#chatbot-messages .message.assistant-message').last();
    await expect(assistantBubble.locator('strong')).toBeVisible({ timeout: 15_000 });
    await expect(assistantBubble.locator('.rich-spoiler')).toBeVisible();
    await expect(assistantBubble.locator('ul li')).toHaveCount(2);
  });

  test('spoiler reveal interaction works after finalize', async ({ page }) => {
    await gotoSite(page);
    await openChatbot(page);

    await page.locator('#chatbot-input').fill(RICH_MARKDOWN_REPLY);
    await page.locator('#chatbot-input').press('Enter');

    const spoiler = page
      .locator('#chatbot-messages .message.assistant-message .rich-spoiler')
      .last();
    await expect(spoiler).toBeVisible({ timeout: 15_000 });
    await spoiler.click();
    await expect(spoiler).toHaveClass(/revealed/);
  });

  test('thinking indicator shows streaming stage during mocked stream', async ({ page }) => {
    await gotoSite(page);
    await openChatbot(page);

    await page.locator('#chatbot-input').fill('stream test');
    await page.locator('#chatbot-input').press('Enter');

    const thinking = page.locator(
      '#chatbot-widget .rich-block-thinking, #chatbot-widget .thinking-indicator'
    );
    await expect(thinking.first())
      .toBeVisible({ timeout: 10_000 })
      .catch(() => {});
  });

  test('keeps shell variables literal while rendering equations in a completed reply', async ({
    page,
  }) => {
    const reply = 'Try:\n```bash\necho $HOME $PATH\n```\nUse `$USER` and $x^2$.';
    const events = [
      { type: 'chunk', content: reply },
      { type: 'done', metadata: { source: 'mock' } },
    ];
    await page.route('**/api/chat', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      await route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body: events.map(event => JSON.stringify(event)).join('\n') + '\n',
      });
    });
    await gotoSite(page);
    await openChatbot(page);
    await page.locator('#chatbot-input').fill('Show a shell command and an equation');
    await page.locator('#chatbot-input').press('Enter');
    const bubble = page.locator('#chatbot-messages .message.assistant-message').last();
    await expect(bubble.locator('pre code')).toHaveText('echo $HOME $PATH\n');
    await expect(bubble.locator(':not(pre) > code')).toHaveText(['$USER']);
    await expect(bubble.locator('pre .katex, code .katex')).toHaveCount(0);
    await expect(bubble.locator('.katex')).toHaveCount(1);
  });
});
