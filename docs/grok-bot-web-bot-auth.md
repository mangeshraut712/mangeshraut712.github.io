# Grok Bot discovery and Web Bot Auth

This note records how Grok Bot can find the public portfolio catalog and how a host can verify Grok Bot’s signed requests. Official allowlist values come from [Grok Bot shopping partner](https://grok.com/bot-shopping-partner).

## Public catalog

The Pages build writes a machine-readable catalog of published case studies and Field Notes:

- Portfolio path: [https://mangeshraut712.github.io/mangeshrautarchive/catalog.json](https://mangeshraut712.github.io/mangeshrautarchive/catalog.json)
- Agent maps: [llms.txt](https://mangeshraut712.github.io/mangeshrautarchive/llms.txt) and [llms-full.txt](https://mangeshraut712.github.io/mangeshrautarchive/llms-full.txt)
- Host-root copy: [https://mangeshraut712.github.io/llms.txt](https://mangeshraut712.github.io/llms.txt)

The catalog lists real public titles, descriptions, categories, and absolute URLs. It does not invent products, prices, or offers.

## Web Bot Auth values

Grok Bot signs requests with Web Bot Auth. The official identifiers are:

| Field             | Value                                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Signature-Agent` | `"https://cursorusercontent.com"`                                                                                                                          |
| Key directory     | [https://cursorusercontent.com/.well-known/http-message-signatures-directory](https://cursorusercontent.com/.well-known/http-message-signatures-directory) |

Verification follows RFC 9421 HTTP Message Signatures with Ed25519 keys from that directory:

1. Read `Signature-Agent`, `Signature-Input`, and `Signature`.
2. Confirm `Signature-Input` covers `"@authority"` and `"signature-agent"`.
3. Confirm the signature tag is `web-bot-auth`.
4. Check `created` and `expires` so the signature is inside its validity window.
5. Fetch the key directory, select the Ed25519 key named by `keyid`, and verify the signature.

A valid signature identifies the key holder. It does not by itself authorize checkout, contact, or other protected actions.

## This site’s current serving model

Static GitHub Pages already serves the public portfolio pages without bot challenges. Separate Cloudflare Workers for chat and contact keep their existing protections intact. This documentation does not change `robots.txt`, Worker authentication, or those request checks.
