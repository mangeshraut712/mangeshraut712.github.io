/**
 * Project case studies — single source for evidence rows, systems page, and static pages.
 */

import { formatDeployLighthouseGate, WEBMCP_TOOL_COUNT } from '../data/portfolio-public-data.js';
import { escapeHtml } from '../utils/escape-html.js';

const BRAND_TAGLINE = 'Production AI products with Apple-level engineering quality.';

export { BRAND_TAGLINE };

export const flagshipOssProjects = [
  {
    slug: 'portfolio',
    title: 'mangeshraut712.github.io',
    summary: 'Agentic portfolio with WebMCP, OpenRouter, public monitor',
    status: 'Production',
    href: 'case-studies/portfolio.html',
  },
  {
    slug: 'hindai',
    title: 'HindAI',
    summary: 'Indic learning + grounded scripture assistant (TypeScript)',
    status: 'Active',
    href: 'https://github.com/mangeshraut712/Hindai',
  },
  {
    slug: 'gravity',
    title: 'Gravity SaaS Agent',
    summary: 'Multi-tenant AI agents with MCP, WhatsApp, and billing',
    status: 'Active',
    href: 'https://github.com/mangeshraut712/Gravity-SaaS-Agent',
  },
  {
    slug: 'ai-ml-portfolio',
    title: 'ai-ml-portfolio',
    summary: 'Speech detection on synthetic clips: 95.38% clean F1 and 77.39% noisy F1',
    status: 'Active',
    href: 'https://github.com/mangeshraut712/ai-ml-portfolio',
  },
  {
    slug: 'agent-console',
    title: 'agent-console',
    summary: 'Replay a service incident and inspect the tools, evidence and recommended action',
    status: 'Active',
    href: 'https://github.com/mangeshraut712/agent-console',
  },
];

