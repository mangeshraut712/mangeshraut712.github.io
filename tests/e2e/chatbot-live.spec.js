import { expect, test } from './helpers/isolated-test.js';
import { openChatbot, sendChatbotDraft } from './helpers/site.js';

test('deployed AssistMe returns a completed experience answer from the chat API', async ({
  page,
}) => {
  test.setTimeout(90000);
  const targetUrl =
    process.env.E2E_BASE_URL || 'https://mangeshraut712.github.io/mangeshrautarchive/';
  await page.addInitScript(() => localStorage.setItem('portfolio-analytics-disabled', '1'));
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  await openChatbot(page);
  const response = page.waitForResponse(
    r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/chat'
  );
  await sendChatbotDraft(page, "Tell me about Mangesh's software engineering experience");
  const api = await response;
  expect(api.ok()).toBe(true);
  const answer = page
    .locator(
      '#chatbot-messages .user-message ~ .assistant-message:not(.streaming):not(.error-message) .message-content'
    )
    .last();
  await expect(answer).toContainText(/IoasiZ|Aramark|Spring Boot/i, { timeout: 65000 });
  await expect(page.locator('#chatbot-messages')).toHaveAttribute('aria-busy', 'false');
  expect(await api.text()).toMatch(/IoasiZ|Aramark|Spring Boot/i);
});
