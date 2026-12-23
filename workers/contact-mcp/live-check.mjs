/* global fetch, URLSearchParams, URL, console */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const root = 'https://portfolio-contact-mcp.mangeshraut712.workers.dev';
const resource = root + '/mcp';
const redirect_uri = 'http://127.0.0.1:45891/callback';
const metadata = await (await fetch(root + '/.well-known/oauth-authorization-server')).json();
assert.equal(metadata.issuer, root);
const registration = await fetch(root + '/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    client_name: 'Portfolio integration check',
    redirect_uris: [redirect_uri],
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  }),
});
assert.equal(registration.status, 201);
const { client_id } = await registration.json();
const sessions = [];
const send = (endpoint, body, headers = {}) =>
  fetch(root + endpoint, {
    method: 'POST',
    redirect: 'manual',
    headers,
    body: new URLSearchParams(body),
  });
const revoke = async token =>
  send('/token', { client_id, token, token_type_hint: 'refresh_token' });
async function connect(role) {
  const verifier = randomBytes(32).toString('base64url');
  const params = new URLSearchParams({
    client_id,
    resource,
    redirect_uri,
    response_type: 'code',
    scope: 'messages offline_access',
    state: randomBytes(16).toString('hex'),
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  const page = await fetch(root + '/authorize?' + params, { redirect: 'manual' });
  assert.equal(page.status, 200, 'consent page ' + page.status);
  const html = await page.text();
  const handle = html.match(/name="handle" value="([^"]+)"/)[1];
  const cookie = page.headers
    .getSetCookie()
    .map(c => c.split(';')[0])
    .join('; ');
  const approve = decision =>
    send('/authorize', { handle, decision }, { Cookie: cookie, Origin: root });
  if (role === 'owner') {
    assert.equal((await approve('owner')).status, 403);
    const code = html.match(/<code>([0-9a-f]{32})<\/code>/)[1];
    execFileSync('node', ['approve.js', code], { stdio: 'pipe' });
  }
  const response = await approve(role);
  assert.equal(response.status, 302, 'consent ' + response.status);
  const target = new URL(response.headers.get('location'));
  assert.equal(target.searchParams.get('state'), params.get('state'));
  if (role === 'deny') {
    assert.equal(target.searchParams.get('error'), 'access_denied');
    return;
  }
  const exchange = await send('/token', {
    client_id,
    resource,
    grant_type: 'authorization_code',
    redirect_uri,
    code: target.searchParams.get('code'),
    code_verifier: verifier,
  });
  assert.equal(exchange.status, 200, 'exchange ' + exchange.status);
  let token = await exchange.json();
  assert.ok(token.refresh_token);
  const refresh = await send('/token', {
    client_id,
    grant_type: 'refresh_token',
    resource,
    refresh_token: token.refresh_token,
  });
  assert.equal(refresh.status, 200, 'refresh ' + refresh.status);
  token = await refresh.json();
  const client = new Client({ name: 'portfolio-test', version: '1' });
  sessions.push({ client, token });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), {
      requestInit: { headers: { Authorization: 'Bearer ' + token.access_token } },
    })
  );
  const list = await client.listTools();
  console.log(
    role,
    list.tools.map(t => t.name)
  );
  assert.equal(list.tools.length, role === 'owner' ? 4 : 2);
  return async (name, args = {}) => {
    const res = await client.callTool({ name, arguments: args });
    assert.ok(!res.isError, name);
    return JSON.parse(res.content[0].text);
  };
}
try {
  await connect('deny');
  const sender = await connect('visitor');
  const other = await connect('visitor');
  const owner = await connect('owner');
  const subject = 'Portfolio integration check ' + randomBytes(8).toString('hex');
  const { id } = await sender('send_message', { subject, message: 'Synthetic delivery check' });
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(await other('check_replies', { id }), []);
  assert.ok((await owner('list_inbox')).some(row => row.id === id && row.subject === subject));
  await owner('reply_to_message', { id, reply: 'Verified' });
  assert.equal((await sender('check_replies', { id }))[0].reply, 'Verified');
  assert.deepEqual(await other('check_replies', { id }), []);
  console.log('Delivered, answered and isolated');
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'execute',
      'INBOX',
      '--remote',
      '--command',
      `DELETE FROM threads WHERE id='${id}' AND subject='${subject}'`,
    ],
    { stdio: 'pipe' }
  );
  assert.deepEqual(await sender('check_replies', { id }), []);
  console.log('Test record removed');
} finally {
  for (const { client, token } of sessions) {
    await client.close();
    const res = await revoke(token.refresh_token);
    console.log('Revocation', res.status);
  }
}