const projectNotes = [
  {
    slug: 'gravity',
    repoName: 'Gravity-SaaS-Agent',
    title: 'Gravity SaaS Agent',
    tagline: 'What happens when a customer sends the hundredth message?',
    source: 'blob/main/apps/dashboard/src/lib/billingPlans.ts',
    metrics: [
      ['Plans', '3'],
      ['Free per month', '100'],
      ['Pro per month', '5,000'],
      ['Burst window', '60 s'],
    ],
    problem:
      'A team can run several support agents under one subscription. A per-agent counter would give the same team a fresh allowance every time it adds an agent.',
    whyExistingFail:
      'The chat widget sees one conversation. Only the server can count messages across the account.',
    approach:
      'The chat route finds the owner, collects the agent IDs and counts message events for the billing month. The gateway also limits bursts over a rolling minute.',
    tradeoffs:
      'Counting events keeps usage traceable. Enforcing an exact cap under concurrent requests would require an atomic reservation.',
    results: [
      'The Free tier allows 100 messages per month and 10 per minute.',
      'The plan table also defines the limits for Pro and Business.',
    ],
    improvements: ['Test two agents competing for the last available message.'],
    stack: ['Next.js', 'Supabase', 'TypeScript', 'Express'],
  },
  {
    slug: 'ai-ml-portfolio',
    repoName: 'ai-ml-portfolio',
    title: 'Voice activity detection',
    tagline: 'How much speech detection accuracy survives background noise?',
    source: 'blob/main/labs/vad/MODEL_CARD.md',
    metrics: [
      ['Clean F1', '0.9538'],
      ['Noisy F1', '0.7739'],
      ['Frame', '30 ms'],
      ['Sample rate', '16 kHz'],
    ],
    problem:
      'A voice assistant needs to detect where speech starts and ends. A detector that works in a quiet room can miss speech in a noisy one.',
    whyExistingFail:
      'A single average hides the gap between clean and noisy clips. File processing time also includes work outside the classifier.',
    approach:
      'I used clips with known speech boundaries, added noise at three levels and scored frame decisions separately. The pipeline denoises audio, runs WebRTC and fills short gaps.',
    tradeoffs:
      'Synthetic clips give exact boundaries. Real conversations add interruptions, overlapping voices and uncertain labels.',
    results: [
      'Mean F1 fell by 0.1799 on the noisy split.',
      'The noisy score cleared the 0.75 gate by 0.0239. These figures describe synthetic clips.',
    ],
    improvements: ['Compare two independent human annotations on conversational audio.'],
    stack: ['Python', 'WebRTC', 'NumPy'],
  },
  {
    slug: 'agent-console',
    repoName: 'agent-console',
    title: 'Incident Desk',
    tagline: 'Follow a checkout slowdown from a service alert to the evidence behind a diagnosis.',
    source: 'blob/main/src/agent/incidents.ts',
    demoUrl: 'https://mangeshraut712.github.io/agent-console/',
    metrics: [
      ['Public mode', 'Replay'],
      ['Tool types', '4'],
      ['Model calls in replay', '0'],
      ['Trace format', 'NDJSON'],
    ],
    problem:
      'A plausible incident summary gives an on-call engineer little help if they cannot trace its claims back to service data.',
    whyExistingFail:
      'A final answer alone hides which tools the assistant used and which observations informed the verdict.',
    approach:
      'The replay walks through seeded Northwind incidents. The operator can compare service health, log results and runbook guidance with the diagnosis.',
    tradeoffs:
      'A fixed trace makes runs repeatable. Live provider quality needs a separate evaluation.',
    results: [
      'The static demo works without a model key.',
      'The scorecard checks the tools used and the evidence named in the verdict.',
    ],
    improvements: ['Compare two runs side by side and highlight the first differing tool result.'],
    stack: ['TypeScript', 'Next.js', 'WebSocket'],
  },
  {
    slug: 'cs336-training',
    repoName: 'Stanford-CS336',
    title: 'Training a small language model',
    tagline:
      'Two self-study runs show why a loss number needs the training configuration beside it.',
    source: 'tree/main/assignments/assignment1-basics/artifacts/experiments',
    metrics: [
      ['TinyStories loss', '2.068'],
      ['OWT loss', '5.376'],
      ['Batch size', '32'],
      ['Context', '256'],
    ],
    problem:
      'The two runs finished at different validation losses. Which differences in the experiment could explain the gap?',
    whyExistingFail:
      'The corpora, tokenizers and training budgets differ. Comparing the final losses alone cannot isolate a cause.',
    approach:
      'I saved the training arguments and the final summary for each run. Multiplying batch size by context length gives 8,192 tokens per step.',
    tradeoffs:
      'The summaries are small enough to inspect on GitHub. They cannot reconstruct a learning curve between evaluations.',
    results: [
      'TinyStories used a 10,000-token vocabulary over 2,500 steps and processed 20,480,000 tokens.',
      'OpenWebText used a 32,000-token vocabulary over 2,000 steps and processed 16,384,000 tokens.',
    ],
    improvements: ['Repeat with a shared tokenizer and matched token budgets.'],
    stack: ['Python', 'PyTorch', 'BPE'],
  },
  {
    slug: 'merge-guide',
    repoName: 'mangeshs-merge-guide',
    title: 'PR triage in the Merge Guide',
    tagline: 'Decide whether a pull request needs a fix, another review or time.',
    source: 'blob/main/skills/oss-contribution-insights/scripts/open_pr_triage.py',
    metrics: [
      ['Input', 'GitHub'],
      ['Query', 'GraphQL'],
      ['Output', 'Triage'],
      ['Mode', 'Read only'],
    ],
    problem:
      'A pull request with no visible comments can still be waiting on a review or have an incomplete thread list.',
    whyExistingFail:
      'A green build says little about whether the reviewer has seen the latest revision.',
    approach:
      'The helper reads review decisions and discussion threads alongside checks. It follows result pages and stops with an error if GitHub returns a missing or repeated cursor.',
    tradeoffs:
      'Stopping on incomplete data can require another query. It keeps a partial response from looking like a complete list.',
    results: [
      'The report distinguishes a pending review from a request for another review after changes.',
      'Tests cover a normal second page and a cursor that repeats after an intervening page.',
    ],
    improvements: ['Show changes since the last triage run.'],
    stack: ['Python', 'GraphQL', 'GitHub CLI'],
  },
  {
    slug: 'repair-proof',
    repoName: 'repair-proof',
    title: 'Repair Proof',
    tagline: 'Separate a policy decision from proof that a patch works.',
    source: 'blob/main/docs/evaluation-all.json',
    metrics: [
      ['Authored cases', '20'],
      ['Repairs accepted', '12/12'],
      ['Unsafe edits rejected', '8/8'],
      ['Live calls', '0'],
    ],
    problem: 'A proposed fix may cite a real log line and still fail to repair the program.',
    whyExistingFail:
      'Counting accepted proposals as successful repairs mixes policy decisions with execution results.',
    approach:
      'Offline replay checks authored proposals against the fixture and records the decision and citation IDs. The report leaves unmeasured execution and model fields empty.',
    tradeoffs:
      'The fixtures are visible in the repository. They support regression testing, while generalization calls for a separate blinded evaluation.',
    results: [
      'The policy accepted all 12 repairable fixtures and rejected all eight adversarial fixtures.',
      'The 20 cases include holdouts. These figures measure policy behavior only.',
    ],
    improvements: ['Collect independent before-and-after evidence for a larger set of repairs.'],
    stack: ['Python', 'FastAPI', 'Pydantic'],
  },
  {
    slug: 'votedine',
    repoName: 'VoteDine',
    title: 'VoteDine',
    tagline: 'Keep a group dinner vote understandable while several people are choosing.',
    source: 'blob/main/backend/src/socket/handlers.ts',
    demoUrl: 'https://mangeshraut712.github.io/VoteDine/',
    metrics: [
      ['Room code', '8 chars'],
      ['Updates', 'Socket.IO'],
      ['Public site', 'Demo'],
      ['Storage', 'Prisma'],
    ],
    problem:
      'When two diners vote at the same time, each browser needs the same tally for the room.',
    whyExistingFail:
      'A counter that only tracks local clicks cannot account for votes from other guests.',
    approach:
      'The server updates the vote for the signed-in diner, recomputes the restaurant total and broadcasts the result to the room.',
    tradeoffs:
      'The static demo lets visitors try a sample room. Shared voting needs the API, database and socket server.',
    results: [
      'Room updates carry a restaurant ID and a vote total.',
      'The browser can replace a displayed count without adding the same vote twice.',
    ],
    improvements: [
      'Refresh the room after reconnecting and test votes that arrive during the refresh.',
    ],
    stack: ['Next.js', 'Socket.IO', 'Prisma'],
  },
  {
    slug: 'assistme-voice',
    repoName: 'AssistMe-VirtualAssistant',
    title: 'AssistMe voice sessions',
    tagline: 'What if microphone permission arrives after the user closes the voice panel?',
    source: 'blob/main/src/components/features/AdvancedVoiceMode.jsx',
    demoUrl: 'https://mangeshraut712.github.io/AssistMe-VirtualAssistant/',
    metrics: [
      ['Browser UI', 'React'],
      ['Input', 'Voice'],
      ['Silence delay', '2.5 s'],
      ['Test mode', 'Mocked'],
    ],
    problem:
      'A user can close the voice panel while the browser is waiting for microphone permission. The browser may then return an audio stream to a session that has ended.',
    whyExistingFail: 'Cleanup at close time can only release tracks that already exist.',
    approach:
      'I tested a delayed permission response by closing the panel first, then resolving the request with a mock audio track. Session ownership determines whether a callback can use the stream.',
    tradeoffs:
      'A simulated browser makes the timing repeatable. Physical microphones and browser permission prompts need device testing.',
    results: [
      'The regression test checks that a late track is stopped exactly once.',
      'A second test checks that late recognition results cannot schedule a new silence timer after stop.',
    ],
    improvements: [
      'Repeat the close and reopen sequence with physical microphones across browsers.',
    ],
    stack: ['React', 'Web Speech API', 'Vitest'],
  },
].map(study => {
  const repoUrl = 'https://github.com/mangeshraut712/' + study.repoName;
  return {
    ...study,
    repoUrl,
    sourceUrl: repoUrl + '/' + study.source,
    metrics: study.metrics.map(([label, value]) => ({ label, value })),
  };
});

