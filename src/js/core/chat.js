import { answerLocalUtility } from '../chatbot/local-tools.js';
import { api } from './config.js';
import { agenticActions } from '../modules/agentic-actions.js';
import { EDGE_API_BASE } from '../utils/api-host.js';
import { MAX_CHAT_HISTORY, MAX_CHAT_INPUT_LENGTH } from '../chatbot/constants.js';
import {
  getOrCreateSessionId,
  readChatSettings,
  loadConversation,
  saveConversation,
  clearSessionMemory,
} from '../chatbot/session-memory.js';

// ============================================================================
// API CONFIGURATION - Unified Backend Strategy
// ============================================================================
// Local / Vercel custom domain → FastAPI. GitHub Pages → Cloudflare Worker edge.
// ============================================================================

let API_BASE = '';
/** Ordered API origins to try (edge worker → Vercel). Mutated when a host is 402/down. */
let API_BASE_CANDIDATES = [];

// Primary Backend: custom domain (OpenRouter key configured on Vercel)
const VERCEL_BACKEND = 'https://mangeshraut.pro';
/** Cloudflare edge API when Vercel is DEPLOYMENT_DISABLED (GitHub Pages). */
const EDGE_BACKEND = EDGE_API_BASE;
const PRIMARY_CUSTOM_DOMAIN = 'mangeshraut.pro';
const MAX_SERVER_MESSAGE_LENGTH = MAX_CHAT_INPUT_LENGTH;

// Keep preferences out of the transcript and never truncate the visitor's question.
function withReplyPreferences(question) {
  try {
    const { response_length, technical_level, communication_style } = readChatSettings();
    const style = [
      ['concise', 'detailed'].includes(response_length) && response_length,
      ['beginner', 'expert'].includes(technical_level) && technical_level + ' level',
      ['casual', 'formal'].includes(communication_style) && communication_style,
    ].filter(Boolean);
    if (!style.length) return question;
    const prompt = question + '\n\nPreferred reply style is ' + style.join(', ') + '.';
    return prompt.length <= MAX_SERVER_MESSAGE_LENGTH ? prompt : question;
  } catch {
    return question;
  }
}

const MAX_SERVER_HISTORY_MESSAGES = MAX_CHAT_HISTORY;
/** Align with server OpenRouter stream budget (api chat uses ~60s); leave headroom. */
const SERVER_STREAM_TIMEOUT_MS = 90_000;

/** True only for static mirrors without a same-origin API (not custom domains / Vercel). */
export function isStaticMirrorHost(hostname = '') {
  const host = String(hostname || '').toLowerCase();
  return host.includes('github.io');
}

/** Whether AssistMe may call the FastAPI backend for this host + API base. */
export function canEnableServerAI({ hostname = '', apiBase = '', online = true } = {}) {
  if (online === false) return false;
  const host = String(hostname || '').toLowerCase();
  const base = String(apiBase || '').trim();

  if (isLoopbackHostname(host)) return true;
  if (
    host.endsWith('.vercel.app') ||
    host === PRIMARY_CUSTOM_DOMAIN ||
    host.endsWith('.mangeshraut.pro')
  ) {
    return true;
  }
  // Static mirror must have an absolute HTTPS API origin
  if (isStaticMirrorHost(host)) {
    return /^https:\/\//i.test(base);
  }
  // Explicit absolute API base on other hosts
  if (/^https:\/\//i.test(base)) return true;
  // Same-origin empty base on HTTPS production hosts with API (apex already handled)
  if (!base && typeof window !== 'undefined' && window.location?.protocol === 'https:') {
    return host === PRIMARY_CUSTOM_DOMAIN || host.endsWith('.vercel.app');
  }
  return false;
}

function stripUnsafeControlCharacters(value) {
  return Array.from(value)
    .filter(char => {
      const code = char.charCodeAt(0);
      return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127);
    })
    .join('');
}

function isLoopbackHostname(hostname = '') {
  return ['localhost', '127.0.0.1', '0.0.0.0'].includes(hostname);
}

function normalizeApiBase(rawValue) {
  if (!rawValue) return '';

  try {
    const parsed = new URL(
      String(rawValue).trim(),
      typeof window !== 'undefined' ? window.location.origin : undefined
    );

    if (
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      parsed.protocol === 'http:' &&
      !isLoopbackHostname(parsed.hostname)
    ) {
      parsed.protocol = 'https:';
    }

    return parsed.origin === window?.location?.origin ? '' : parsed.origin;
  } catch {
    return '';
  }
}

if (typeof window !== 'undefined') {
  const cfg = window.APP_CONFIG || {};
  const hostname = window.location.hostname || '';
  const candidates = Array.isArray(cfg.apiBaseCandidates)
    ? cfg.apiBaseCandidates.map(normalizeApiBase).filter(Boolean)
    : [];
  if (cfg.apiBaseUrl) {
    const primary = normalizeApiBase(cfg.apiBaseUrl);
    if (primary) candidates.unshift(primary);
  }

  // GitHub Pages: Cloudflare edge ONLY — never fall back to disabled Vercel/pro.
  if (isStaticMirrorHost(hostname)) {
    const edgeOnly = [];
    for (const c of [EDGE_BACKEND, ...candidates]) {
      if (!c) continue;
      if (/mangeshraut\.pro|vercel\.app/i.test(c)) continue;
      if (c.includes('workers.dev') || c === EDGE_BACKEND) edgeOnly.push(c);
    }
    API_BASE_CANDIDATES = [...new Set(edgeOnly.length ? edgeOnly : [EDGE_BACKEND])];
    API_BASE = API_BASE_CANDIDATES[0];
  } else if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0') {
    // ALWAYS use relative paths for localhost to hit the proxy
    API_BASE = '';
    API_BASE_CANDIDATES = [''];
  } else if (cfg.apiBaseUrl) {
    API_BASE_CANDIDATES = [...new Set(candidates.filter(Boolean))];
    API_BASE = normalizeApiBase(cfg.apiBaseUrl);
  } else if (hostname.includes('run.app')) {
    API_BASE = '';
  } else if (hostname.includes('vercel.app') || hostname === PRIMARY_CUSTOM_DOMAIN) {
    API_BASE = '';
  } else {
    API_BASE = API_BASE_CANDIDATES[0] || EDGE_BACKEND;
    if (!API_BASE_CANDIDATES.length) {
      API_BASE_CANDIDATES = [EDGE_BACKEND, VERCEL_BACKEND];
    }
    API_BASE_CANDIDATES = [...new Set(candidates.filter(Boolean))];
  }
  if (API_BASE && !API_BASE_CANDIDATES.includes(API_BASE)) {
    API_BASE_CANDIDATES.unshift(API_BASE);
  }
  if (isStaticMirrorHost(hostname) && !API_BASE_CANDIDATES.includes(EDGE_BACKEND)) {
    API_BASE_CANDIDATES.unshift(EDGE_BACKEND);
  }
}

