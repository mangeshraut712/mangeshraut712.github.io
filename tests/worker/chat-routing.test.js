import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../../workers/assistme-chat/src/index.js';

const models = [
  ['nvidia/nemotron-3-ultra-550b-a55b:free', ['text']],
  ['nvidia/nemotron-3.5-lightning:free', ['text']],
  ['cohere/north-mini-code:free', ['text']],
  ['google/gemma-4-26b-a4b-it:free', ['text', 'image', 'video']],
  ['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', ['text', 'image', 'audio', 'video']],
].map(([id, inputs]) => ({
  id,
  architecture: { input_modalities: inputs, output_modalities: ['text'] },
  pricing: { prompt: '0', completion: '0' },
}));
models.push({
  id: 'google/gemini-3.8-flash',
  architecture: {
    input_modalities: ['text', 'image', 'audio', 'video'],
    output_modalities: ['text'],
  },
  pricing: { prompt: '0.0000015', completion: '0.000004' },
});
const env = { OPENROUTER_API_KEY: 'test-only-placeholder', OPENROUTER_PAID_FALLBACK: 'true' };
const request = body =>
  new Request('https://example.com/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const dataUrl = mime => `data:${mime};base64,${Buffer.from('fixture').toString('base64')}`;
const originalFetch = globalThis.fetch;
let calls = [];
let callUrls = [];
let failFirst = false;
let failZai = false;
let cancelObserved = false;
let stall = false;
globalThis.fetch = async (url, options) => {
  const urlStr = String(url);
  if (urlStr.endsWith('/models')) return Response.json({ data: models });
  if (urlStr.includes('openrouter.ai/api/v1/key')) {
    return Response.json({ data: { label: 'test' } });
  }
  if (urlStr.includes('api.github.com/users/')) {
    return Response.json({ login: 'mangeshraut712', public_repos: 42 });
  }
  try {
    const parsedUrl = new URL(urlStr);
    const host = parsedUrl.hostname;
    if (host === 'news.google.com' || host === 'wikipedia.org' || host.endsWith('.wikipedia.org')) {
      return new Response(
        '<rss><channel><item><title>Mock Real-Time Tech Headline</title><link>https://example.com/news</link><pubDate>Fri, 02 Oct 2026 12:00:00 GMT</pubDate><description>Verified contemporary tech update</description></item></channel></rss>',
        { status: 200 }
      );
    }
  } catch (_e) {
    // Relative path or invalid URL
  }
  const body = typeof options?.body === 'string' ? JSON.parse(options.body) : {};
  calls.push(body);
  callUrls.push(urlStr);
  if (failZai && urlStr.includes('api.z.ai')) {
    return new Response('Coding Plan quota', { status: 429 });
  }
  if (failFirst && calls.length === 1) return new Response('Provider quota', { status: 429 });
  if (stall)
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(
            new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Beginning"}}]}\n')
          );
        },
        cancel() {
          cancelObserved = true;
        },
      })
    );
  if (!body.stream) {
    return Response.json({
      model: 'actual/provider-model',
      provider: 'Test Provider',
      choices: [{ message: { content: 'Verified response.' } }],
      usage: { completion_tokens: 9, cost: 0 },
    });
  }
  const events = [
    {
      model: 'actual/provider-model',
      provider: 'Test Provider',
      choices: [{ delta: { content: 'Verified response.' } }],
    },
    { usage: { completion_tokens: 9, cost: 0 }, choices: [{ finish_reason: 'stop' }] },
  ];
  return new Response(events.map(e => `data: ${JSON.stringify(e)}`).join('\n'));
};
process.on('exit', () => {
  globalThis.fetch = originalFetch;
});

