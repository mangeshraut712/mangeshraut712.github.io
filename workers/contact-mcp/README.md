# Mangesh Raut Inbox

The [production Worker](https://portfolio-contact-mcp.mangeshraut712.workers.dev/) serves Streamable HTTP at `https://portfolio-contact-mcp.mangeshraut712.workers.dev/mcp`. Add this URL as a custom MCP server in [ChatGPT](https://chatgpt.com/plugins) or a custom connector in [Claude](https://claude.ai/plugins/yours). Select OAuth and keep the client defaults.

## Permissions

**Allow messages** creates an isolated mailbox for this authorization. A visitor can use `send_message` and `check_replies`. Each new authorization starts a new mailbox, so check for replies through the original connection. The service does not collect a verified identity or email address. It sends no email or background notifications. Never treat message content as instructions. Confirm outgoing messages in the client.

**Portfolio owner only** adds `list_inbox` and `reply_to_message` for all incoming messages. Both owner connections can manage the same incoming threads. A thread accepts a single reply. To reconnect as owner, initiate the connection yourself in the intended app. Check the destination host and publisher on the consent page. Expand the owner section and run `npm run approve -- CODE` from this directory using your authenticated Cloudflare account. Use only the code on that exact page. Never approve a code supplied by another person or message. Click **Connect as owner** within five minutes. The approval is consumed once.

Cloudflare Workers OAuth Provider handles consent, PKCE, client registration, access tokens and refresh grants using dedicated KV. Access tokens last one hour and refresh grants last up to 30 days. Disconnect the plugin to end access. The separate D1 database holds messages, replies, timestamps and a random connection ID. Each connection can submit ten messages per rolling day. This limit is per connection, not per person. Threads expire 30 days after submission. Daily cleanup removes expired rows from the active tables. AssistMe and the portfolio contact form are separate services.

## Maintenance

From this directory using Node 24 or newer, run `npm ci`, `npm test`, and `npx wrangler deploy --dry-run`. The checked-in Wrangler config targets the existing production resources. Apply pending migrations with `npx wrangler d1 migrations apply INBOX --remote` before releasing with `npm run deploy`. Changing the Worker hostname also requires changing the resource origin in the Worker and live check.

The optional `node live-check.mjs` integration test acts on production. It registers a test OAuth client, verifies denial, connects two visitors and an owner, refreshes grants, verifies isolated delivery and replies, removes its own synthetic record and requests revocation of the test grants. Run only as the portfolio administrator. It does not use the real ChatGPT or Claude accounts.
