import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  createCapturePreviewServer,
  createHomepagePreviewServer,
  startDesignPreviewServer,
} from '../../scripts/qa/preview-server.mjs';

test('preview servers use the build inventory and preserve their distinct routing rules', async t => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'preview-'));
  const servers = [];
  t.after(async () => {
    for (const server of servers) await new Promise(resolve => server.close(resolve));
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  mkdirSync('dist/notes', { recursive: true });
  writeFileSync('dist/index.html', 'home');
  writeFileSync('dist/notes/index.html', 'notes');
  writeFileSync('dist/a b.css', 'body{}');
  const home = createHomepagePreviewServer();
  const capture = createCapturePreviewServer();
  for (const server of [home, capture]) {
    servers.push(server);
    await once(server.listen(0, '127.0.0.1'), 'listening');
  }
  const design = await startDesignPreviewServer(0);
  servers.push(design);
  const request = (server, path) => fetch('http://127.0.0.1:' + server.address().port + path);
  assert.equal(await (await request(home, '/missing?v=1')).text(), 'home');
  assert.equal((await request(home, '/notes')).status, 404);
  assert.equal(await (await request(capture, '/notes/')).text(), 'notes');
  assert.equal(await (await request(design, '/notes')).text(), 'notes');
  assert.equal(
    (await request(capture, '/a%20b.css')).headers.get('content-type'),
    'text/css; charset=utf-8'
  );
  assert.equal((await request(design, '/a%20b.css')).status, 404);
  assert.equal((await request(capture, '/missing')).status, 404);
  writeFileSync('dist/late.html', 'added after startup');
  assert.equal((await request(capture, '/late.html')).status, 404);
});
