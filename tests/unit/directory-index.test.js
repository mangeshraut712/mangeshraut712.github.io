import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import express from 'express';
import {
  createDirectoryIndexRouter,
  directoryIndex,
} from '../../scripts/utils/directory-index.mjs';

test('generated directory routes keep redirects local and bound index reads', async t => {
  const root = mkdtempSync(join(tmpdir(), 'portfolio-index-'));
  for (const directory of ['blog', 'case-studies']) {
    mkdirSync(join(root, directory));
    writeFileSync(join(root, directory, 'index.html'), directory);
  }
  const app = express();
  app.use(createDirectoryIndexRouter(root, { limit: 4 }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const redirected = await fetch(origin + '/blog?topic=ai&next=https://example.test', {
    redirect: 'manual',
  });
  assert.equal(redirected.status, 308);
  const target = new URL(redirected.headers.get('location'), origin);
  assert.equal(target.origin, origin);
  assert.equal(target.pathname, '/blog/');
  assert.equal(target.searchParams.get('topic'), 'ai');
  assert.equal(await (await fetch(origin + '/BLOG/')).text(), 'blog');
  assert.equal(await (await fetch(origin + '/case-studies/')).text(), 'case-studies');
  assert.equal((await fetch(origin + '/blog/')).status, 200);
  const limited = await fetch(origin + '/blog/');
  assert.equal(limited.status, 429);
  assert(limited.headers.get('retry-after'));
  assert.equal(directoryIndex('//example.test'), null);
  assert.equal(directoryIndex('/blog/extra'), null);
});
