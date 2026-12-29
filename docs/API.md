# AssistMe API (FastAPI)

Backend for the portfolio chatbot, monitoring probes, GitHub proxy, media helpers, and third-party integrations. Entry point: `api/index.py` (Vercel serverless). Local dev: `npm run dev:backend` → `http://127.0.0.1:8001`.

## Runtime

| Item         | Value                                                                                         |
| ------------ | --------------------------------------------------------------------------------------------- |
| Framework    | FastAPI, Pydantic v2 (versions in `requirements.txt` and `pyproject.toml`)                    |
| LLM proxy    | OpenRouter (`api/model_router.py`, `api/routes/chat.py`)                                      |
| Offline mode | When `OPENROUTER_API_KEY` is unset, chat returns canned portfolio answers                     |
| Docs         | `/api/docs`, `/api/redoc`, `/api/openapi.json` (non-production or `ENABLE_PUBLIC_API_DOCS=1`) |
| WebMCP       | Browser-side agentic tools in `src/js/modules/agentic-actions.js` (not HTTP routes)           |

## Route modules

Routers are mounted in `api/index.py`:

| Module               | Prefix / paths                                                                                          | Purpose                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `chat.py`            | `POST /api/chat`, `GET /api/chat/health`, `GET /api/models`, conversation CRUD                          | Streaming AssistMe chat via OpenRouter; session memory                         |
| `general.py`         | `GET /api`, `GET /api/health`, `GET /api/status`, `POST /api/contact`, `POST /api/newsletter/subscribe` | App status and contact forms                                                   |
| `github.py`          | `GET /api/github/proxy`, `GET /api/github/repos/public`, profile/repos                                  | GitHub API proxy for projects showcase                                         |
| `media.py`           | `GET /api/music/artwork`, `/api/music/recent`, `/api/posters/*`                                         | Last.fm artwork, movie/book poster helpers                                     |
| `monitor.py`         | `/api/monitor/*`, `/monitor/*`                                                                          | System monitor metrics, events, engineering telemetry, CSP reports, web vitals |
| `analytics.py`       | `GET/POST /api/analytics/*`                                                                             | Lightweight view/reach tracking                                                |
| `personalization.py` | `/api/memory/*`, `/api/personalization/*`                                                               | Chat memory stats, preferences export/delete, greeting                         |
| `integrations.py`    | `/api/integrations/*`, OAuth connect/callback, health sync                                              | WHOOP, Withings, Google Calendar via Supabase token store                      |
| `realtime.py`        | `GET /api/realtime/health`, `GET /api/realtime/session`, `WebSocket /api/realtime/ws`                   | Realtime voice session and server-side WebSocket proxy                         |
| `tts.py`             | `GET/POST /api/tts/*`                                                                                   | Text-to-speech synthesis                                                       |
| `vector_search.py`   | `POST /api/vector-search`                                                                               | Vector search                                                                  |
| `ingest_url.py`      | `POST /api/ingest-url`                                                                                  | URL ingestion                                                                  |

Many monitor and GitHub paths are duplicated with and without the `/api` prefix for legacy clients.

## Portfolio reach

The open Reach panel requests `GET /api/analytics/reach?minutes=1`. When fresh GA4 data is available, `insights.active_users_per_minute` contains 15 counts ordered from 14 minutes ago through the current minute. The optional report has a one-second timeout. The panel keeps aggregate data available if the report fails and shows an unavailable state for missing minute data. The regular homepage request skips this report.

## Chat flow

1. Frontend chat modules POST to the configured API base with message history and optional tool results. GitHub Pages uses the Worker; local development proxies `/api/*` to FastAPI.
2. `chat.py` builds a system prompt from `api/site_knowledge.py` + `api/config.py` portfolio facts.
3. When configured, the backend consumes OpenRouter provider streams and returns newline-delimited JSON (`application/x-ndjson`) to the browser; otherwise local intelligence fallback runs.
4. Browser-side actions and WebMCP tools are implemented in `agentic-actions.js`. Compatible browser agents can call the registered tools, including read-only blog search and case-study inspection; the chatbot also has its own local action handling.

