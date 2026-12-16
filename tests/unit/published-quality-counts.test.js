import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { TEST_COUNTS } from '../../src/js/data/portfolio-public-data.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function read(relativePath) {
  return readFileSync(resolve(root, relativePath), 'utf8');
}

test('published quality counts match the verified API and critical browser suites', () => {
  assert.deepEqual(TEST_COUNTS, {
    pytest: 241,
    criticalBrowser: 90,
    playwrightProjects: 16,
  });

  const python = read('api/portfolio_public_data.py');
  assert.match(python, /"pytest": 241/);
  assert.match(python, /"critical_browser": 90/);
  assert.match(python, /"playwright_projects": 16/);

  const uses = read('src/uses.html').replace(/\s+>/g, '>');
  assert.match(uses, /data-quality-test-count>241 \+ 90</);
  assert.match(uses, /241 API tests and 90 critical browser journeys/);
  assert.match(uses, /<strong>241 tests<\/strong>/);
  assert.match(uses, /<strong>90 critical journeys<\/strong>/);

  const monitor = read('src/monitor.html');
  assert.match(monitor, /90 Critical Browser Journeys/);
  assert.match(monitor, /241 Pytest API Tests/);
  assert.match(monitor, /241 \+ 90 Tests/);
  assert.match(monitor, /241 Pytest · 90 critical browser journeys · 16 Playwright projects/);

  const prompt = read('api/config.py');
  assert.match(
    prompt,
    /241 pytest API tests, 90 critical Playwright browser journeys, 16 configured browser projects/
  );
});
