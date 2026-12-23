/* global URL, Request, ReadableStream */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { handle, scheduled } from './inbox.js';

const url = 'https://portfolio.example/mcp';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('migrations/0001_inbox.sql', import.meta.url), 'utf8'));
db.exec(readFileSync(new URL('migrations/0002_owner.sql', import.meta.url), 'utf8'));
const env = {
  INBOX: {
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {
        run: () => stmt.run(),
        bind: (...args) => ({
          first: () => stmt.get(...args),
          all: () => ({ results: stmt.all(...args) }),
          run: () => stmt.run(...args),
        }),
      };
    },
  },
};
async function connect(sub) {
  const client = new Client({ name: 'integration', version: '1' });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    fetch: (input, init) =>
      handle(new Request(input, init), env, { user: sub, owner: sub === 'owner' }),
  });
  await client.connect(transport);
  return client;
}
const call = (client, name, args = {}) => client.callTool({ name, arguments: args });
const data = response => JSON.parse(response.content[0].text);
test('MCP HTTP clients exchange private replies and enforce quotas and expiry', async () => {
  const [sender, other, owner] = await Promise.all(
    ['alice', 'bob', 'owner'].map(user => connect(user))
  );
  assert.deepEqual(
    (await sender.listTools()).tools.map(t => t.name),
    ['send_message', 'check_replies']
  );
  assert.equal((await owner.listTools()).tools.length, 4);
  const message = { subject: 'Demo', message: 'Hello' };
  const { id } = data(await call(sender, 'send_message', message));
  assert.ok(id);
  assert.deepEqual(data(await call(other, 'check_replies', { id })), []);
  assert.equal((await call(other, 'list_inbox')).isError, true);
  assert.equal(data(await call(owner, 'list_inbox'))[0].id, id);
  assert.equal(data(await call(owner, 'reply_to_message', { id, reply: 'Hi' })).id, id);
  assert.equal((await call(owner, 'reply_to_message', { id, reply: 'Again' })).isError, true);
  assert.equal(data(await call(sender, 'check_replies', { id }))[0].reply, 'Hi');
  for (let i = 1; i < 10; i++) assert.ok(data(await call(sender, 'send_message', message)).id);
  assert.equal((await call(sender, 'send_message', message)).isError, true);
  db.exec('UPDATE threads SET sent=0');
  assert.deepEqual(data(await call(sender, 'check_replies')), []);
  await scheduled({}, env);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM threads').get().n, 0);
  await Promise.all([sender, other, owner].map(c => c.close()));
});

test('inbox enforces its byte limit across streamed chunks', async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(32768));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  const request = new Request(url, { method: 'POST', body, duplex: 'half' });
  assert.equal((await handle(request, env, { user: 'alice' })).status, 413);
});

test('interrupted request bodies return a clean service error', async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.error(new Error('Interrupted transfer'));
    },
  });
  const request = new Request(url, { method: 'POST', body, duplex: 'half' });
  const response = await handle(request, env, { user: 'alice' });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'Inbox temporarily unavailable' });
});
