/**
 * Test Disclosure Behavior Script
 * Validates that Competency Matrix & Radar and System Topology Tree
 * are hidden by default and expand/collapse cleanly on View More click.
 */

import { chromium } from '@playwright/test';
import { createCapturePreviewServer } from './preview-server.mjs';

const PORT = 4359;

async function run() {
  const server = createCapturePreviewServer();
  await new Promise(resolve => server.listen(PORT, resolve));

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });

  await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  console.log('--- 1. Testing Initial Hidden State ---');
  const radarHidden = await page.$eval('#skills-radar-container', el => el.hasAttribute('hidden'));
  const archHidden = await page.locator('#architecture-tree-container').isHidden();

  console.log(`Skills Radar hidden initially: ${radarHidden}`);
  console.log(`Architecture Tree hidden initially: ${archHidden}`);

  if (!radarHidden || !archHidden) {
    throw new Error('Expected both widgets to be hidden initially');
  }

  console.log('\n--- 2. Testing Skills Radar Expansion ---');
  await page.click('#skills-radar-toggle-btn');
  await page.waitForTimeout(500);

  const radarExpandedAttr = await page.$eval('#skills-radar-toggle-btn', el =>
    el.getAttribute('aria-expanded')
  );
  const radarNowHidden = await page.$eval('#skills-radar-container', el =>
    el.hasAttribute('hidden')
  );
  const radarBtnText = await page.$eval('#skills-radar-toggle-btn .btn-text', el =>
    el.textContent.trim()
  );

  console.log(`Radar expanded attr: ${radarExpandedAttr}`);
  console.log(`Radar hidden attr now: ${radarNowHidden}`);
  console.log(`Radar button text: "${radarBtnText}"`);

  if (radarExpandedAttr !== 'true' || radarNowHidden || !radarBtnText.includes('Hide')) {
    throw new Error('Radar expansion failed');
  }

  console.log('\n--- 3. Testing Skills Radar Collapse ---');
  await page.click('#skills-radar-toggle-btn');
  await page.waitForTimeout(500);

  const radarCollapsedHidden = await page.$eval('#skills-radar-container', el =>
    el.hasAttribute('hidden')
  );
  const radarResetText = await page.$eval('#skills-radar-toggle-btn .btn-text', el =>
    el.textContent.trim()
  );

  console.log(`Radar hidden after collapse: ${radarCollapsedHidden}`);
  console.log(`Radar button text after collapse: "${radarResetText}"`);

  if (!radarCollapsedHidden || !radarResetText.includes('View')) {
    throw new Error('Radar collapse failed');
  }

  console.log('\n--- 4. Testing Architecture Tree Expansion ---');
  await page.click('#arch-tree-toggle-btn');
  await page.waitForTimeout(500);

  const diagram = page.locator('#architecture-tree-container');
  const toggle = page.locator('#arch-tree-toggle-btn');
  await diagram.waitFor({ state: 'visible' });
  if (!(await toggle.innerText()).includes('Hide architecture diagram')) {
    throw new Error('Arch tree expansion failed');
  }

  await toggle.click();
  await diagram.waitFor({ state: 'hidden' });
  if (!(await toggle.innerText()).includes('Show architecture diagram')) {
    throw new Error('Arch tree collapse failed');
  }

  console.log('\n🎉 ALL DISCLOSURE BEHAVIOR TESTS PASSED (5/5)!');

  await browser.close();
  server.close();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