export function buildApiUrl(path) {
  if (!API_BASE) {
    return path;
  }
  if (path.startsWith('http://') || path.startsWith('https://')) {
    if (
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      path.startsWith('http://')
    ) {
      try {
        const parsed = new URL(path);
        if (!isLoopbackHostname(parsed.hostname)) {
          parsed.protocol = 'https:';
          return parsed.toString();
        }
      } catch {
        return path;
      }
    }
    return path;
  }
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

const SOURCE_KEY_ALIASES = {
  assistme: 'assistme',
  'assistme server': 'assistme',
  'assistme client': 'assistme',
  'assistme portfolio': 'assistme-portfolio',
  'assistme chat': 'assistme',
  'assistme math': 'assistme-math',
  'assistme code': 'assistme-code',
  'assistme general': 'assistme',
  'assistme utility': 'assistme-utility',
  portfolio: 'assistme-portfolio',
  math: 'assistme-math',
  code: 'assistme-code',
  openrouter: 'openrouter',
  'open router': 'openrouter',
  'local cache': 'assistme',
  cached: 'assistme',
};

const SOURCE_LABELS = {
  assistme: 'AssistMe Portfolio',
  'assistme-portfolio': 'AssistMe Portfolio',
  'assistme-math': 'AssistMe Math Engine',
  'assistme-code': 'AssistMe Code Engine',
  'assistme-utility': 'AssistMe Utility',
  'assistme-general': 'AssistMe',
  openrouter: 'OpenRouter AI',
};

// Intelligent Chat Assistant with Integrated AI
class IntelligentAssistant {
  constructor(_options = {}) {
    this.cache = null;
    this.isReadyState = false;
    this.defaultGreetings = [
      "Hello! I'm AssistMe, Mangesh's AI portfolio assistant. I can walk you through his projects, experience, and technical skills. How can I help you today?",
    ];
    this.processing = false;
    this.history = [];
    this.conversation = loadConversation(MAX_CHAT_HISTORY);
    this.sessionId = getOrCreateSessionId();

    // Determine if we can use server AI services
    this.canUseServerAI = !!api.baseUrl;
    if (typeof window !== 'undefined') {
      const hostname = window.location.hostname;
      this.canUseServerAI =
        this.canUseServerAI ||
        hostname.endsWith('.vercel.app') ||
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname.endsWith('mangeshraut.pro') ||
        (hostname.includes('github.io') && api.baseUrl);
    }
  }

  async initialize(_options = {}) {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;

    if (
      canEnableServerAI({
        hostname,
        apiBase: API_BASE,
        online,
      })
    ) {
      this.canUseServerAI = true;
      this.isReadyState = true;
      return true;
    }

    // Static mirror without API base → offline / local-only AssistMe
    if (isStaticMirrorHost(hostname) || !online) {
      this.canUseServerAI = false;
      this.isReadyState = true;
      return false;
    }

    // Same-origin / unknown host: health-check then optimistic enable
    try {
      const tryEndpoint = async (path, timeoutMs) => {
        const res = await fetch(buildApiUrl(path), {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        return res.ok;
      };

      const healthy =
        (await tryEndpoint('/api/chat/health', 15000).catch(() => false)) ||
        (await tryEndpoint('/api/health', 15000).catch(() => false)) ||
        (await tryEndpoint('/api/status', 15000).catch(() => false));

      this.canUseServerAI = true;
      this.isReadyState = true;
      if (!healthy) {
        console.warn('⚠️ Server connectivity test failed - will try API calls anyway');
      }
      return true;
    } catch (error) {
      console.warn('Server initialization failed - enabling optimistic mode:', error.message);
      this.canUseServerAI = true;
      this.isReadyState = true;
      return true;
    }
  }

  isReady() {
    return this.isReadyState;
  }

  /**
   * Main method to ask questions
   */
  async ask(question, options = {}) {
    if (!question || typeof question !== 'string') {
      throw new Error('Question must be a valid string');
    }

    if (this.processing) {
      return this.handleConcurrency(options);
    }

    this.processing = true;
    const ephemeral = Boolean(options.ephemeral);
    const regenerate = Boolean(options.regenerate);

    try {
      // Add to history
      if (!ephemeral) {
        this.history.push({ question, timestamp: Date.now() });
      }
      const trimmed = question.trim();
      if (regenerate) {
        // Drop prior assistant turn so the model regenerates cleanly
        if (this.conversation.at(-1)?.role === 'assistant') {
          this.conversation.pop();
          saveConversation(this.conversation, MAX_CHAT_HISTORY);
        }
      } else if (!ephemeral) {
        this._pushConversation('user', trimmed);
      }

      // 🎯 NEW: Check for agentic actions first (skip when regenerating / ephemeral tools)
      const startTime = Date.now();
      const hasAttachments = options.attachments?.length || options.images?.length;
      const local = hasAttachments ? null : answerLocalUtility(trimmed);
      const actionResult =
        ephemeral || regenerate || options.repeat || hasAttachments || local
          ? { actionDetected: false }
          : await agenticActions.detectAndExecute(trimmed);

      if (actionResult.actionDetected) {
        const processingTime = Date.now() - startTime;

        // Create response with action result and consistent metadata
        const response = {
          answer: actionResult.message,
          type: 'action',
          confidence: 1.0,
          source: 'agentic-action',
          sourceLabel: 'Agentic AI',
          model: 'Action Handler',
          action: actionResult.actionName,
          actionResult: actionResult.result,
          processingTime: processingTime,
          runtime: `${processingTime}ms`,
          providers: ['Agentic AI'],
          category: 'Action',
          charCount: actionResult.message.length,
          safetyScore: 1.0,
          timestamp: Date.now(),
        };

        // Add response to history
        if (!ephemeral && this.history.length) {
          this.history[this.history.length - 1].response = response;
          this.history[this.history.length - 1].processingTime = processingTime;
        }

        if (!ephemeral) {
          this._pushConversation('assistant', actionResult.message);
        }

        return response;
      }

      // Process the query normally if no action detected
      const response = local || (await this.processQuery(trimmed, options));

      // Add response to history
      if (!ephemeral && this.history.length) {
        this.history[this.history.length - 1].response = response;
        this.history[this.history.length - 1].processingTime =
          Date.now() - this.history[this.history.length - 1].timestamp;
      }

      const answerText = this._extractAnswerText(response);
      if (answerText && !ephemeral) {
        this._pushConversation('assistant', answerText);
      }

      return response;
    } catch (error) {
      // User cancelled stream — do not inject offline answer into conversation history
      if (
        error?.name === 'AbortError' ||
        error?.code === 'ABORT_ERR' ||
        error?.code === 'STREAM_INTERRUPTED' ||
        error?.code === 'RATE_LIMITED' ||
        (typeof DOMException !== 'undefined' &&
          error instanceof DOMException &&
          error.name === 'AbortError')
      ) {
        // Drop the user turn that never got a real assistant reply (normal asks only)
        if (
          !ephemeral &&
          !regenerate &&
          this.conversation.length &&
          this.conversation[this.conversation.length - 1]?.role === 'user'
        ) {
          this.conversation.pop();
          this.history.pop();
          saveConversation(this.conversation, MAX_CHAT_HISTORY);
        }
        throw error;
      }
      console.error('Error processing query:', error);
      const fallback = this.handleError(question, error);
      const fallbackText = this._extractAnswerText(fallback);
      if (fallbackText && !ephemeral) {
        this._pushConversation('assistant', fallbackText);
      }
      return fallback;
    } finally {
      this.processing = false;
    }
  }

  async processQuery(query, options = {}) {
    const trimmed = query.trim();
    const responses = [];

    if (!this.isReady()) {
      try {
        await this.initialize();
      } catch (error) {
        console.warn('Assistant initialization failed before processing:', error);
      }
    }

    const serverRaw = await this.callApi(trimmed, options);
    const serverResponse = this.normalizeResponse(serverRaw, 'AssistMe Server');
    if (serverResponse) {
      responses.push(serverResponse);
      if (this.isMeaningfulResponse(serverResponse)) {
        return serverResponse;
      }
    }

    if (options.attachments?.length || options.images?.length) {
      return {
        answer:
          'I could not process that attachment right now. Try again when the live AI service is available.',
        model: 'Local Portfolio KB',
        source: 'Local Intelligence',
      };
    }
    const clientRaw = await this.callClientService(trimmed);
    const clientResponse = this.normalizeResponse(clientRaw, 'AssistMe');
    if (clientResponse) {
      responses.push(clientResponse);
    }

    const best = this.chooseBestResponse(responses);
    if (best && this.isMeaningfulResponse(best)) {
      return best;
    }

    return this.basicQueryProcessing(trimmed);
  }

  async callApi(query, options = {}) {
    const safeQuery = this._sanitizeMessageForServer(query);
    if (!safeQuery) return null;

    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    const canCallServerAPI =
      this.canUseServerAI || canEnableServerAI({ hostname, apiBase: API_BASE, online });

    if (!canCallServerAPI) {
      return null;
    }

    if (!online) {
      return null;
    }

    try {
      const apiUrl = buildApiUrl('/api/chat');

      // Prefer NDJSON streaming even without an onChunk callback. Free-router
      // non-stream responses occasionally return junk safety classifiers.
      const wantsLiveChunks = typeof options.onChunk === 'function';
      const forceJson = options.stream === false;
      const isStreaming = !forceJson;
      const onChunk = wantsLiveChunks ? options.onChunk : null;
      const externalSignal = options.signal;
      const timeoutSignal = AbortSignal.timeout(SERVER_STREAM_TIMEOUT_MS);
      const signal =
        externalSignal && typeof AbortSignal.any === 'function'
          ? AbortSignal.any([externalSignal, timeoutSignal])
          : externalSignal || timeoutSignal;

      const requestPayload = {
        message: options.ephemeral ? safeQuery : withReplyPreferences(safeQuery),
        messages: this._getConversationForServer({ excludeTrailingUser: true }),
        context: options.context || {},
        session_id: options.session_id || this.sessionId || getOrCreateSessionId(),
        stream: isStreaming,
      };
      if (options.model) {
        requestPayload.model = options.model;
      }
      if (Array.isArray(options.attachments) && options.attachments.length) {
        requestPayload.attachments = options.attachments.slice(0, 2);
      }
      if (Array.isArray(options.images) && options.images.length) {
        requestPayload.images = options.images.slice(0, 2);
      }

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: isStreaming ? 'application/x-ndjson' : 'application/json',
          Origin: window.location.origin,
        },
        body: JSON.stringify(requestPayload),
        signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'No error details');
        console.error(`❌ Server error ${response.status}: ${errorText}`);

        if (response.status === 429) {
          let retryAfter = Number(response.headers.get('Retry-After')) || 60;
          let message =
            'You have sent too many requests. Please wait a moment before trying again.';
          try {
            const payload = JSON.parse(errorText);
            const nested = payload?.error?.message?.error || payload?.error;
            if (typeof nested?.message === 'string') {
              message = nested.message;
            }
            if (nested?.retryAfter) {
              retryAfter = Number(nested.retryAfter) || retryAfter;
            }
          } catch {
            // Keep default rate-limit messaging when the body is not JSON.
          }
          const rateError = new Error(message);
          rateError.code = 'RATE_LIMITED';
          rateError.retryAfter = retryAfter;
          throw rateError;
        }

        // Vercel DEPLOYMENT_DISABLED / account 402, gateway HTML, or OpenRouter unpaid —
        // drop to offline portfolio answers instead of a hard failure in the UI.
        if (
          response.status === 402 ||
          response.status === 503 ||
          /DEPLOYMENT_DISABLED|Payment required|Application not found/i.test(errorText)
        ) {
          this.markServerUnavailable();
          return null;
        }

        throw new Error(`Server responded with ${response.status}: ${response.statusText}`);
      }

      // Non-JSON success bodies (e.g. plain-text Vercel errors with 200 edge cases)
      const contentType = response.headers.get('content-type') || '';
      if (
        !contentType.includes('json') &&
        !contentType.includes('ndjson') &&
        !contentType.includes('text/event-stream')
      ) {
        const peek = await response
          .clone()
          .text()
          .catch(() => '');
        if (/DEPLOYMENT_DISABLED|Payment required/i.test(peek)) {
          this.markServerUnavailable();
          return null;
        }
      }

      // An endpoint can return one complete JSON reply even when we requested NDJSON.
      if (isStreaming && !/^application\/json(?:;|$)/i.test(contentType)) {
        const stream = response.body;
        const decoder = new TextDecoder();
        let fullText = '';
        let metadata = {};
        let completed = false;
        let buffer = '';

        const cleanPayloadText = raw => {
          let s = String(raw || '').trim();
          if (s.startsWith('data:')) {
            s = s.replace(/^data:\s*/, '');
          }
          // Strip literal escaped newlines/carriage returns that can appear in stream framing
          return s.replace(/^(?:\\[nr]\s*)+/, '').trim();
        };

        const parseStreamPayloads = text => {
          const payloads = [];
          let remaining = cleanPayloadText(text);
          if (!remaining || remaining === '[DONE]') return payloads;

          while (remaining.length > 0) {
            try {
              payloads.push(JSON.parse(remaining));
              break;
            } catch (err) {
              const match = err?.message?.match(/position (\d+)/);
              if (match) {
                const pos = parseInt(match[1], 10);
                if (pos > 0 && pos < remaining.length) {
                  try {
                    const firstPart = cleanPayloadText(remaining.slice(0, pos));
                    if (firstPart) {
                      payloads.push(JSON.parse(firstPart));
                    }
                    remaining = cleanPayloadText(remaining.slice(pos));
                    continue;
                  } catch {
                    // Fall through
                  }
                }
              }
              if (remaining.length > 0 && remaining !== '[DONE]') {
                console.warn('Error parsing stream chunk:', err?.message || err);
              }
              break;
            }
          }
          return payloads;
        };

        const processChunk = chunk => {
          buffer += decoder.decode(chunk, { stream: true });
          const lines = buffer.split('\n');
          buffer = buffer.endsWith('\n') ? '' : lines.pop();

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            const items = parseStreamPayloads(trimmed);
            for (const data of items) {
              if (data.type === 'reset') {
                completed = false;
                metadata = {};
                fullText = '';
                options.onReset?.();
                continue;
              }
              if (data.type === 'typing' || data.type === 'status') {
                continue;
              }
              // Handle chunk data (backend sends {type: "chunk", content: "..."})
              if (data.type === 'chunk' && data.content) {
                fullText += data.content;
                onChunk?.(data.content);
              }
              // Legacy format support
              else if (data.chunk) {
                fullText += data.chunk;
                onChunk?.(data.chunk);
              }
              // Handle errors
              else if (data.error || data.type === 'error') {
                console.error('Stream error:', data.error);
                metadata.streamError =
                  typeof data.error === 'string'
                    ? data.error
                    : 'AI service is temporarily unavailable.';
              }
              // Handle completion — prefer authoritative full_content (multi-model
              // fallback may replace partial junk chunks with a corrected answer).
              else if (data.type === 'done') {
                completed = true;
                Object.assign(metadata, data.metadata || {});
                if (data.full_content) {
                  const authoritative = String(data.full_content);
                  if (authoritative && authoritative !== fullText) {
                    fullText = authoritative;
                  } else if (!fullText) {
                    fullText = authoritative;
                  }
                }
              }
              // Other metadata
              else {
                Object.assign(metadata, data);
              }
            }
          }
        };

        if (typeof stream[Symbol.asyncIterator] === 'function') {
          for await (const chunk of stream) {
            processChunk(chunk);
          }
        } else {
          const reader = stream.getReader();
          try {
            const readNext = async () => {
              const { done, value } = await reader.read();
              if (!done) {
                processChunk(value);
                await readNext();
              }
            };
            await readNext();
          } finally {
            reader.releaseLock();
          }
        }

        // Servers may close after a final NDJSON frame without a newline.
        if (buffer.trim()) processChunk(new TextEncoder().encode('\n'));

        if (!completed || metadata.streamError) {
          options.onReset?.();
          throw Object.assign(new Error('The response was interrupted. Please retry.'), {
            code: 'STREAM_INTERRUPTED',
          });
        }

        if (this.isUpstreamFailureText(fullText) || this.isGarbageModelAnswer(fullText, metadata)) {
          this.markServerUnavailable();
          return null;
        }

        this.isReadyState = true;
        return {
          answer: fullText,
          source: metadata.source || 'OpenRouter',
          model: metadata.model || 'OpenRouter',
          type: 'general',
          confidence: 0.9,
          metadata: { ...metadata },
          ...metadata,
        };
      } else {
        const text = await response.text();
        if (!text) {
          throw new Error('Empty response from server');
        }
        const data = JSON.parse(text);
        const answer = this._extractAnswerText(data);
        if (this.isUpstreamFailureText(answer) || this.isGarbageModelAnswer(answer, data)) {
          this.markServerUnavailable();
          return null;
        }
        this.isReadyState = true;
        // Use the same completion default as NDJSON while preserving explicit low scores.
        return { ...data, answer, confidence: data?.confidence ?? 0.9 };
      }
    } catch (error) {
      // User cancel / stream abort is intentional — do not flip AssistMe offline.
      if (
        error?.name === 'AbortError' ||
        error?.code === 'ABORT_ERR' ||
        error?.code === 'STREAM_INTERRUPTED' ||
        (typeof DOMException !== 'undefined' &&
          error instanceof DOMException &&
          error.name === 'AbortError')
      ) {
        throw error;
      }
      if (error?.code === 'RATE_LIMITED') {
        throw error;
      }
      console.error('❌ API call failed:', error.message);
      this.markServerUnavailable();
      return null;
    }
  }

  async callClientService(_query) {
    // Return null to skip client-side processing
    // All processing is now handled server-side
    return null;
  }

  _pushConversation(role, content) {
    const normalized = this._sanitizeMessageForServer(content);
    if (!normalized) return;
    this.conversation.push({
      role: role === 'assistant' ? 'assistant' : 'user',
      content: normalized,
      savedAt: Date.now(),
    });
    if (this.conversation.length > 16) {
      this.conversation.splice(0, this.conversation.length - 16);
    }
    saveConversation(this.conversation, MAX_CHAT_HISTORY);
  }

  _extractAnswerText(response) {
    if (!response && response !== 0) return '';
    if (typeof response === 'string') return response.trim();
    if (typeof response === 'number') return String(response);
    if (response?.html && typeof response.html === 'string')
      return response.html.replace(/<[^>]+>/g, ' ').trim();
    if (response?.answer && typeof response.answer === 'string') return response.answer.trim();
    if (response?.text && typeof response.text === 'string') return response.text.trim();
    if (response?.content && typeof response.content === 'string') return response.content.trim();
    return '';
  }

  _getConversationForServer({ excludeTrailingUser = false } = {}) {
    const entries = this.conversation.slice(-MAX_SERVER_HISTORY_MESSAGES).reduce((acc, entry) => {
      const content = this._sanitizeMessageForServer(entry.content);
      if (!content) return acc;
      acc.push({
        role: entry.role === 'assistant' ? 'assistant' : 'user',
        content,
      });
      return acc;
    }, []);

    // Server appends the current `message` as the user turn — drop the client
    // copy already pushed into conversation to avoid duplicate user context.
    if (excludeTrailingUser && entries.length && entries[entries.length - 1].role === 'user') {
      entries.pop();
    }
    return entries;
  }

  _sanitizeMessageForServer(content) {
    if (!content || typeof content !== 'string') return '';
    return stripUnsafeControlCharacters(content).trim().slice(0, MAX_SERVER_MESSAGE_LENGTH);
  }

  normalizeResponse(payload, defaultSource = 'AssistMe') {
    if (!payload) return null;

    if (typeof payload === 'string') {
      const defaultKey = this.normalizeSourceKey(defaultSource) || 'assistme-general';
      return {
        answer: payload,
        type: 'general',
        confidence: 0.3,
        source: defaultKey,
        sourceLabel: this.getSourceLabelForKey(defaultKey, 'general'),
        sourceMessage: '',
        providers: [],
        processingTime: undefined,
      };
    }

    const { key: sourceKey, label: sourceLabel } = this.identifySource(payload, defaultSource);
    const providerCandidates = [
      ...(Array.isArray(payload.providers) ? payload.providers : []),
      ...(Array.isArray(payload.consensus) ? payload.consensus : []),
    ];

    const result = {
      ...payload,
      answer: payload.answer ?? payload.text ?? '',
      type: payload.type || 'general',
      confidence: typeof payload.confidence === 'number' ? payload.confidence : 0.5,
      source: sourceKey,
      sourceLabel,
      sourceMessage: payload.sourceMessage || '',
      providers: this.normalizeProviders(providerCandidates, sourceKey),
      processingTime: payload.processingTime,
    };

    if (this.isGenericFallback(result.answer)) {
      result.source = 'assistme-general';
      result.sourceLabel = this.getSourceLabelForKey('assistme-general', result.type);
      result.providers = [];
      if (typeof result.confidence === 'number') {
        result.confidence = Math.min(result.confidence, 0.25);
      }
    }

    return result;
  }

  isMeaningfulResponse(response) {
    if (!response || !response.answer) return false;
    if (this.isUpstreamFailureText(response.answer)) return false;
    if (this.isGenericFallback(response.answer)) return false;
    if (response.type && response.type !== 'general') return true;
    return (response.confidence ?? 0) >= 0.55;
  }

  isUpstreamFailureText(answer) {
    if (!answer) return false;
    const lower = String(answer).toLowerCase().trim();
    return (
      lower.includes('neural interrupt') ||
      lower.includes('ai service is temporarily unavailable') ||
      lower.includes('upstream_http_error') ||
      lower.includes('the ai service returned an error') ||
      // OpenRouter free-router sometimes returns a content-safety classifier only.
      /^user\s*safety\s*:\s*(safe|unsafe)\s*$/i.test(lower) ||
      /^(safe|unsafe|allowed|blocked)\s*$/i.test(lower)
    );
  }

  isGarbageModelAnswer(answer, payload = {}) {
    if (!answer) return true;
    const text = String(answer).trim();
    // Keep real short answers ("Yes.", "Philly.", "In 2024.") — only reject
    // empty/whitespace and known free-router safety-classifier junk.
    if (!text) return true;
    const model = String(payload?.model || payload?.metadata?.model || '').toLowerCase();
    if (model.includes('content-safety') || model.includes('moderation')) return true;
    if (/^(user\s*safety\s*:\s*(safe|unsafe)|safe|unsafe|allowed|blocked)$/i.test(text)) {
      return true;
    }
    return this.isUpstreamFailureText(text);
  }

  isGenericFallback(answer) {
    if (!answer) return true;
    const lower = String(answer).toLowerCase();
    return (
      lower.includes("i can help with information about mangesh raut's portfolio") ||
      lower.includes("i'm still learning") ||
      lower.includes('technical difficulties') ||
      lower.includes('try rephrasing')
    );
  }

  chooseBestResponse(responses = []) {
    const valid = responses.filter(Boolean);
    if (!valid.length) return null;
    const maxConfidence = Math.max(...valid.map(r => r.confidence ?? 0));
    return valid.find(r => (r.confidence ?? 0) === maxConfidence) || valid[0];
  }

  getCodeSnippet(q) {
    const isHelloWorld = /hello\s*world|print.*hello|first\s*program/i.test(q);
    const isCodeQuery = isHelloWorld || /\b(?:code|snippet|syntax|example|program)\b/i.test(q);
    if (!isCodeQuery) return null;

    if (/\b(?:java)\b/i.test(q)) {
      return 'Here is the "Hello, World!" program in **Java**:\n\n```java\npublic class HelloWorld {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n    }\n}\n```\n\nTo compile and run:\n```bash\njavac HelloWorld.java\njava HelloWorld\n```';
    }
    if (/\b(?:python|py)\b/i.test(q)) {
      return 'Here is the "Hello, World!" program in **Python**:\n\n```python\nprint("Hello, World!")\n```\n\nTo run it:\n```bash\npython hello.py\n```';
    }
    if (/\b(?:c\+\+|cpp)\b/i.test(q)) {
      return 'Here is the "Hello, World!" program in **C++**:\n\n```cpp\n#include <iostream>\n\nint main() {\n    std::cout << "Hello, World!" << std::endl;\n    return 0;\n}\n```\n\nTo compile and run:\n```bash\ng++ -o hello hello.cpp\n./hello\n```';
    }
    if (/\b(?:c)\b/i.test(q) && !/\b(?:c\+\+|cpp|c#)\b/i.test(q)) {
      return 'Here is the "Hello, World!" program in **C**:\n\n```c\n#include <stdio.h>\n\nint main() {\n    printf("Hello, World!\\n");\n    return 0;\n}\n```\n\nTo compile and run:\n```bash\ngcc -o hello hello.c\n./hello\n```';
    }
    if (/\b(?:javascript|js|node)\b/i.test(q)) {
      return 'Here is the "Hello, World!" program in **JavaScript**:\n\n```javascript\nconsole.log("Hello, World!");\n```\n\nTo run it:\n```bash\nnode hello.js\n```';
    }
    if (/\b(?:typescript|ts)\b/i.test(q)) {
      return 'Here is the "Hello, World!" program in **TypeScript**:\n\n```typescript\nconst greeting: string = "Hello, World!";\nconsole.log(greeting);\n```';
    }
    if (/\b(?:go|golang)\b/i.test(q)) {
      return 'Here is the "Hello, World!" program in **Go**:\n\n```go\npackage main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, World!")\n}\n```';
    }
    if (/\b(?:rust|rs)\b/i.test(q)) {
      return 'Here is the "Hello, World!" program in **Rust**:\n\n```rust\nfn main() {\n    println!("Hello, World!");\n}\n```';
    }
    if (/\b(?:html)\b/i.test(q)) {
      return 'Here is a minimal "Hello, World!" page in **HTML**:\n\n```html\n<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>Hello World</title>\n</head>\n<body>\n  <h1>Hello, World!</h1>\n</body>\n</html>\n```';
    }
    if (/\b(?:sql)\b/i.test(q)) {
      return 'Here is "Hello, World!" in **SQL**:\n\n```sql\nSELECT \'Hello, World!\' AS greeting;\n```';
    }
    if (isHelloWorld) {
      return 'Here is the classic "Hello, World!" in **Python**:\n\n```python\nprint("Hello, World!")\n```\n\nWould you like this in another language like **Java**, **C++**, **JavaScript**, **Go**, or **Rust**? Just let me know!';
    }
    return null;
  }

  getMathOrConstantAnswer(q) {
    if (/\b(?:value\s*of\s*pi|what\s*(?:is|'s)\s*pi|\bpi\b|3\.14)\b/i.test(q)) {
      return "The value of **π (pi)** is approximately **3.141592653589793** (commonly rounded to **3.14159** or approximated as the fraction **22/7** or **355/113**).\n\nIt is the mathematical constant representing the ratio of a circle's circumference to its diameter: $C = 2\\pi r$, and circular area $A = \\pi r^2$.";
    }
    if (/\b(?:value\s*of\s*e|what\s*(?:is|'s)\s*e\b|euler'?s?\s*(?:number|constant))\b/i.test(q)) {
      return "The value of **e (Euler's number)** is approximately **2.718281828459045**.\n\nIt is the base of natural logarithms ($\\ln$) and the unique real number such that the derivative of $e^x$ is $e^x$ itself.";
    }
    if (/\b(?:golden\s*ratio|value\s*of\s*phi|\bphi\b)\b/i.test(q)) {
      return 'The **Golden Ratio (φ or phi)** is $\\frac{1 + \\sqrt{5}}{2} \\approx$ **1.6180339887**.\n\nIt commonly appears in mathematics, geometry, the Fibonacci sequence, and organic architecture.';
    }
    const mathMatch = q.match(
      /(?:what\s*(?:is|'s)\s*)?(-?\d+(?:\.\d+)?)\s*([-+*/x^])\s*(-?\d+(?:\.\d+)?)\s*(?:\?|$)/i
    );
    if (mathMatch) {
      const a = parseFloat(mathMatch[1]);
      const op = mathMatch[2];
      const b = parseFloat(mathMatch[3]);
      let res;
      if (op === '+') res = a + b;
      else if (op === '-') res = a - b;
      else if (op === '*' || op.toLowerCase() === 'x') res = a * b;
      else if (op === '/') res = b !== 0 ? a / b : 'undefined (division by zero)';
      else if (op === '^') res = Math.pow(a, b);
      if (res !== undefined) {
        return `**${res}**. Would you like to compute something else, or ask about Mangesh's portfolio projects, blog, and skills?`;
      }
    }
    return null;
  }

  basicQueryProcessing(query) {
    const result = {
      answer: '',
      type: 'general',
      confidence: 0.3,
      source: 'assistme-general',
      sourceLabel: this.getSourceLabelForKey('assistme-general', 'general'),
      sourceMessage: '',
      providers: [],
    };

    const lower = query.toLowerCase();

    // Math & Scientific constants
    const mathAns = this.getMathOrConstantAnswer(lower);
    if (mathAns) {
      result.answer = mathAns;
      result.type = 'math';
      result.confidence = 0.95;
      result.source = 'assistme-math';
      result.sourceLabel = this.getSourceLabelForKey('assistme-math', 'math');
      result.model = 'Local Math Engine';
      return result;
    }

    // Code snippets & Hello World
    const codeAns = this.getCodeSnippet(lower);
    if (codeAns) {
      result.answer = codeAns;
      result.type = 'code';
      result.confidence = 0.95;
      result.source = 'assistme-code';
      result.sourceLabel = this.getSourceLabelForKey('assistme-code', 'code');
      result.model = 'Local Code Engine';
      return result;
    }

    const portfolio = (answer, confidence = 0.85) => {
      result.answer = answer;
      result.type = 'portfolio';
      result.confidence = confidence;
      result.source = 'assistme-portfolio';
      result.sourceLabel = this.getSourceLabelForKey('assistme-portfolio', 'portfolio');
      result.model = 'Local Portfolio KB';
      return result;
    };

    if (
      (lower.includes('hello') || lower.includes('hi') || lower.includes('hey')) &&
      !lower.includes('hello world') &&
      !lower.includes('code')
    ) {
      result.answer =
        this.defaultGreetings[Math.floor(Math.random() * this.defaultGreetings.length)] +
        '\n\n_Running in Local Mode while the live API host is unavailable — portfolio answers still work._';
      result.type = 'greeting';
      result.confidence = 0.9;
      result.source = 'assistme-utility';
      result.sourceLabel = this.getSourceLabelForKey('assistme-utility', 'utility');
      result.model = 'Local Portfolio KB';
      return result;
    }

    if (
      lower.includes('who is') ||
      lower.includes('about mangesh') ||
      lower.includes('tell me about') ||
      (lower.includes('who') && lower.includes('you'))
    ) {
      return portfolio(
        '**Mangesh Raut** is a Software Engineer based in Philadelphia (and Pune roots). He builds AI-native full-stack systems with production reliability — Java Spring Boot, Python, AWS, and ML. Live site: [GitHub Pages](https://mangeshraut712.github.io/mangeshrautarchive/) · code: [github.com/mangeshraut712](https://github.com/mangeshraut712).'
      );
    }

    if (
      lower.includes('experience') ||
      lower.includes('employment') ||
      lower.includes('work history')
    ) {
      return portfolio(
        'Mangesh was a **Software Engineer at IoasiZ** (Piscataway, NJ, Jul 2023 – Nov 2026), building scalable microservices and cloud workflows with Java Spring Boot and AWS.'
      );
    }

    if (lower.includes('skill') || lower.includes('tech stack') || lower.includes('technologies')) {
      return portfolio(
        '**Core skills:** Java · Spring Boot · Python · AWS (Lambda, EC2, ECS, S3) · Terraform · Docker · React/Angular · REST APIs · ML (TensorFlow) · CI/CD · FastAPI.\n\nHe focuses on agentic systems, cloud reliability, and polished product UX.'
      );
    }

    if (lower.includes('portfolio') || lower.includes('website') || lower.includes('this site')) {
      return portfolio(
        'This portfolio is an **agentic full-stack site**: vanilla ESM frontend, FastAPI on Vercel, OpenRouter AssistMe chatbot, dual-host to GitHub Pages, Playwright + Lighthouse gates. Explore Projects, Systems, Monitor, Travel Atlas, and Blog on the nav.'
      );
    }

    if (
      lower.includes('contact') ||
      lower.includes('email') ||
      lower.includes('hire') ||
      lower.includes('reach')
    ) {
      return portfolio(
        '**Contact Mangesh**\n- Email: mbr63@drexel.edu\n- LinkedIn: [linkedin.com/in/mangeshraut71298](https://linkedin.com/in/mangeshraut71298)\n- GitHub: [github.com/mangeshraut712](https://github.com/mangeshraut712)\n- Resume: download from the homepage CTA'
      );
    }

    if ((lower.includes('java') || lower.includes('spring')) && !lower.includes('code')) {
      return portfolio(
        'Mangesh has deep **Java / Spring Boot** experience: enterprise microservices at IoasiZ, relational data optimization, REST APIs, and AWS-integrated backends for production systems.'
      );
    }

    if (
      lower.includes('aws') ||
      lower.includes('cloud') ||
      lower.includes('terraform') ||
      lower.includes('devops')
    ) {
      return portfolio(
        '**Cloud / DevOps:** AWS Lambda, EC2, ECS, S3; infrastructure as code with **Terraform**; Dockerized CI/CD; production automation at IoasiZ and Aramark.'
      );
    }

    if (
      lower.includes('machine learning') ||
      lower.includes('ml') ||
      lower.includes('ai') ||
      lower.includes('tensorflow') ||
      lower.includes('llm')
    ) {
      return portfolio(
        '**AI/ML:** demand forecasting with LSTM (TensorFlow), Python data pipelines, and productizing LLM features (OpenRouter, agentic actions, streaming chat) on this portfolio.'
      );
    }

    if (
      lower.includes('education') ||
      lower.includes('university') ||
      lower.includes('degree') ||
      lower.includes('drexel')
    ) {
      return portfolio(
        '**Education**\n- M.S. Computer Science — **Drexel University** (GPA 3.91/4.0)\n- B.E. Computer Engineering — **Savitribai Phule Pune University** (Distinction)\n- Diploma in Computer Engineering — **Y.B. Patil Polytechnic / MSBTE** (Student of the Year)'
      );
    }

    if (
      lower.includes('code') ||
      lower.includes('github') ||
      lower.includes('project') ||
      lower.includes('repo')
    ) {
      return portfolio(
        'Explore projects on [github.com/mangeshraut712](https://github.com/mangeshraut712) — microservices, AWS, ML, and this agentic portfolio (vanilla ESM + FastAPI).'
      );
    }

    if (lower.includes('resume') || lower.includes('cv')) {
      return portfolio(
        'Download the resume from the homepage **Download Resume** button (`assets/files/Mangesh_Raut_Resume.pdf`), or ask me about skills / experience while you review it.'
      );
    }

    if (
      lower.includes('horoscope') ||
      lower.includes('astrology') ||
      lower.includes('birth chart') ||
      lower.includes('vedic')
    ) {
      result.answer =
        '✨ Vedic Astrology & Horoscope:\nMangesh was born under the Libra Ascendant (तुला लग्न) and Cancer Moon Sign (कर्क राशि). In Vedic Astrology, this combination represents a highly balanced, analytical, and emotionally intelligent individual who is deeply driven by professional growth and family values.\n\n' +
        'Vedic Details:\n' +
        '• Ascendant (Lagna): Libra (तुला - House No. 7, ruled by Venus) — Gives a balanced, diplomatic, analytical, just, and magnetic personality with a 6-foot stature.\n' +
        '• Moon Sign (Rashi): Cancer (कर्क - House No. 4, ruled by Moon) — Instills deep emotional intelligence, sensitivity, and a protective bond with his mother and motherland.\n' +
        '• Gotra: Kashyap | Devak: Pach Palvi (पाच पालवी)\n' +
        '• Kula Devata: Shree Tulja Bhavani Mata (Tuljapur, Maharashtra)\n' +
        '• Nadi: Madhya (मध्य) | Gana: Dev (देव) | Varna: Vipra (Intellectual/Analytical)\n' +
        '• Lineage Roots: Khandagale, Kashid, Gawali, Mane, Salunkhe, Dudhal\n\n' +
        'Major Yogas:\n' +
        '• Budhaditya & Lakshmi Narayan Yoga: A powerful conjunction of the Sun, Mercury, and Venus in his 2nd House (Wealth & Family), indicating wealth generation through intellect, tech skills, and strategic communication (Software Engineering).';
      result.type = 'astrology';
      result.source = 'assistme-portfolio';
      result.sourceLabel = this.getSourceLabelForKey('assistme-portfolio', 'portfolio');
      return result;
    }

    if (
      lower.includes('foreign') ||
      lower.includes('settlement') ||
      lower.includes('abroad') ||
      lower.includes('settle') ||
      lower.includes('relocation') ||
      lower.includes('visa') ||
      lower.includes('h1b') ||
      lower.includes('relocate') ||
      lower.includes('usa career')
    ) {
      result.answer =
        '🌍 Foreign Settlement & USA Career Context:\n' +
        "Yes, absolutely. Mangesh's chart displays a powerful placement of the Ascendant Lord (Venus) aligned with wealth-generating planets, strongly favoring a career tied to international tech landscapes, multinational corporations, and long-term residency in foreign lands like the USA.\n\n" +
        'The Corporate Narrative:\n' +
        '"Mangesh successfully attained his MSCS in the United States and accumulated excellent corporate tenure operating as a full-time Software Development Engineer (SDE) at IoasiZ in the US. He continues global engineering assignments while actively executing structural paths to transition seamlessly back into the US tech industry."\n\n' +
        'Optimal Locations:\n' +
        'His absolute best geographical zones for maximizing wealth and long-term tech status within the USA are the North-East Corridor (New York, New Jersey, Boston) and the North-West Coast (Seattle, Silicon Valley/Northern California).';
      result.type = 'astrology';
      result.source = 'assistme-portfolio';
      result.sourceLabel = this.getSourceLabelForKey('assistme-portfolio', 'portfolio');
      return result;
    }

    if (lower.includes('personality') || lower.includes('trait') || lower.includes('character')) {
      result.answer =
        '🧠 Personality Traits (Astrological):\n' +
        "According to his North Indian chart, Mangesh possesses strong leadership qualities, high resilience in testing times (due to Saturn's placement), a sharp technical intellect, and a profound protective instinct toward his family, especially his mother. His Venus-ruled Libra Ascendant gives him a balanced, diplomatic, and magnetic personality.";
      result.type = 'astrology';
      result.source = 'assistme-portfolio';
      result.sourceLabel = this.getSourceLabelForKey('assistme-portfolio', 'portfolio');
      return result;
    }

    if (
      lower.includes('family') ||
      lower.includes('parents') ||
      lower.includes('mother') ||
      lower.includes('father') ||
      lower.includes('sister') ||
      lower.includes('vidya') ||
      lower.includes('meena') ||
      lower.includes('bharat')
    ) {
      result.answer =
        '👨‍👩‍👧‍👦 Family Structure & Values:\n' +
        'Mangesh comes from a close-knit and supportive family:\n' +
        '• Father: Mr. Bharat Ambarushi Raut\n' +
        '• Mother: Mrs. Meena Bharat Raut, a Proprietor at Kashish Beauty Parlour & Training Center (Dange Chowk, Pune). Mangesh is deeply devoted to his mother; his primary core drive in life is to provide her with absolute financial comfort, peace of mind, and happiness.\n' +
        '• Sister: Ms. Vidya Bharat Raut, a highly accomplished scholar (M.Sc Physics, B.Ed, currently pursuing M.Tech in Energy Technology at Pune University) who works as a Researcher & Analyst at CES, Pune.\n' +
        '• Lineage Roots (Natesambandha): Khandagale, Kashid, Gawali, Mane, Salunkhe, Dudhal.';
      result.type = 'astrology';
      result.source = 'assistme-portfolio';
      result.sourceLabel = this.getSourceLabelForKey('assistme-portfolio', 'portfolio');
      return result;
    }

    if (
      lower.includes('hinoji') ||
      lower.includes('birth name') ||
      lower.includes('call name') ||
      lower.includes('navaras') ||
      lower.includes('height') ||
      lower.includes('complexion') ||
      lower.includes('blood group') ||
      lower.includes('address') ||
      lower.includes('residence') ||
      lower.includes('hometown')
    ) {
      result.answer =
        '👤 Personal & Cultural Identity:\n' +
        '• Full Name: Mangesh Bharat Raut\n' +
        '• Birth Name (Navaras / Call Name): Hinoji (हिनोजी)\n' +
        '• Physical Attributes: Height: 6\'0" | Complexion: Fair | Blood Group: O Positive (O +ve)\n' +
        '• Languages: Marathi (Native), English (Professional), Hindi\n' +
        '• Permanent Residence Address: Kamble Corner, Panchsheelnagar, Pimple Nilakh, Pune - 411027, Maharashtra, India';
      result.type = 'astrology';
      result.source = 'assistme-portfolio';
      result.sourceLabel = this.getSourceLabelForKey('assistme-portfolio', 'portfolio');
      return result;
    }

    result.answer =
      "I'm on **Local Portfolio Mode** (live AI host unavailable). Try asking:\n\n" +
      '• What are Mangesh’s top skills?\n' +
      '• Tell me about his experience\n' +
      '• Where did he study?\n' +
      '• How can I contact him?\n' +
      '• Show me projects / GitHub';
    result.source = 'assistme-portfolio';
    result.sourceLabel = this.getSourceLabelForKey('assistme-portfolio', 'portfolio');
    result.confidence = 0.55;
    result.model = 'Local Portfolio KB';
    return result;
  }

  handleError(query, _error) {
    if (query && typeof query === 'string') {
      return this.basicQueryProcessing(query.trim());
    }

    return {
      answer:
        "I'm having trouble reaching the live AI service right now, but I can still help with portfolio questions offline.",
      type: 'fallback',
      confidence: 0.2,
      source: 'assistme-general',
      sourceLabel: this.getSourceLabelForKey('assistme-general', 'general'),
      sourceMessage: '',
      providers: [],
    };
  }

  normalizeSourceKey(value) {
    if (value === undefined || value === null) return '';
    const trimmed = String(value).trim();
    if (!trimmed) return '';
    const lowered = trimmed.toLowerCase();
    if (SOURCE_KEY_ALIASES[lowered]) {
      return SOURCE_KEY_ALIASES[lowered];
    }
    return lowered.replace(/\s+/g, '-');
  }

  getSourceLabelForKey(sourceKey, type = 'general') {
    const normalized = this.normalizeSourceKey(sourceKey);
    if (!normalized) {
      if (type === 'portfolio') return SOURCE_LABELS['assistme-portfolio'];
      if (type === 'math') return SOURCE_LABELS['assistme-math'];
      if (type === 'code') return SOURCE_LABELS['assistme-code'];
      if (type === 'utility') return SOURCE_LABELS['assistme-utility'];
      return SOURCE_LABELS['assistme-general'];
    }

    if (SOURCE_LABELS[normalized]) {
      return SOURCE_LABELS[normalized];
    }

    if (normalized === 'assistme' && type === 'portfolio') {
      return SOURCE_LABELS['assistme-portfolio'];
    }

    const words = normalized.split(/[-_]/g).filter(Boolean);
    if (!words.length) return SOURCE_LABELS['assistme-general'];

    return words.map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  }

  inferSourceFromAnswer(answer) {
    if (!answer || typeof answer !== 'string') return '';
    const lower = answer.toLowerCase();

    if (lower.includes('powered by openai')) return 'openai';
    if (lower.includes('powered by claude')) return 'claude';
    if (lower.includes('powered by grok')) return 'grok';
    if (lower.includes('powered by gemini')) return 'gemini';
    if (lower.includes('(source: wikipedia')) return 'wikipedia';
    if (lower.includes('(source: duckduckgo')) return 'duckduckgo';
    if (lower.includes('(source: stack overflow')) return 'stackoverflow';
    if (lower.includes('source: portfolio')) return 'assistme-portfolio';
    if (lower.includes('source: linkedin')) return 'assistme-portfolio';
    if (lower.includes('offline knowledge')) return 'offline';
    if (lower.includes('restcountries')) return 'country_facts';

    return '';
  }

  identifySource(payload, defaultSource = 'AssistMe') {
    const defaultKey = this.normalizeSourceKey(defaultSource) || 'assistme-general';

    let key = this.normalizeSourceKey(payload?.source);
    if (!key && payload?.origin) {
      key = this.normalizeSourceKey(payload.origin);
    }
    if (!key && payload?.provider) {
      key = this.normalizeSourceKey(payload.provider);
    }

    if (!key && Array.isArray(payload?.providers) && payload.providers.length > 0) {
      const primary = payload.providers[0];
      if (typeof primary === 'string') {
        key = this.normalizeSourceKey(primary);
      } else if (primary) {
        key = this.normalizeSourceKey(primary.provider || primary.name || primary.source);
      }
    }

    if (!key && Array.isArray(payload?.consensus) && payload.consensus.length > 0) {
      const primary = payload.consensus[0];
      if (typeof primary === 'string') {
        key = this.normalizeSourceKey(primary);
      } else if (primary) {
        key = this.normalizeSourceKey(primary.provider || primary.name || primary.source);
      }
    }

    if (!key) {
      const inferred = this.inferSourceFromAnswer(payload?.answer ?? payload?.text ?? '');
      if (inferred) {
        key = inferred;
      }
    }

    if (!key) {
      if (payload?.type === 'portfolio') {
        key = 'assistme-portfolio';
      } else if (payload?.type === 'math') {
        key = 'assistme-math';
      } else if (payload?.type === 'utility') {
        key = 'assistme-utility';
      } else if (
        payload?.type === 'general' ||
        payload?.type === 'factual' ||
        payload?.type === 'definition'
      ) {
        key = defaultKey || 'assistme-general';
      } else {
        key = defaultKey || 'assistme-general';
      }
    }

    const answerText = payload?.answer ?? payload?.text ?? '';
    if (this.isGenericFallback(answerText)) {
      key = 'assistme-general';
    }

    const label = this.getSourceLabelForKey(key, payload?.type);
    return { key, label };
  }

  normalizeProviders(providers = [], primaryKey = '') {
    if (!Array.isArray(providers) || providers.length === 0) {
      return [];
    }

    const normalized = [];
    const seen = new Set();
    const primaryNormalized = this.normalizeSourceKey(primaryKey);

    providers.forEach(entry => {
      if (!entry) return;

      let key = '';
      let confidence = undefined;

      if (typeof entry === 'string') {
        key = this.normalizeSourceKey(entry);
      } else if (typeof entry === 'object') {
        key = this.normalizeSourceKey(
          entry.provider || entry.name || entry.source || entry.id || entry.value
        );
        if (typeof entry.confidence === 'number') {
          confidence = entry.confidence;
        }
      }

      if (!key) return;
      if (key === primaryNormalized) return;

      const label = this.getSourceLabelForKey(key);
      if (!label) return;

      const display =
        typeof confidence === 'number' ? `${label} (${Math.round(confidence * 100)}%)` : label;

      if (!seen.has(display)) {
        seen.add(display);
        normalized.push(display);
      }
    });

    return normalized;
  }

  handleConcurrency(options) {
    if (options.queue) {
      // Check if the context is still valid before proceeding with delayed execution
      return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(async () => {
          try {
            // Double-check that we're not destroyed and still have the assistant instance
            if (!this.isDestroyed && this.ask) {
              const result = await this.ask(options.queue);
              resolve(result);
            } else {
              resolve('Processing was cancelled due to context being closed.');
            }
          } catch (error) {
            reject(error);
          }
        }, 1000);

        // Store timeout ID for potential cleanup
        if (!this.pendingTimeouts) {
          this.pendingTimeouts = new Set();
        }
        this.pendingTimeouts.add(timeoutId);

        // Add cleanup listener for when context closes
        if (options.onCancel) {
          const cancelCleanup = () => {
            clearTimeout(timeoutId);
            this.pendingTimeouts.delete(timeoutId);
          };
          options.onCancel(cancelCleanup);
        }
      });
    }

    return "I'm already processing your previous request. Please wait...";
  }

  markServerUnavailable() {
    // Rotate to next API base (edge worker) before giving up entirely
    if (API_BASE_CANDIDATES.length > 1 && API_BASE) {
      const idx = API_BASE_CANDIDATES.indexOf(API_BASE);
      const next = API_BASE_CANDIDATES[(idx + 1) % API_BASE_CANDIDATES.length];
      if (next && next !== API_BASE) {
        console.warn(`↻ Switching chat API base → ${next}`);
        API_BASE = next;
        this.canUseServerAI = true;
        this.isReadyState = true;
        return;
      }
    }
    this.isReadyState = false;
    this.canUseServerAI = false;
    // Coalesce recovery so repeated failures do not stack re-init timers
    if (this._serverRecoveryTimer) {
      clearTimeout(this._serverRecoveryTimer);
    }
    this._serverRecoveryTimer = setTimeout(() => {
      this._serverRecoveryTimer = null;
      this.initialize();
    }, 30000);
  }

  getStatus() {
    return {
      ready: this.isReadyState,
      processing: this.processing,
      historyLength: this.history.length,
      lastQuery: this.history[this.history.length - 1] || null,
    };
  }

  getSuggestions() {
    const suggestions = [
      "Tell me about Mangesh's experience",
      'Show me Java projects',
      "What are Mangesh's AWS skills?",
      'Explain his machine learning work',
      'Tell me about his education',
    ];

    // Add recent topics
    const recentTopics = this.history
      .slice(-3)
      .flatMap(h => (h.question && h.question.length < 50 ? [h.question] : []));

    return [...new Set([...suggestions, ...recentTopics])];
  }

  clearHistory() {
    this.history = [];
    this.conversation = [];
    clearSessionMemory();
    this.sessionId = getOrCreateSessionId();
    return true;
  }

  getHistory(limit = 10) {
    return this.history.slice(-limit).reverse();
  }

  destroy() {
    // Mark as destroyed to prevent new operations
    this.isDestroyed = true;

    // Clean up any pending timeouts
    if (this.pendingTimeouts) {
      this.pendingTimeouts.forEach(timeoutId => {
        clearTimeout(timeoutId);
      });
      this.pendingTimeouts.clear();
    }

    // Reset state
    this.processing = false;
    this.history = [];
    this.conversation = [];
    this.cache = null;
  }
}

// Create and export the singleton instance
const intelligentAssistant = new IntelligentAssistant();

export { intelligentAssistant };
export { IntelligentAssistant };