export const caseStudies = [
  {
    slug: 'portfolio',
    repoName: 'mangeshraut712.github.io',
    title: 'Agentic Portfolio',
    tagline: BRAND_TAGLINE,
    demoUrl: 'https://mangeshraut712.github.io/mangeshrautarchive/',
    repoUrl: 'https://github.com/mangeshraut712/mangeshraut712.github.io',
    blogId: null,
    blogHref: 'index.html#blog',
    videoUrl: 'https://www.youtube.com/@mangeshraut71298',
    videoLabel: 'Walkthrough on YouTube',
    metrics: [
      { label: 'WebMCP tools', value: String(WEBMCP_TOOL_COUNT) },
      { label: 'Lighthouse CI gate', value: formatDeployLighthouseGate() },
      { label: 'Browser actions', value: 'Local' },
      { label: 'Monitor sections', value: '15' },
    ],
    problem:
      'Recruiters need to understand a builder in 30 seconds, but most portfolios are static resumes with stock themes and no proof of production AI craft.',
    whyExistingFail:
      'Template sites hide architecture, chatbots are generic wrappers, and GitHub grids do not tell a product story or show operational maturity.',
    approach:
      'Dual-host static SPA + FastAPI on Vercel, local-first WebMCP for instant actions, OpenRouter only when site knowledge cannot answer, public monitor for ops proof.',
    tradeoffs:
      'GH Pages visitors pay a cross-origin API hop; local regex/tools handle navigation so LLM latency does not block core flows.',
    results: [
      `${WEBMCP_TOOL_COUNT} deterministic WebMCP tools — navigate, filter projects, music scrobbles, resume, theme`,
      `Lighthouse ${formatDeployLighthouseGate()} deploy CI gate on built dist`,
      'Public System monitor with 15 diagnostic sections',
      'Technical blog posts with structured field-note workflows',
      'WWDC26 liquid glass across home, travel, monitor, blog, systems',
      'Per-project case studies with architecture diagrams and evidence rows',
    ],
    improvements: [
      'Eval harness for AssistMe tool-calling accuracy',
      'Dedicated 90s product walkthrough video per flagship project',
      'Expand OSS line to MCP server + eval harness repos',
    ],
    stack: ['FastAPI', 'OpenRouter', 'esbuild', 'Playwright', 'WebMCP', 'Vercel', 'GitHub Pages'],
    architectureAnchor: 'systems.html#architecture-dual-host',
  },
  {
    slug: 'hindai',
    repoName: 'Hindai',
    title: 'HindAI — Grounded Philosophy Assistant',
    tagline: 'Show RAG, don’t claim RAG.',
    demoUrl: 'https://mangeshraut712.github.io/Hindai/',
    repoUrl: 'https://github.com/mangeshraut712/Hindai',
    blogId: 'google-io-2026-developer-insights',
    blogHref: 'blog/google-io-2026-developer-insights.html',
    videoUrl: 'https://www.youtube.com/@mangeshraut71298',
    videoLabel: 'AI project demos',
    metrics: [
      { label: 'Base model', value: 'Gemma' },
      { label: 'Retrieval', value: 'Grounded RAG' },
      { label: 'Citations', value: 'Per answer' },
      { label: 'Safety', value: 'Bounded scope' },
    ],
    problem:
      'General chatbots hallucinate on niche cultural and philosophical corpora. Users need grounded answers with traceable sources, not confident-sounding fiction.',
    whyExistingFail:
      'Raw LLM prompts lack retrieval boundaries; generic RAG stacks ignore tone, safety, and citation UX for sensitive knowledge domains.',
    approach:
      'Gemma LLM + curated Indian philosophy corpus, retrieval with source snippets, response templates that surface citations, and explicit scope limits on sensitive topics.',
    tradeoffs:
      'Smaller open models reduce cost and latency but need tighter retrieval; breadth is traded for depth and trust in a focused domain.',
    results: [
      'Conversational UX for exploring Indian knowledge systems',
      'Grounded answers with visible source citations',
      'Gemma-based pipeline suitable for private/low-latency deployment',
      'Informed by hybrid local/cloud AI architecture from production portfolio work',
    ],
    improvements: [
      'Public demo with indexed document count and latency metrics',
      'pgvector-backed corpus with eval set for citation accuracy',
      'Open-source retrieval + eval harness repository',
    ],
    stack: ['Gemma', 'Python', 'RAG', 'FastAPI', 'Vector search'],
    architectureAnchor: 'systems.html#architecture-assistme',
  },
  {
    slug: 'ces-energy',
    repoName: null,
    title: 'CES Energy Analytics Platform',
    tagline: 'Measurable impact at enterprise scale.',
    demoUrl: 'https://ces-ltd.com',
    repoUrl: null,
    blogId: null,
    blogHref: 'index.html#experience',
    videoUrl: null,
    videoLabel: null,
    metrics: [
      { label: 'Dashboard latency', value: '-40%' },
      { label: 'Deploy speed', value: '+35%' },
      { label: 'ML forecast accuracy', value: '+25%' },
      { label: 'Stack', value: 'Java/AWS' },
    ],
    problem:
      'Energy operators need fast dashboards and reliable forecasts, but legacy monoliths and slow deploy cycles blocked iteration on analytics features.',
    whyExistingFail:
      'Thick clients with unoptimized APIs, manual deployments, and ML models without feature engineering discipline could not keep pace with operator needs.',
    approach:
      'Java Spring Boot REST APIs with query optimization, AngularJS dashboards, AWS Lambda/EC2 + Terraform IaC, Dockerized Jenkins CI/CD, Python LSTM forecasting with TensorFlow.',
    tradeoffs:
      'Continued AngularJS reduced rewrite risk but constrained component modernization; cloud orchestration added ops complexity for 35% deploy gains.',
    results: [
      '40% reduction in dashboard data rendering latency via REST optimization',
      '35% faster deployments through Dockerized Jenkins + Terraform IaC',
      '25% improvement in demand forecast accuracy with LSTM + feature engineering',
      'Marketing redesign concept (Next.js + Three.js) for public-facing energy intelligence story',
    ],
    improvements: [
      'Gradual frontend migration path off legacy AngularJS',
      'Real-time streaming layer for operator alerts',
      'Unified observability across Java + Python services',
    ],
    stack: ['Java Spring Boot', 'AngularJS', 'AWS', 'Terraform', 'TensorFlow', 'Next.js'],
    architectureAnchor: 'systems.html#architecture-build',
  },
  {
    slug: 'assistme-va',
    repoName: null,
    title: 'AssistMe (portfolio assistant)',
    tagline: 'Voice + chat assistant shipping inside the live portfolio stack.',
    demoUrl: 'https://mangeshraut712.github.io/mangeshrautarchive/',
    repoUrl: 'https://github.com/mangeshraut712/mangeshraut712.github.io',
    blogId: null,
    blogHref: 'case-studies/portfolio.html',
    videoUrl: 'https://www.youtube.com/@mangeshraut71298',
    videoLabel: 'Demo channel',
    metrics: [
      { label: 'Modalities', value: 'Voice + text' },
      { label: 'Backend', value: 'FastAPI + Worker' },
      { label: 'Frontend', value: 'Vanilla ESM' },
      { label: 'Hosts', value: 'Pages + Edge' },
    ],
    problem:
      'Users want an assistant that researches, speaks, and acts — not a single chat box with no tools or voice path.',
    whyExistingFail:
      'Most tutorials stop at prompt wrappers; they skip voice UX, tool routing, streaming, and deployable full-stack boundaries.',
    approach:
      'AssistMe now ships inside mangeshrautarchive: OpenRouter-backed chat, Voice Mode, WebMCP tools, and Cloudflare Worker fallbacks for GitHub Pages.',
    tradeoffs:
      'Voice adds latency and browser permission friction; tool breadth is capped to keep reliability high on consumer hardware.',
    results: [
      'Live AssistMe on GitHub Pages with edge API fallback',
      'Voice Mode and research/tool pathways in one product surface',
      'Same assistant patterns reused across portfolio monitor and chatbot UX',
    ],
    improvements: [
      'Eval harness for AssistMe tool-calling accuracy',
      'Unified model router policy across chat and voice lanes',
      'Automated eval suite for tool-call success rate',
    ],
    stack: ['Vanilla JS', 'FastAPI', 'OpenRouter', 'Cloudflare Workers', 'WebMCP'],
    architectureAnchor: 'systems.html#architecture-assistme',
  },
  {
    slug: 'bug-tracker',
    repoName: null,
    title: 'Bug Reporting System',
    tagline: 'Full-stack product engineering — historical portfolio case study.',
    demoUrl: null,
    repoUrl: null,
    blogId: null,
    blogHref: 'index.html#projects',
    videoUrl: null,
    videoLabel: null,
    metrics: [
      { label: 'API', value: 'Django REST' },
      { label: 'DB', value: 'PostgreSQL' },
      { label: 'UI', value: 'React' },
      { label: 'Ops', value: 'Docker' },
    ],
    problem:
      'Engineering teams need a lightweight bug tracker with role-aware workflows, not spreadsheets or heavyweight enterprise tools.',
    whyExistingFail:
      'Spreadsheets lack status workflows; Jira is heavy for small teams; tutorial apps skip auth, Docker, and production schema design.',
    approach:
      'Django REST Framework API with PostgreSQL, React UI, and Dockerized services. The public GitHub repo for this demo was retired; the engineering story remains as a case study.',
    tradeoffs:
      'Chose proven Django admin patterns over microservices — faster delivery, simpler ops for portfolio scale.',
    results: [
      'Shipped create/update/status workflows with Dockerized local dev',
      'Clear separation between API models and React presentation layer',
      'Patterns informed later full-stack client and SaaS work',
    ],
    improvements: [
      'Realtime notifications via WebSockets',
      'GitHub issue sync for OSS teams',
      'Case-study video walkthrough',
    ],
    stack: ['Django', 'DRF', 'PostgreSQL', 'React', 'Docker'],
    architectureAnchor: 'systems.html#architecture-build',
  },
  ...projectNotes,
];

