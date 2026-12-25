import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canUseZai,
  getZaiApiKey,
  openRouterInferenceParams,
  openRouterReasoningForTask,
  publicZaiHealth,
  ZAI_CHAT_COMPLETIONS_URL,
  ZAI_CODING_BASE_URL,
  ZAI_MODEL,
  zaiInferenceParams,
} from '../../workers/assistme-chat/src/inference.js';

test('quick OpenRouter payloads disable reasoning and cap completion tokens', () => {
  const params = openRouterInferenceParams('quick', 'nvidia/nemotron-3.5-lightning:free');
  assert.deepEqual(params.reasoning, { effort: 'none', exclude: true });
  assert.equal(params.include_reasoning, false);
  assert.equal(params.max_tokens, 800);
});

test('non-quick OpenRouter payloads exclude traces without disabling reasoning', () => {
  assert.deepEqual(
    openRouterReasoningForTask('reasoning', 'nvidia/nemotron-3-ultra-550b-a55b:free'),
    {
      exclude: true,
    }
  );
  assert.equal(
    openRouterInferenceParams('code', 'nvidia/nemotron-3-ultra-550b-a55b:free').max_tokens,
    2400
  );
});

test('openrouter/free omits reasoning controls that the router may not support', () => {
  const params = openRouterInferenceParams('quick', 'openrouter/free');
  assert.equal(params.reasoning, undefined);
  assert.equal(params.include_reasoning, undefined);
  assert.equal(params.max_tokens, 800);
});

test('Z.AI Coding Plan uses glm-5.4 and lowers reasoning effort for quick queries', () => {
  assert.equal(ZAI_CODING_BASE_URL, 'https://api.z.ai/api/coding/paas/v4');
  assert.equal(ZAI_CHAT_COMPLETIONS_URL, 'https://api.z.ai/api/coding/paas/v4/chat/completions');
  assert.equal(ZAI_MODEL, 'glm-5.4');
  assert.equal(zaiInferenceParams('quick').reasoning_effort, 'low');
  assert.equal(zaiInferenceParams('reasoning').reasoning_effort, 'high');
  assert.equal(canUseZai(['text']), true);
  assert.equal(canUseZai(['text', 'image']), false);
  assert.equal(
    canUseZai(
      ['text'],
      [{ role: 'user', content: [{ type: 'file', file: { filename: 'a.pdf' } }] }]
    ),
    false
  );
});

test('Z.AI health helpers never echo configured secrets', () => {
  const env = { ZAI_API_KEY: 'zai-test-only-placeholder' };
  assert.equal(getZaiApiKey(env), 'zai-test-only-placeholder');
  const health = publicZaiHealth(env);
  assert.deepEqual(health, {
    configured: true,
    model: 'glm-5.4',
    endpoint: 'https://api.z.ai/api/coding/paas/v4',
  });
  assert.equal(JSON.stringify(health).includes('zai-test-only-placeholder'), false);
  assert.equal(publicZaiHealth({}).configured, false);
});