WebMCP remains an experimental browser feature. The site uses `document.modelContext` when present and falls back to the earlier `navigator.modelContext` integration. See the [WebMCP proposal](https://github.com/webmachinelearning/webmcp) and [Chrome's WebMCP guide](https://developer.chrome.com/docs/ai/webmcp) for current availability.

## Integrations (OAuth)

Provider logic lives under `api/integrations/`:

- **WHOOP** — recovery/sleep summaries
- **Withings** — body composition measures
- **Google Calendar** — availability / watch sync

The active Cloudflare Worker also exposes:

- `GET /api/tts/health` reports hosted speech availability, voice IDs and the character limit.
- `POST /api/tts` accepts reply text and a supported voice. It returns MP3 audio with caching disabled. The Worker uses the AI binding and [Deepgram Aura](https://developers.cloudflare.com/workers-ai/models/aura-1/) on [Workers Free](https://developers.cloudflare.com/workers-ai/platform/pricing/). Keep this account on Workers Free for the hard daily limit. Before upgrading, disable the binding or configure a separate spending limit. Device speech covers longer replies, exhausted quota, playback errors and deployments without this binding. The FastAPI compatibility routes keep paid OpenRouter speech disabled.

- `GET /api/calendar/availability` — sanitized 30-minute free slots only.
- `POST /api/calendar/book` — signed-slot booking with conflict recheck, Calendar invitation email, Google Meet, and owner reminders.
- `GET /api/integrations/google-calendar/connect` and `GET /api/calendar/callback/google` — protected owner OAuth on the permanent Worker callback.

Google access uses only `calendar.events.owned` and `calendar.freebusy`; Gmail mailbox access is not requested. OAuth tokens remain encrypted in Supabase, while booking audit rows are RLS-protected and service-role-only.

After a confirmed booking, the browser can generate one RFC 5545 `.ics` event locally for Apple Calendar or Outlook. This fallback does not contact Apple or Microsoft and does not require another OAuth grant.

Connect flows use `api/integrations/oauth_state.py` and optional `INTEGRATION_ADMIN_TOKEN` for admin-only sync endpoints.

## Edge Microservices (Cloudflare Workers)

The production architecture operates two dedicated Cloudflare Workers deployed to edge isolates:

### 1. AssistMe Chat & Proxy Worker (`workers/assistme-chat/`)

- `POST /api/chat` — Streaming multimodal inference gateway with OpenRouter provider routing, attachment ingestion (images, audio, video, PDF, text), and NDJSON output formatting. When `ZAI_API_KEY` is configured, text requests try Z.AI Coding Plan `glm-5.4` first and fall back to OpenRouter free models.
- `GET /api/chat/health` — Edge chat availability and provider telemetry, including whether Z.AI is configured. The response never includes API keys.
- `GET /api/github/proxy` — Paginated and rate-limit-aware proxy for GitHub repository and activity data.
- `GET /api/calendar/availability` — Sanitized 30-minute meeting slots without exposing private event details.
- `POST /api/calendar/book` — Cryptographically signed booking with Google Meet generation and Supabase audit logs.

### 2. Portfolio Status & Uptime Worker (`workers/portfolio-status/`)

- `GET /api/status/history` — Read-only 90-day time-series uptime observations, daily health aggregates, and incident records from Cloudflare D1 (SQLite).
- `GET /api/status/probes` — Real-time probe results across the 6 monitored production endpoints (GitHub Pages, Edge Chat, FastAPI, GitHub API, DNS, and Assets).
- **Scheduled Cron Trigger** (`*/5 * * * *`) — Autonomous 5-minute collector that probes endpoints, detects failures, evaluates 2-consecutive-failure incident confirmation, and writes idempotent telemetry to D1.

## Environment

See `.env.example`. Minimum for real LLM responses:

- `OPENROUTER_API_KEY`
- Optional: `OPENROUTER_MODEL`, `OPENROUTER_SITE_URL`
- Optional Worker secret: `ZAI_API_KEY` for Z.AI Coding Plan `glm-5.4`

Integration keys (Supabase, WHOOP, Withings, Google) are optional for local dev.

## Tests

```bash
npm run test:api   # pytest tests in tests/api/
```

## Deploy notes

- **GitHub Pages** ships static `dist/`; browser API calls use the Cloudflare Worker. The Worker persists newsletter and contact submissions in RLS-protected Supabase tables with server-only service-role credentials.
- **Cloudflare Worker** (`workers/assistme-chat/`) is the primary active edge API for GitHub Pages, proxying OpenRouter LLM requests, caching catalog probes, and serving `/api/github/profile`.
- **Vercel** publishes the static site through `vercel.json` and the Build Output API. Both public sites call the Cloudflare Worker directly. FastAPI remains available locally on port 8001.

## Persistent status API

The independent `portfolio-status` Cloudflare Worker exposes read-only `/api/history`, `/api/incidents?before=<cursor>`, and `/health` at `https://portfolio-status.mangeshraut712.workers.dev`. It stores real five-minute HTTP probes in D1, with 90-day daily totals and persistent confirmed incidents. History includes sampled uptime, separate coverage, active incidents, and a cursor for older records. Storage failure returns HTTP 503, never a fabricated empty healthy history. See the [measurement and operations guide](qa/durable-monitor-2026-11-09.md).
