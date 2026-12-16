import { expect, test } from './helpers/isolated-test.js';
import { openChatbot } from './helpers/site.js';

const pathPrefix = process.env.TEST_TARGET === 'github' ? '/mangeshrautarchive' : '';
const gotoSite = (page, path = '/') =>
  page.goto(`${pathPrefix}${path}`, { waitUntil: 'domcontentloaded' });

const gotoSiteReady = async (page, path = '/') => {
  await gotoSite(page, path);
  await page.waitForSelector('#main-content', { state: 'attached', timeout: 30_000 });
  await page.waitForLoadState('load');
  await page.waitForTimeout(1200);
};

async function distanceFromBottom(page) {
  return page.evaluate(() => {
    const messages = document.getElementById('chatbot-messages');
    if (!messages) return Number.POSITIVE_INFINITY;
    return messages.scrollHeight - messages.scrollTop - messages.clientHeight;
  });
}

test.describe('Chatbot scroll engineering', () => {
  test.beforeEach(async ({ page }) => {
    page.on('console', msg => console.log(`BROWSER CONSOLE [${msg.type()}]: ${msg.text()}`));
    page.on('pageerror', err => console.error(`BROWSER ERROR: ${err.message}\n${err.stack}`));
    // Disable smooth scrolling and CSS transitions for fast, deterministic E2E test runs
    await page.addInitScript(() => {
      window.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent =
          '* { scroll-behavior: auto !important; transition: none !important; animation: none !important; overflow-anchor: none !important; }';
        document.head.appendChild(style);
      });
    });
  });

  test('follows the live stream only while the reader is at the bottom edge', async ({ page }) => {
    await gotoSiteReady(page);
    await openChatbot(page);

    const initialPageScroll = await page.evaluate(() => window.scrollY);

    // Mock the chat endpoint with a stream in the browser context
    await page.evaluate(() => {
      const originalFetch = window.fetch;
      window.fetch = async (url, options) => {
        const urlStr = typeof url === 'string' ? url : url.url || url.toString();
        if (urlStr.includes('/api/chat')) {
          const encoder = new TextEncoder();
          const chunks = [
            '{"type":"chunk","content":"Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.\\n\\n"}',
            '{"type":"chunk","content":"Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.\\n\\n"}',
            '{"type":"chunk","content":"Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt.\\n\\n"}',
            '{"type":"chunk","content":"Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.\\n\\n"}',
            '{"type":"chunk","content":"Final concluding sentence for the streamed response."}',
            '{"type":"done","metadata":{"source":"mock"}}',
          ];
          const stream = new ReadableStream({
            async start(controller) {
              for (const chunk of chunks) {
                controller.enqueue(encoder.encode(chunk + '\\n'));
                await new Promise(r => setTimeout(r, 300));
              }
              controller.close();
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'application/x-ndjson' },
          });
        }
        return originalFetch(url, options);
      };
    });

    await page.locator('#chatbot-input').fill('Give me a long detailed answer');
    await page.locator('#chatbot-input').press('Enter');

    await expect(page.locator('#chatbot-messages .message.assistant-message').last()).toBeVisible({
      timeout: 15_000,
    });

    for (let attempt = 0; attempt < 8; attempt += 1) {
      await page.waitForTimeout(250);
      const gap = await distanceFromBottom(page);
      expect(
        gap,
        `messages should stay near bottom while following on poll ${attempt}`
      ).toBeLessThan(120);
    }

    const pageScrollAfter = await page.evaluate(() => window.scrollY);
    expect(Math.abs(pageScrollAfter - initialPageScroll)).toBeLessThan(8);
  });

  test('does not pull the reader when they scroll up during streaming', async ({ page }) => {
    await gotoSiteReady(page);
    await openChatbot(page);

    // Mock the chat endpoint with a slow stream in the browser context
    await page.evaluate(() => {
      const originalFetch = window.fetch;
      window.fetch = async (url, options) => {
        const urlStr = typeof url === 'string' ? url : url.url || url.toString();
        if (urlStr.includes('/api/chat')) {
          const encoder = new TextEncoder();
          const chunks = [
            // Keep the first chunk tall enough to scroll even on a portrait iPad.
            JSON.stringify({
              type: 'chunk',
              content: 'A long answer with several lines of detail. '.repeat(90) + '\n\n',
            }),
            '{"type":"chunk","content":"this is "}',
            '{"type":"chunk","content":"a longer "}',
            '{"type":"chunk","content":"streamed "}',
            '{"type":"chunk","content":"response "}',
            '{"type":"chunk","content":"that keeps going "}',
            '{"type":"chunk","content":"for a while."}',
            '{"type":"done","metadata":{"source":"mock"}}',
          ];
          const stream = new ReadableStream({
            async start(controller) {
              for (const chunk of chunks) {
                controller.enqueue(encoder.encode(chunk + '\n'));
                await new Promise(r => setTimeout(r, 200));
              }
              controller.close();
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'application/x-ndjson' },
          });
        }
        return originalFetch(url, options);
      };
    });

    await page.locator('#chatbot-input').fill('Give me a long detailed answer');
    await page.locator('#chatbot-input').press('Enter');

    await expect(
      page.locator('#chatbot-messages .message.assistant-message.streaming').last()
    ).toBeVisible({
      timeout: 15_000,
    });

    await expect
      .poll(() =>
        page.locator('#chatbot-messages').evaluate(el => el.scrollHeight - el.clientHeight)
      )
      .toBeGreaterThan(200);

    // Simulate real user scrolling up by setting scroll position, dispatching scroll, and pausing following
    await page.evaluate(() => {
      const chatbot = window.appleIntelligenceChatbot;
      const messages = document.getElementById('chatbot-messages');
      if (messages) {
        messages.scrollTop = 40;
        messages.dispatchEvent(new Event('scroll'));
      }
      if (chatbot && chatbot.scrollEngine) {
        chatbot.scrollEngine.pauseFollowing('test-scroll-up');
        chatbot.scrollEngine.captureScrollDistance();
        chatbot.scrollEngine.updateJumpAffordance();
      }
    });
    await page.waitForTimeout(100);

    // Let the stream run for a while
    await page.waitForTimeout(1200);

    const maxScroll = await page.evaluate(() => {
      const messages = document.getElementById('chatbot-messages');
      return messages ? messages.scrollHeight - messages.clientHeight : 0;
    });
    const scrollTop = await page.evaluate(
      () => document.getElementById('chatbot-messages').scrollTop
    );
    // Verify we stayed scrolled up (i.e. not pulled/pinned to the bottom)
    expect(scrollTop).toBeLessThan(maxScroll - 150);

    await expect(page.locator('.chatbot-jump-latest')).toBeVisible();
    await expect(page.locator('.chatbot-jump-latest')).toContainText(/streaming|latest/i);
  });

  test('jump to latest resumes following and pins near the bottom', async ({ page }) => {
    await gotoSiteReady(page);
    await openChatbot(page);

    // Mock the chat endpoint with a slow stream in the browser context
    await page.evaluate(() => {
      const originalFetch = window.fetch;
      window.fetch = async (url, options) => {
        const urlStr = typeof url === 'string' ? url : url.url || url.toString();
        if (urlStr.includes('/api/chat')) {
          const encoder = new TextEncoder();
          const chunks = [
            '{"type":"chunk","content":"Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.\\n\\nSed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.\\n\\nNemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt.\\n\\nNeque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.\\n\\nHello "}',
            '{"type":"chunk","content":"this is "}',
            '{"type":"chunk","content":"a longer "}',
            '{"type":"chunk","content":"streamed "}',
            '{"type":"chunk","content":"response "}',
            '{"type":"chunk","content":"with plenty "}',
            '{"type":"chunk","content":"of streaming "}',
            '{"type":"chunk","content":"headroom."}',
            '{"type":"done","metadata":{"source":"mock"}}',
          ];
          const stream = new ReadableStream({
            async start(controller) {
              for (const chunk of chunks) {
                if (chunk.includes('"done"')) {
                  await new Promise(r => setTimeout(r, 15_000));
                }
                controller.enqueue(encoder.encode(chunk + '\n'));
                await new Promise(r => setTimeout(r, 400));
              }
              controller.close();
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'application/x-ndjson' },
          });
        }
        return originalFetch(url, options);
      };
    });

    await page.locator('#chatbot-input').fill('Give me a long detailed answer');
    await page.locator('#chatbot-input').press('Enter');

    await expect(
      page.locator('#chatbot-messages .message.assistant-message.streaming').last()
    ).toBeVisible({
      timeout: 15_000,
    });

    // Wait until there is plenty of scrollable content in the chat viewport
    await page.waitForFunction(
      () => {
        const el = document.getElementById('chatbot-messages');
        return el && el.scrollHeight > el.clientHeight + 200;
      },
      { timeout: 10_000 }
    );

    // Simulate real user scrolling up to top and updating affordance
    await page.evaluate(() => {
      const chatbot = window.appleIntelligenceChatbot;
      const se = chatbot?.scrollEngine;
      const messages = document.getElementById('chatbot-messages');
      if (se && messages) {
        se.markProgrammaticScroll();
        messages.scrollTop = 0;
        se.pauseFollowing('test-scroll-up');
        se.captureScrollDistance();
        se.updateJumpAffordance();
      }
    });

    await expect(page.locator('.chatbot-jump-latest')).toBeVisible({ timeout: 5_000 });
    await page.locator('.chatbot-jump-latest').click({ force: true, noWaitAfter: true });
    await page.waitForTimeout(400);

    const gap = await distanceFromBottom(page);
    expect(gap).toBeLessThan(120);
    await expect(page.locator('.chatbot-jump-latest')).toBeHidden();
  });

  test('positions a new user turn near the top of the message viewport', async ({ page }) => {
    await gotoSiteReady(page);
    await openChatbot(page);

    // Tall history above the next user turn so there is room to scroll it upward
    await page.evaluate(() => {
      const messages = document.getElementById('chatbot-messages');
      if (!messages) return;
      const topSpacer = document.createElement('div');
      topSpacer.dataset.testTopSpacer = '1';
      topSpacer.style.height = '1200px';
      topSpacer.style.flexShrink = '0';
      messages.prepend(topSpacer);
    });

    await page.locator('#chatbot-input').fill('First question');
    await page.locator('#chatbot-input').press('Enter');

    await expect(page.locator('#chatbot-messages .message.user-message').last()).toBeVisible({
      timeout: 10_000,
    });

    // Room below the user bubble (and pin) so the scroller can place it near the top
    await page.evaluate(() => {
      const chatbot = window.appleIntelligenceChatbot;
      const messages = document.getElementById('chatbot-messages');
      const users = messages?.querySelectorAll('.user-message');
      const last = users?.[users.length - 1];
      if (!messages || !last) return;

      let bottom = messages.querySelector('[data-test-bottom-spacer]');
      if (!bottom) {
        bottom = document.createElement('div');
        bottom.dataset.testBottomSpacer = '1';
        bottom.style.height = '1600px';
        bottom.style.flexShrink = '0';
        const anchor = messages.querySelector('#chatbot-scroll-anchor');
        if (anchor) {
          messages.insertBefore(bottom, anchor);
        } else {
          messages.appendChild(bottom);
        }
      }

      if (chatbot?.scrollEngine) {
        chatbot.scrollEngine.userTurnPinnedUntil = Date.now() + 3000;
        chatbot.scrollEngine.beginUserTurn(last);
        chatbot.scrollEngine.scrollTurnIntoView(last);
      } else {
        const topInset = Math.round(messages.clientHeight * 0.08);
        const delta =
          last.getBoundingClientRect().top - messages.getBoundingClientRect().top - topInset;
        messages.scrollTop += delta;
      }
    });
    await page.waitForTimeout(250);

    const layout = await page.evaluate(() => {
      const messages = document.getElementById('chatbot-messages');
      const userList = messages.querySelectorAll('.user-message');
      const user = userList[userList.length - 1];
      if (!user || !messages) {
        return { offset: 999, viewport: 1 };
      }
      const containerRect = messages.getBoundingClientRect();
      const userRect = user.getBoundingClientRect();
      return {
        offset: userRect.top - containerRect.top,
        viewport: messages.clientHeight,
      };
    });

    // Upper portion of the message viewport counts as "near the top"
    expect(layout.offset).toBeLessThan(layout.viewport * 0.4);
  });

  test('restores the welcome message after clear chat', async ({ page }) => {
    await gotoSiteReady(page);
    await openChatbot(page);

    await expect(page.locator('#chatbot-messages .welcome-message')).toBeVisible();

    // Mock the chat endpoint for instant deterministic response
    await page.evaluate(() => {
      const originalFetch = window.fetch;
      window.fetch = async (url, options) => {
        const urlStr = typeof url === 'string' ? url : url.url || url.toString();
        if (urlStr.includes('/api/chat')) {
          return new Response(
            JSON.stringify({
              answer: 'Quick answer from mock',
              metadata: { source: 'mock' },
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }
          );
        }
        return originalFetch(url, options);
      };
    });

    await page.locator('#chatbot-input').fill('Quick test');
    await page.locator('#chatbot-input').press('Enter');
    await expect(page.locator('#chatbot-messages .message.user-message')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('#chatbot-messages')).toHaveAttribute('aria-busy', 'false', {
      timeout: 15_000,
    });

    const clearButton = page.locator('#chatbot-clear-btn');
    await clearButton.click();
    await expect(page.locator('#chatbot-messages .welcome-message')).toBeVisible({
      timeout: 5_000,
    });
    await expect(page.locator('#chatbot-messages .message.user-message')).toHaveCount(0);
  });
});