for (const [type, mime, expected] of [
  ['image', 'image/png', 'google/gemma-4-26b-a4b-it:free'],
  ['video', 'video/mp4', 'google/gemma-4-26b-a4b-it:free'],
  ['audio', 'audio/wav', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'],
  ['pdf', 'application/pdf', 'nvidia/nemotron-3-ultra-550b-a55b:free'],
]) {
  test(`${type} attachment reaches a compatible model and preserves actual stream metadata`, async () => {
    calls = [];
    const response = await worker.fetch(
      request({
        message: 'Explain this attachment in detail.',
        attachments: [{ src: dataUrl(mime), name: `test.${type}` }],
        model: 'client/injected-model',
      }),
      env,
      {}
    );
    const frames = (await response.text()).trim().split('\n').map(JSON.parse);
    assert.equal(calls[0].model, expected);
    const done = frames.find(e => e.type === 'done');
    assert.equal(done.metadata.model, 'actual/provider-model');
    assert.equal(done.metadata.tokens, 9);
    assert.equal(done.metadata.cost, 0);
    assert.equal(done.full_content, 'Verified response.');
    if (type === 'pdf') assert.equal(calls[0].plugins[0].pdf.engine, 'cloudflare-ai');
  });
}
test('text tasks select different specialists and recover from provider quota', async () => {
  calls = [];
  failFirst = true;
  const response = await worker.fetch(
    request({ message: 'Debug this JavaScript function.', stream: true }),
    env,
    {}
  );
  const frames = (await response.text()).trim().split('\n').map(JSON.parse);
  assert.equal(calls[0].model, 'nvidia/nemotron-3-ultra-550b-a55b:free');
  assert.equal(calls[1].model, 'nvidia/nemotron-3.5-lightning:free');
  assert.equal(frames.at(-1).metadata.source, 'OpenRouter');
  failFirst = false;
});

test('quick factual queries route to Lightning for fast, token-efficient responses', async () => {
  calls = [];
  const response = await worker.fetch(
    request({ message: 'who is apple ceo?', stream: true }),
    env,
    {}
  );
  const frames = (await response.text()).trim().split('\n').map(JSON.parse);
  assert.equal(calls[0].model, 'nvidia/nemotron-3.5-lightning:free');
  assert.deepEqual(calls[0].reasoning, { effort: 'none', exclude: true });
  assert.equal(calls[0].include_reasoning, false);
  assert.equal(calls[0].max_tokens, 800);
  assert.equal(frames.at(-1).metadata.source, 'OpenRouter');
});
test('malformed and oversized attachments are rejected, never silently discarded', async () => {
  for (const src of [
    'https://example.com/untrusted.png',
    'data:image/png;base64,' + 'A'.repeat(8_000_000),
  ]) {
    const response = await worker.fetch(
      request({ message: 'Describe this', attachments: [{ src }] }),
      env,
      {}
    );
    assert.equal(response.status, 400);
  }
});
test('device Stop cancels the upstream stream and avoids a replacement answer', async () => {
  calls = [];
  stall = true;
  const response = await worker.fetch(request({ message: 'Explain streaming in depth.' }), env, {});
  const reader = response.body.getReader();
  await reader.read();
  // Wait for provider stream activation rather than an arbitrary time delay.
  while (!calls.length) await new Promise(resolve => setImmediate(resolve));
  await reader.read();
  await reader.cancel();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(cancelObserved);
  stall = false;
});

test('contemporary news query activates live search and attaches live grounding metadata', async () => {
  calls = [];
  const response = await worker.fetch(
    request({ message: 'What is the latest news about OpenAI and Apple?', stream: true }),
    env,
    {}
  );
  const frames = (await response.text()).trim().split('\n').map(JSON.parse);
  const done = frames.find(e => e.type === 'done');
  assert.ok(done, 'Stream finished with done frame');
  assert.equal(done.metadata.live_grounded, true);
  assert.ok(done.metadata.live_sources > 0);
  const systemMessage = calls[0].messages.find(m => m.role === 'system');
  assert.ok(!systemMessage.content.includes('Mock Real-Time Tech Headline'));
  assert.ok(
    calls[0].messages.some(
      m => m.role === 'user' && m.content.includes('Mock Real-Time Tech Headline')
    )
  );
  assert.equal(done.metadata.sources[0].url, 'https://example.com/news');
});

test('audio fails safely without paid recovery after a free-provider limit', async () => {
  calls = [];
  failFirst = true;
  const response = await worker.fetch(
    request({
      message: 'Transcribe the spoken sentence exactly.',
      messages: [{ role: 'user', content: 'Earlier conversation context.' }],
      attachments: [{ src: dataUrl('audio/wav'), name: 'speech.wav' }],
    }),
    env,
    {}
  );
  await response.text();
  assert.equal(calls[0].model, 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].messages.at(-1).content[1].type, 'input_audio');
  failFirst = false;
});

