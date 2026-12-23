/* global URL, Response, crypto, TextEncoder */
import { OAuthProvider, AuthorizationError } from '@cloudflare/workers-oauth-provider';
import { handle, scheduled } from './inbox.js';

const origin = 'https://portfolio-contact-mcp.mangeshraut712.workers.dev';
const escape = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
async function challenge(handle) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(handle));
  return Array.from(new Uint8Array(digest).slice(0, 16), b => b.toString(16).padStart(2, '0')).join(
    ''
  );
}
async function authorize(req, env) {
  const oauth = env.OAUTH_PROVIDER;
  if (req.method === 'GET') {
    const auth = await oauth.parseAuthRequest(req);
    const details = await oauth.describeConsent(auth);
    const { headers, handle } = await oauth.beginConsent(auth);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    const code = await challenge(handle);
    return new Response(
      `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect to Mangesh Raut</title>
<main><h1>Message Mangesh Raut</h1>
<p><strong>${escape(details.clientName)}</strong> wants to connect. ${details.clientDomain ? 'Publisher ' + escape(details.clientDomain) : 'The app supplied its own name.'}</p>
<p>Access goes to <strong>${escape(details.redirectHost)}</strong>. ${details.redirectIsLoopback ? 'This app runs on your computer. Only continue if you started it.' : ''}</p>
<p>Allow this app to send messages and check replies for this connection. Messages expire after 30 days. Reconnecting creates a separate mailbox. The app can refresh access for up to 30 days.</p>
<form method="post" action="/authorize"><input type="hidden" name="handle" value="${escape(handle)}">
<button name="decision" value="visitor">Allow messages</button> <button name="decision" value="deny">Cancel</button>
<details><summary>Portfolio owner only</summary>
<p>Approve this request from your Cloudflare account first. Owner access lets this app read and answer all incoming messages. Only approve a connection you just started.</p>
<code>${code}</code><p><button name="decision" value="owner">Connect as owner</button></p>
</details></form></main></html>`,
      { headers }
    );
  }
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const form = await req.formData();
  const handle = String(form.get('handle'));
  const decision = form.get('decision');
  if (!['owner', 'visitor'].includes(decision)) {
    const denied = await oauth.denyConsent(req, handle);
    return new Response(null, { status: 302, headers: denied.headers });
  }
  const owner = decision === 'owner';
  if (owner) {
    const row = await env.INBOX.prepare(
      'DELETE FROM owner_approvals WHERE challenge=? AND expires>unixepoch() RETURNING challenge'
    )
      .bind(await challenge(handle))
      .first();
    if (!row)
      return new Response(
        'Owner approval missing or expired. Go back and approve this connection first.',
        { status: 403 }
      );
  }
  const approved = await oauth.approveConsent(req, handle, {
    scope: ['messages', 'offline_access'],
  });
  const user = crypto.randomUUID();
  const { redirectTo } = await oauth.completeAuthorization({
    request: approved.request,
    userId: user,
    scope: approved.request.scope,
    metadata: {},
    props: { user, owner },
  });
  approved.headers.set('Location', redirectTo);
  return new Response(null, { status: 302, headers: approved.headers });
}

const provider = new OAuthProvider({
  apiRoute: '/mcp',
  apiHandler: {
    fetch(req, env, ctx) {
      if (!ctx.auth.scope.includes('messages')) return new Response(null, { status: 403 });
      return handle(req, env, ctx.props);
    },
  },
  defaultHandler: {
    async fetch(req, env) {
      const path = new URL(req.url).pathname;
      if (path === '/')
        return new Response(
          'Mangesh Raut | Private messages via MCP\nConnect with ' + origin + '/mcp'
        );
      if (path !== '/authorize') return new Response(null, { status: 404 });
      try {
        return await authorize(req, env);
      } catch (error) {
        if (error instanceof AuthorizationError)
          return new Response('Invalid or expired connection. Start again from the app.', {
            status: 400,
          });
        throw error;
      }
    },
  },
  authorizeEndpoint: '/authorize',
  tokenEndpoint: '/token',
  clientRegistrationEndpoint: '/register',
  scopesSupported: ['messages', 'offline_access'],
  requiredScopes: ['messages'],
  resourceMetadata: { resource: origin + '/mcp', authorization_servers: [origin] },
  accessTokenTTL: 3600,
  refreshTokenTTL: 2592000,
  clientIdMetadataDocumentEnabled: true,
});
export default {
  fetch(req, env, ctx) {
    const browser = req.headers.get('Origin');
    if (
      new URL(req.url).pathname === '/mcp' &&
      browser &&
      ![origin, 'https://chatgpt.com', 'https://claude.ai'].includes(browser)
    )
      return new Response(null, { status: 403 });
    return provider.fetch(req, env, ctx);
  },
  scheduled,
};
