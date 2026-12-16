import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SETTINGS_KEY,
  SESSION_MEMORY_KEY,
  SESSION_ID_KEY,
  clearSessionMemory,
  exportChatMemory,
  getOrCreateSessionId,
  loadConversation,
  saveConversation,
} from '../../src/js/chatbot/session-memory.js';
import { answerLocalUtility } from '../../src/js/chatbot/local-tools.js';

function storage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
}

beforeEach(() => {
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, name, { value: storage(), configurable: true });
  }
});

const turn = { role: 'user', content: 'Show my notes' };
for (const days of [7, 30]) {
  test('chat history expires after ' + days + ' days without extending old turns', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ memory_retention: days + 'days' }));
    const cutoff = Date.now() - days * 86400000;
    localStorage.setItem(
      SESSION_MEMORY_KEY,
      JSON.stringify([
        { ...turn, savedAt: cutoff },
        { ...turn, savedAt: cutoff + 10000 },
      ])
    );
    const history = loadConversation();
    assert.deepEqual(history, [{ ...turn, savedAt: cutoff + 10000 }]);
    saveConversation([...history, turn]);
    assert.equal(loadConversation()[0].savedAt, cutoff + 10000);
    localStorage.setItem(SESSION_MEMORY_KEY, JSON.stringify([{ ...turn, savedAt: cutoff }]));
    const oldId = getOrCreateSessionId();
    assert.deepEqual(loadConversation(), []);
    assert.notEqual(getOrCreateSessionId(), oldId);
  });
}

test('legacy turns receive one timestamp and manual retention preserves dated turns', () => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ memory_retention: 'forever' }));
  localStorage.setItem(SESSION_MEMORY_KEY, JSON.stringify([turn, { ...turn, savedAt: 1 }]));
  const history = loadConversation();
  assert.ok(history[0].savedAt > 0);
  assert.equal(history[1].savedAt, 1);
  assert.deepEqual(JSON.parse(localStorage.getItem(SESSION_MEMORY_KEY)), history);
});

test('memory off removes old copies and does not create a new saved identifier', () => {
  localStorage.setItem('assistme_privacy_settings', JSON.stringify({ memory_enabled: false }));
  for (const store of [localStorage, sessionStorage]) {
    store.setItem(SESSION_MEMORY_KEY, JSON.stringify([turn]));
    store.setItem(SESSION_ID_KEY, 'old-session');
  }
  assert.deepEqual(loadConversation(), []);
  saveConversation([turn]);
  assert.notEqual(getOrCreateSessionId(), 'old-session');
  for (const store of [localStorage, sessionStorage]) {
    assert.equal(store.getItem(SESSION_MEMORY_KEY), null);
    assert.equal(store.getItem(SESSION_ID_KEY), null);
  }
});

test('tab-only export and clear use the same storage as the transcript', () => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ memory_retention: 'session' }));
  const id = getOrCreateSessionId();
  saveConversation([turn]);
  assert.equal(localStorage.getItem(SESSION_MEMORY_KEY), null);
  assert.equal(exportChatMemory().sessionId, id);
  assert.equal(exportChatMemory().chatSession[0].content, turn.content);
  clearSessionMemory();
  assert.deepEqual(exportChatMemory(), { chatSession: [], sessionId: null });
});

test('site shortcuts leave dashboard actions and general questions alone', () => {
  for (const input of [
    'Open privacy dashboard',
    'What is accessibility?',
    'How does analytics work?',
    'Write a privacy policy',
    'Compare case studies',
  ]) {
    assert.equal(answerLocalUtility(input), null);
  }
});
