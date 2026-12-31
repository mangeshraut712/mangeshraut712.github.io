import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';

import { CATALOG_SITE_URL, writeCatalog } from '../../scripts/build/generate-catalog.mjs';

const catalogPrefix = `${CATALOG_SITE_URL}/`;

function assertAbsoluteCatalogUrl(url, label) {
  assert.equal(typeof url, 'string', `${label} url`);
  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'https:');
  assert.equal(parsed.origin, 'https://mangeshraut712.github.io');
  assert.ok(url.startsWith(catalogPrefix), `${label} stays under the portfolio path`);
}

test('catalog.json parses and lists public case studies and articles', async () => {
  const outputDirectory = mkdtempSync(resolve(tmpdir(), 'discovery-catalog-'));

  try {
    const catalogPath = await writeCatalog(outputDirectory);
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

    assert.equal(typeof catalog, 'object');
    assert.ok(Array.isArray(catalog.caseStudies), 'Expected caseStudies array');
    assert.ok(Array.isArray(catalog.articles), 'Expected articles array');
    assert.ok(catalog.caseStudies.length > 0, 'Expected non-empty case study entries');
    assert.ok(catalog.articles.length > 0, 'Expected non-empty article entries');

    for (const [index, entry] of catalog.caseStudies.entries()) {
      assert.ok(entry.title, `case study ${index} title`);
      assert.equal(entry.type, 'case-study');
      assertAbsoluteCatalogUrl(entry.url, `case study ${index}`);
      assert.match(entry.url, /\/case-studies\/[a-z0-9-]+\.html$/);
    }

    for (const [index, entry] of catalog.articles.entries()) {
      assert.ok(entry.title, `article ${index} title`);
      assert.equal(entry.type, 'article');
      assertAbsoluteCatalogUrl(entry.url, `article ${index}`);
      assert.match(entry.url, /\/blog\/[a-z0-9-]+\.html$/);
    }

    const serialized = JSON.stringify(catalog);
    assert.doesNotMatch(serialized, /"(?:price|offers|sku|inventory)"/i);
  } finally {
    rmSync(outputDirectory, { recursive: true, force: true });
  }
});

test('catalog URL validation rejects a relative or foreign path', () => {
  assert.throws(() => assertAbsoluteCatalogUrl('catalog.json', 'relative catalog path'));
  assert.throws(() =>
    assertAbsoluteCatalogUrl('https://example.com/mangeshrautarchive/catalog.json', 'foreign host')
  );
});
