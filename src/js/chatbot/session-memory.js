import { MAX_CHAT_HISTORY } from './constants.js';

export const SESSION_MEMORY_KEY = 'assistme-chat-session-v1';
export const SESSION_ID_KEY = 'assistme-chat-session-id-v1';
export const SETTINGS_KEY = 'assistme_privacy_settings:v1';
const DAY = 86400000;

export function readChatSettings() {
  return (
    JSON.parse(
      localStorage.getItem(SETTINGS_KEY) ||
        localStorage.getItem('assistme_privacy_settings') ||
        '{}'
    ) || {}
  );
}

function forget(store) {
  store.removeItem(SESSION_MEMORY_KEY);
  store.removeItem(SESSION_ID_KEY);
}

export function clearSessionMemory() {
  for (const name of ['localStorage', 'sessionStorage']) {
    try {
      forget(globalThis[name]);
    } catch {
      // One storage area can be unavailable independently of the other.
    }
  }
}

function memoryStore() {
  const settings = readChatSettings();
  if (settings.memory_enabled === false) {
    clearSessionMemory();
    return null;
  }
  return settings.memory_retention === 'session' ? sessionStorage : localStorage;
}

function recentTurns(messages, limit) {
  const retention = readChatSettings().memory_retention;
  const age =
    retention === 'forever' || retention === 'session'
      ? Infinity
      : (retention === '7days' ? 7 : 30) * DAY;
  const now = Date.now();
  return (
    (Array.isArray(messages) ? messages : [])
      .filter(
        m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
      )
      // Older clients stored no timestamps. Date those turns once during migration.
      .map(m => ({
        role: m.role,
        content: m.content.slice(0, 4000),
        savedAt: Number.isFinite(m.savedAt) ? m.savedAt : now,
      }))
      .filter(m => m.savedAt <= now && now - m.savedAt < age)
      .slice(-Math.max(2, limit * 2))
  );
}

function secureSessionToken() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const bytes = new Uint32Array(4);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, value => value.toString(36)).join('');
}

export function getOrCreateSessionId() {
  const freshId = `sess_${Date.now().toString(36)}_${secureSessionToken()}`;
  try {
    const store = memoryStore();
    const id = store?.getItem(SESSION_ID_KEY);
    if (id && id.length >= 8) return id;
    store?.setItem(SESSION_ID_KEY, freshId);
  } catch {
    // Private mode / quota: keep the cryptographic identifier in memory only.
  }
  return freshId;
}

export function loadConversation(limit = MAX_CHAT_HISTORY) {
  try {
    const store = memoryStore();
    const raw = store?.getItem(SESSION_MEMORY_KEY);
    if (!raw) return [];
    const turns = recentTurns(JSON.parse(raw), limit);
    if (!turns.length) forget(store);
    else if (raw !== JSON.stringify(turns))
      store.setItem(SESSION_MEMORY_KEY, JSON.stringify(turns));
    return turns;
  } catch {
    return [];
  }
}

export function saveConversation(messages, limit = MAX_CHAT_HISTORY) {
  try {
    memoryStore()?.setItem(SESSION_MEMORY_KEY, JSON.stringify(recentTurns(messages, limit)));
  } catch {
    // Private mode or storage quota exceeded.
  }
}

export function exportChatMemory() {
  const chatSession = loadConversation();
  return { chatSession, sessionId: memoryStore()?.getItem(SESSION_ID_KEY) || null };
}
