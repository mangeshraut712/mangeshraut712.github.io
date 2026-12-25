/** Provider payloads for AssistMe inference. Secrets stay in Worker env bindings. */

export const ZAI_CODING_BASE_URL = 'https://api.z.ai/api/coding/paas/v4';
export const ZAI_CHAT_COMPLETIONS_URL = `${ZAI_CODING_BASE_URL}/chat/completions`;
export const ZAI_MODEL = 'glm-5.4';
export const QUICK_MAX_TOKENS = 800;
export const DEFAULT_MAX_TOKENS = 2400;

export function getZaiApiKey(env = {}) {
  return String(env.ZAI_API_KEY || env.ZAI_CODING_API_KEY || '').trim();
}

export function isZaiConfigured(env = {}) {
  return Boolean(getZaiApiKey(env));
}

export function messagesHaveFileAttachments(messages = []) {
  return messages.some(message => {
    const content = message?.content;
    return Array.isArray(content) && content.some(part => part?.type === 'file');
  });
}

export function canUseZai(modalities = ['text'], messages = []) {
  return modalities.every(type => type === 'text') && !messagesHaveFileAttachments(messages);
}

export function maxTokensForTask(task) {
  return task === 'quick' ? QUICK_MAX_TOKENS : DEFAULT_MAX_TOKENS;
}

/** OpenRouter unified reasoning controls. `openrouter/free` omits the field. */
export function openRouterReasoningForTask(task, model) {
  if (model === 'openrouter/free') return undefined;
  if (task === 'quick') return { effort: 'none', exclude: true };
  return { exclude: true };
}

export function openRouterInferenceParams(task, model) {
  const reasoning = openRouterReasoningForTask(task, model);
  return {
    temperature: 0.65,
    max_tokens: maxTokensForTask(task),
    ...(reasoning ? { reasoning, include_reasoning: false } : {}),
  };
}

/**
 * GLM-5.4 thinking cannot be disabled; quick queries use the lowest supported effort.
 * @see https://docs.z.ai/api-reference/llm/chat-completion
 */
export function zaiInferenceParams(task) {
  return {
    temperature: 0.65,
    max_tokens: maxTokensForTask(task),
    thinking: { type: 'enabled' },
    reasoning_effort: task === 'quick' ? 'low' : 'high',
  };
}

export function publicZaiHealth(env = {}) {
  const configured = isZaiConfigured(env);
  return {
    configured,
    model: configured ? ZAI_MODEL : null,
    endpoint: ZAI_CODING_BASE_URL,
  };
}