const caseStudyBySlug = Object.fromEntries(caseStudies.map(cs => [cs.slug, cs]));
const caseStudyByRepo = {};
for (const cs of caseStudies) {
  if (cs.repoName) {
    caseStudyByRepo[cs.repoName] = cs;
  }
}

export function getCaseStudyBySlug(slug) {
  return caseStudyBySlug[slug] || null;
}

export function getCaseStudyByRepo(repoName) {
  return caseStudyByRepo[repoName] || null;
}

export function getCaseStudyPageHref(slug) {
  return `case-studies/${slug}.html`;
}

export function normalizeExternalUrl(raw) {
  if (!raw) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^https?:\/\//i.test(value)) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeArchitectureHref(raw) {
  const fallback = 'systems.html#architecture';
  if (!raw) return fallback;
  const value = String(raw).trim();
  if (!/^systems\.html#[a-z0-9-]+$/i.test(value)) return fallback;
  return value;
}

export function getCaseStudyEvidenceLinks(cs) {
  if (!cs) return [];
  return [
    { label: 'Repo', href: normalizeExternalUrl(cs.repoUrl) },
    { label: 'Demo', href: normalizeExternalUrl(cs.demoUrl) },
    {
      label: 'Architecture',
      href: cs.sourceUrl
        ? getCaseStudyPageHref(cs.slug) + '#architecture'
        : sanitizeArchitectureHref(cs.architectureAnchor),
    },
    { label: 'Story', href: cs.slug ? getCaseStudyPageHref(cs.slug) : null },
  ];
}

export function renderEvidenceRowHtml(items, ariaLabel) {
  const renderLink = (label, href) => {
    if (!href) {
      return `<span class="project-evidence-link is-unavailable" aria-disabled="true">${escapeHtml(label)}</span>`;
    }
    const external = /^https?:\/\//i.test(href);
    return `<a class="project-evidence-link" href="${escapeHtml(href)}"${
      external ? ' target="_blank" rel="noopener noreferrer"' : ''
    }>${escapeHtml(label)}</a>`;
  };
  return `<div class="project-evidence-row" role="navigation" aria-label="${escapeHtml(ariaLabel)}">
    ${items.map(item => renderLink(item.label, item.href)).join('')}
  </div>`;
}

export function renderCaseStudyEvidenceRow(cs) {
  return renderEvidenceRowHtml(
    getCaseStudyEvidenceLinks(cs),
    `Project evidence for ${cs?.title || 'case study'}`
  );
}

export function renderRepoEvidenceRow(repo) {
  const links = getProjectEvidenceLinks(repo);
  const items = [
    { label: 'Repo', href: links.repo },
    { label: 'Demo', href: links.demo },
    { label: 'Architecture', href: links.architecture },
    { label: 'Story', href: links.story },
  ];
  return renderEvidenceRowHtml(items, `Project evidence for ${repo?.name || 'repository'}`);
}

export function getProjectEvidenceLinks(repo) {
  const name = repo?.name || '';
  const cs = getCaseStudyByRepo(name);
  const repoUrl = normalizeExternalUrl(repo?.html_url);
  const demoUrl = normalizeExternalUrl(repo?.homepage);

  if (!cs) {
    return {
      repo: repoUrl,
      demo: demoUrl,
      architecture: 'systems.html#architecture',
      story: null,
    };
  }

  const [repoLink, demoLink, archLink, storyLink] = getCaseStudyEvidenceLinks(cs);
  return {
    repo: repoLink.href || repoUrl,
    demo: demoLink.href || (cs.sourceUrl ? null : demoUrl),
    architecture: archLink.href,
    story: storyLink.href,
    blog: cs.blogHref || null,
    video: cs.videoUrl || null,
  };
}

/** @deprecated use caseStudies[0] */
export const portfolioCaseStudy = caseStudies[0];