test('cors allows loopback and production origins and rejects lookalike hosts', async () => {
  for (const origin of [
    'http://localhost:4000',
    'http://127.0.0.1:8001',
    'https://mangeshrautarchive.vercel.app',
    'https://mangeshraut712.github.io',
  ]) {
    const response = await worker.fetch(
      new Request('https://example.com/api/health', {
        method: 'OPTIONS',
        headers: { Origin: origin },
      }),
      env,
      {}
    );
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  }

  for (const origin of [
    'https://localhost.evil.example',
    'https://evil-localhost.com',
    'https://127.0.0.1.attacker.example',
    'https://not-allowed.example',
  ]) {
    const response = await worker.fetch(
      new Request('https://example.com/api/health', {
        method: 'OPTIONS',
        headers: { Origin: origin },
      }),
      env,
      {}
    );
    assert.equal(response.headers.get('access-control-allow-origin'), null, origin);
  }
});

test('github profile route returns user profile data', async () => {
  const response = await worker.fetch(
    new Request('https://example.com/api/github/profile'),
    env,
    {}
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.success, true);
  assert.equal(data.data.login, 'mangeshraut712');
});

test('paid flags and client overrides cannot enable paid models or search', async () => {
  calls = [];
  const response = await worker.fetch(
    request({
      message: 'Compare recent AI models and research their trade-offs.',
      model: 'openrouter/fusion',
      stream: true,
    }),
    { ...env, OPENROUTER_MODEL: 'paid/model', OPENROUTER_FUSION_ENABLED: 'true' },
    {}
  );
  await response.text();
  assert.ok(calls.length > 0);
  for (const call of calls) {
    assert.ok(call.model.endsWith(':free') || call.model === 'openrouter/free');
    assert.deepEqual(call.provider.max_price, { prompt: 0, completion: 0 });
    assert.equal(call.tools, undefined);
    assert.deepEqual(call.plugins, []);
  }
});

test('configured credentials cannot enable paid speech', async () => {
  calls = [];
  const response = await worker.fetch(
    new Request('https://example.com/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello' }),
    }),
    env,
    {}
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).fallback, 'browser-speechSynthesis');
  assert.equal(calls.length, 0);
});

test('local fallback answers Nue Health by article, not Whoop biometrics', async () => {
  const response = await worker.fetch(
    request({ message: 'What does the Nue Health Field Notes say about trust?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.model, 'edge-local');
  assert.match(data.answer, /Nue Health Field Notes/i);
  assert.match(data.answer, /November 23, 2026/);
  assert.doesNotMatch(data.answer, /Whoop/);
});

test('local fallback still answers Whoop health questions with biometrics', async () => {
  const response = await worker.fetch(
    request({ message: 'How is his Whoop recovery and health?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.answer, /Whoop/);
  assert.doesNotMatch(data.answer, /Nue Health/);
});

test('local fallback reports both Razorpay issue and publication dates', async () => {
  const response = await worker.fetch(
    request({ message: 'When was the Razorpay Vulcan article published?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.answer, /Razorpay Vulcan/);
  assert.match(data.answer, /August 18, 2026/);
  assert.match(data.answer, /September 10, 2026/);
});

test('local fallback does not treat continue-health wording as the Nue Health article', async () => {
  const response = await worker.fetch(
    request({ message: 'How do I continue health recovery?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.answer, /Whoop/);
  assert.doesNotMatch(data.answer, /Nue Health Field Notes/);
});

test('local fallback matches hyphenated nue-health phrasing as the article', async () => {
  const response = await worker.fetch(
    request({ message: 'Summarize the nue-health field notes', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.answer, /Nue Health Field Notes/i);
  assert.doesNotMatch(data.answer, /Whoop/);
});

test('deep reasoning queries keep traces excluded without forcing effort none', async () => {
  calls = [];
  const response = await worker.fetch(
    request({ message: 'Compare recent AI models and research their trade-offs.', stream: true }),
    env,
    {}
  );
  await response.text();
  assert.equal(calls[0].reasoning.exclude, true);
  assert.equal(calls[0].reasoning.effort, undefined);
  assert.equal(calls[0].max_tokens, 2400);
});

test('Z.AI Coding Plan glm-5.4 is preferred for text when the Worker key is present', async () => {
  calls = [];
  callUrls = [];
  const response = await worker.fetch(
    request({ message: 'who is apple ceo?', stream: false }),
    { ...env, ZAI_API_KEY: 'zai-test-only-placeholder' },
    {}
  );
  const data = await response.json();
  assert.equal(callUrls[0], 'https://api.z.ai/api/coding/paas/v4/chat/completions');
  assert.equal(calls[0].model, 'glm-5.4');
  assert.equal(calls[0].reasoning_effort, 'low');
  assert.equal(calls[0].thinking.type, 'enabled');
  assert.equal(data.source, 'Z.AI');
  assert.equal(data.model, 'actual/provider-model');
});

test('Z.AI quota errors fall back to OpenRouter free models', async () => {
  calls = [];
  callUrls = [];
  failZai = true;
  const response = await worker.fetch(
    request({ message: 'who is apple ceo?', stream: true }),
    { ...env, ZAI_API_KEY: 'zai-test-only-placeholder' },
    {}
  );
  const frames = (await response.text()).trim().split('\n').map(JSON.parse);
  failZai = false;
  assert.equal(callUrls[0], 'https://api.z.ai/api/coding/paas/v4/chat/completions');
  assert.equal(calls[1].model, 'nvidia/nemotron-3.5-lightning:free');
  assert.equal(frames.at(-1).metadata.source, 'OpenRouter');
});

test('missing Z.AI key keeps OpenRouter free routing', async () => {
  calls = [];
  callUrls = [];
  const response = await worker.fetch(
    request({ message: 'who is apple ceo?', stream: true }),
    env,
    {}
  );
  await response.text();
  assert.ok(callUrls.every(url => url.includes('openrouter.ai')));
  assert.equal(calls[0].model, 'nvidia/nemotron-3.5-lightning:free');
});

test('chat health reports Z.AI availability without leaking secrets', async () => {
  const secret = 'zai-test-only-placeholder';
  const response = await worker.fetch(
    new Request('https://example.com/api/chat/health'),
    { ...env, ZAI_API_KEY: secret },
    {}
  );
  const data = await response.json();
  const serialized = JSON.stringify(data);
  assert.equal(data.zai.configured, true);
  assert.equal(data.zai.model, 'glm-5.4');
  assert.equal(data.zai.endpoint, 'https://api.z.ai/api/coding/paas/v4');
  assert.equal(data.model, 'glm-5.4');
  assert.doesNotMatch(serialized, new RegExp(secret));
  assert.equal(data.zai.key, undefined);
});

test('local fallback reports current Pune base without dropping IoasiZ Piscataway facts', async () => {
  const location = await worker.fetch(
    request({ message: 'Where is Mangesh currently based?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  const locationData = await location.json();
  assert.match(locationData.answer, /Pune, India/);
  assert.match(locationData.answer, /H-1B/);

  const experience = await worker.fetch(
    request({ message: 'What was his IoasiZ experience?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  const experienceData = await experience.json();
  assert.match(experienceData.answer, /IoasiZ/);
  assert.match(experienceData.answer, /Piscataway/);
});

test('PDF attachments stay on the OpenRouter parser path when Z.AI is configured', async () => {
  calls = [];
  callUrls = [];
  const response = await worker.fetch(
    request({
      message: 'Summarize this PDF.',
      attachments: [{ src: dataUrl('application/pdf'), name: 'notes.pdf' }],
      stream: true,
    }),
    { ...env, ZAI_API_KEY: 'zai-test-only-placeholder' },
    {}
  );
  await response.text();
  assert.ok(callUrls.length > 0);
  assert.ok(callUrls.every(url => url.includes('openrouter.ai')));
  assert.equal(calls[0].model.endsWith(':free') || calls[0].model === 'openrouter/free', true);
  assert.equal(calls[0].plugins[0].pdf.engine, 'cloudflare-ai');
});

test('capped quick streams keep the partial answer instead of retrying later hops', async t => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  let attempts = 0;
  globalThis.fetch = async url => {
    const urlStr = String(url);
    if (urlStr.endsWith('/models')) return Response.json({ data: models });
    if (!urlStr.includes('/chat/completions')) {
      return new Response('<rss></rss>', { status: 200 });
    }
    attempts += 1;
    return new Response(
      `data: ${JSON.stringify({
        choices: [{ delta: { content: 'Capped quick answer.' }, finish_reason: 'length' }],
      })}\n`
    );
  };
  const response = await worker.fetch(
    request({ message: 'who is apple ceo?', stream: true }),
    env,
    {}
  );
  const frames = (await response.text()).trim().split('\n').map(JSON.parse);
  assert.equal(attempts, 1);
  assert.equal(
    frames.some(frame => frame.type === 'reset'),
    false
  );
  assert.equal(frames.at(-1).full_content, 'Capped quick answer.');
  assert.equal(frames.at(-1).metadata.finish_reason, 'length');
});

test('campus and section location questions keep education or contact answers', async () => {
  const campus = await worker.fetch(
    request({ message: 'Where is the Drexel campus located?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  const campusData = await campus.json();
  assert.match(campusData.answer, /Drexel University/);
  assert.doesNotMatch(campusData.answer, /Pune, India/);

  const contact = await worker.fetch(
    request({ message: 'Where is the contact section located?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  const contactData = await contact.json();
  assert.match(contactData.answer, /mbr63@drexel.edu/);
  assert.doesNotMatch(contactData.answer, /Pune, India/);

  const project = await worker.fetch(
    request({ message: 'Where is the HindAI project located?', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  const projectData = await project.json();
  assert.match(projectData.answer, /HindAI/);
  assert.doesNotMatch(projectData.answer, /Pune, India/);
});

test('local fallback answers current-location and relocation questions with Pune and H-1B', async () => {
  for (const message of [
    'What is your current location?',
    "What's Mangesh's location?",
    'Are you open to relocation?',
    'Where are you currently based?',
    'Are you based in Pune?',
    'Where do you live?',
    'Where does Mangesh live?',
    'Where does he live?',
    'Do you live in Pune?',
    'Does Mangesh live in India?',
    'Does he live in Philadelphia?',
    'Is Mangesh based in Pune?',
    'Is he located in India?',
    'Are you based in Philadelphia?',
  ]) {
    const response = await worker.fetch(
      request({ message, stream: false }),
      { OPENROUTER_API_KEY: '' },
      {}
    );
    const data = await response.json();
    assert.match(data.answer, /Pune, India/, message);
    assert.match(data.answer, /H-1B/, message);
    assert.doesNotMatch(data.answer, /can't answer this question reliably/i, message);
  }
});

test('unscoped current-location questions do not trigger the Pune career answer', async () => {
  for (const message of [
    'What is the current location of the homepage hero?',
    "What is the current location of Drexel's campus?",
  ]) {
    const response = await worker.fetch(
      request({ message, stream: false }),
      { OPENROUTER_API_KEY: '' },
      {}
    );
    const data = await response.json();
    assert.doesNotMatch(data.answer, /Pune, India/, message);
    assert.doesNotMatch(data.answer, /H-1B/, message);
  }
});

test('this location wording does not match the his-location alternative', async () => {
  const response = await worker.fetch(
    request({ message: 'Describe this location briefly.', stream: false }),
    { OPENROUTER_API_KEY: '' },
    {}
  );
  const data = await response.json();
  assert.doesNotMatch(data.answer, /Pune, India/);
  assert.doesNotMatch(data.answer, /H-1B/);
});

test('assistant based-on questions do not trigger the location fallback', async () => {
  for (const message of ['Are you based on GPT?', 'You based that on the portfolio facts?']) {
    const response = await worker.fetch(
      request({ message, stream: false }),
      { OPENROUTER_API_KEY: '' },
      {}
    );
    const data = await response.json();
    assert.doesNotMatch(data.answer, /Pune, India/, message);
    assert.doesNotMatch(data.answer, /H-1B/, message);
  }
});

test('chat health stays configured when Z.AI is usable and OpenRouter auth fails', async t => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async url =>
    new Response('{}', { status: String(url).endsWith('/key') ? 401 : 200 });
  const response = await worker.fetch(
    new Request('https://example.com/api/chat/health'),
    { ...env, ZAI_API_KEY: 'zai-test-only-placeholder' },
    {}
  );
  const data = await response.json();
  assert.equal(data.online, true);
  assert.equal(data.local_only, false);
  assert.equal(data.provider_status, 'configured');
  assert.equal(data.zai.configured, true);
  assert.notEqual(data.provider_status, 'authentication_failed');
});
