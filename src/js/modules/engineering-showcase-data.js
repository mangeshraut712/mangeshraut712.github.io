import {
  formatDeployLighthouseGate,
  LIGHTHOUSE_DEPLOY_GATES,
  TEST_COUNTS,
  usesStack,
  WEBMCP_TOOL_COUNT,
} from '../data/portfolio-public-data.js';
import { BRAND_TAGLINE, portfolioCaseStudy } from './case-studies-data.js';
import { whoburnedmoreProfile } from '../data/whoburnedmore-data.js';

export { portfolioCaseStudy, BRAND_TAGLINE, usesStack, whoburnedmoreProfile };

const deployLighthouse = formatDeployLighthouseGate();
const mobileGate = LIGHTHOUSE_DEPLOY_GATES.mobile;

export const productionSnapshot = [
  { label: 'Current deployment', value: '—', liveKey: 'health' },
  { label: 'Response time', value: '—', unit: 'ms', liveKey: 'apiP95' },
  { label: 'Lighthouse CI gate', value: deployLighthouse },
  { label: 'Deployments', value: 'Automatic' },
  { label: 'AI streaming', value: 'Enabled' },
  { label: 'Provider', value: 'OpenRouter' },
  { label: 'Model selection', value: 'Automatic' },
  { label: 'Tool calls', value: 'Enabled' },
];

export const productionMetricGroups = [
  {
    id: 'deploy',
    title: 'Production',
    rows: [
      { label: 'Status', value: '—', liveKey: 'health' },
      { label: 'Response time', value: '—', unit: 'ms', liveKey: 'apiP95' },
      { label: 'Lighthouse CI gate', value: deployLighthouse },
      { label: 'Deployments', value: 'Automatic' },
      { label: 'Uptime', value: '—', liveKey: 'uptime' },
    ],
  },
  {
    id: 'ai',
    title: 'AI',
    rows: [
      { label: 'Streaming', value: 'Enabled' },
      { label: 'Provider', value: 'OpenRouter' },
      { label: 'Model selection', value: 'Automatic' },
      { label: 'Tool calls', value: 'Enabled' },
    ],
  },
  {
    id: 'frontend',
    title: 'Lighthouse targets',
    rows: [
      { label: 'Lighthouse Performance', value: String(mobileGate.performance) },
      { label: 'Accessibility', value: String(mobileGate.accessibility) },
      { label: 'Best Practices', value: String(mobileGate.bestPractices) },
      { label: 'SEO', value: String(mobileGate.seo) },
    ],
  },
  {
    id: 'agent',
    title: 'Local agent',
    rows: [{ label: 'WebMCP tools', value: String(WEBMCP_TOOL_COUNT) }],
  },
];

export const architectureDecisions = [
  { decision: 'Why FastAPI?', why: 'Because streaming and async matter.' },
  { decision: 'Why OpenRouter?', why: 'Model routing > provider lock-in.' },
  { decision: 'Why WebMCP?', why: 'Instant browser actions without LLM latency.' },
  { decision: 'Why Vercel + GH Pages?', why: 'Static delivery + cheap API hosting.' },
  { decision: 'Why local-first?', why: 'Navigation should never wait for an LLM.' },
];

export const engineeringDecisions = [
  { decision: 'Rejected microservices', why: 'Complexity' },
  { decision: 'Rejected vector DB', why: 'Simple search was enough' },
  { decision: 'Rejected AI navigation', why: 'Regex is 20× faster' },
  { decision: 'Rejected animation library', why: 'Native browser APIs' },
];

export const failedExperiments = [
  { name: 'Prompt-only navigation', status: 'Failed', reason: 'Unreliable' },
  { name: 'SSR hydration', status: 'Failed', reason: 'Complexity > value' },
  {
    name: 'Large context RAG',
    status: 'Failed',
    reason: 'Retrieval quality matters more than context size',
  },
];

export const currentWork = [
  {
    phase: 'Shipping',
    title: 'Agentic Portfolio',
    progress: '100%',
    href: 'case-studies/portfolio.html',
  },
  { phase: 'Research', title: 'HindAI RAG evaluation', progress: 'Active', href: '#projects' },
  {
    phase: 'Experiment',
    title: 'WebXR project previews',
    progress: 'Active',
    href: 'index.html#projects',
  },
  { phase: 'Writing', title: 'Context Engineering', progress: 'In progress', href: '#writing' },
  { phase: 'Learning', title: 'RL Environments', progress: 'Ongoing', href: 'index.html#blog' },
];

export const lessonsLearned = [
  'The model is not the architecture.',
  'Retrieval determines quality.',
  'Measure everything.',
  'Architecture is UX.',
  'Reliability beats novelty.',
  'AI should augment, not obscure.',
];

export const openSourceActivity = {
  label: 'Open source',
  rows: [
    { label: 'Latest release', value: '—', liveKey: 'latestRelease' },
    { label: 'Latest commit', value: '—', liveKey: 'latestCommit' },
    { label: 'Current branch', value: 'main', liveKey: 'currentBranch' },
    { label: 'Recent PR', value: 'Merged', liveKey: 'recentPr' },
    { label: 'Recent issue', value: '—', liveKey: 'recentIssue' },
    { label: 'Most active repo', value: 'mangeshraut712.github.io', liveKey: 'activeRepo' },
    { label: 'Repositories', value: '58' },
    { label: 'Contributions', value: 'Active', liveKey: 'streak' },
  ],
  repoUrl: 'https://github.com/mangeshraut712',
};

export const writingTopics = [
  { label: 'Field Notes', href: 'blog/index.html' },
  { label: 'Google I/O', href: 'index.html#blog' },
  { label: 'WWDC', href: 'index.html#blog' },
  { label: 'Context Engineering', href: 'index.html#blog' },
  { label: 'RAG', href: 'index.html#blog' },
  { label: 'System Design', href: 'index.html#blog' },
  { label: 'AI Products', href: 'index.html#blog' },
  { label: 'Developer Experience', href: 'index.html#blog' },
];

export const engineeringTimeline = [
  {
    year: 'December 2026',
    items: [
      'Published the case study directory, privacy controls and accessibility settings.',
      'Added conversation search, a follow-up queue and voice controls to AssistMe.',
      'Expanded the critical browser suite to 90 journeys and added recent music recovery.',
    ],
  },
  {
    year: 'August 2026',
    items: [
      'Full Website 5-Phase Overhaul & Refactoring',
      'Modular Monitor Architecture (src/js/modules/monitor-page.js, -76% HTML size)',
      '211 pytest API tests · 18 critical browser journeys · 16 Playwright browser projects',
      'Vendor Rich-Markdown Bundle Compression (604 KB → 334 KB, -17,050 lines)',
      'Evidence-based competency tiers (Core, Proficient, Familiar) replacing percentages',
      'Clean SEO canonical URL architecture & skip-navigation accessibility',
    ],
  },
  {
    year: 'July–August 2026',
    items: [
      'Liquid Glass Design System (clear, balanced, tinted shaders)',
      'Apple HIG Design System & Solid Surface Discipline (white light / black dark)',
      '16 Technical Field Notes articles published with KaTeX & code highlighting',
      'Dynamic Island floating navigation bar & accessibility dock',
    ],
  },
  {
    year: 'May–June 2026',
    items: [
      'Dual-Host Parity Architecture (Vercel serverless + GitHub Pages mirror)',
      '13 WebMCP agentic tools for client-side navigation, theme toggles, and diagnostics',
      'Continuous Lighthouse 100/100/100/100 deployment verification gates',
    ],
  },
  {
    year: 'January–April 2026',
    items: [
      'FastAPI serverless backend on Vercel with streaming NDJSON proxy',
      'OpenRouter API model routing (Grok 4.3, Claude, Gemma, Nemotron)',
      'Live Operations System monitor with real-time health probes & vitals telemetry',
      'GitHub Project Intelligence Showcase with activity lenses & WebXR modal',
    ],
  },
  {
    year: 'April–October 2025',
    items: [
      'Initial open-source portfolio launch (April 8, 2025, commit 7e598ecb)',
      'First-generation AssistMe AI chatbot with voice interaction and local QA',
      'Dual-theme light/dark mode & Firebase visitor analytics',
    ],
  },
  {
    year: '2023–2024',
    items: [
      'MS in Computer Science — Drexel University (GPA 3.91/4.0)',
      'Software Engineer at IoasiZ (Java, Spring Boot, Python, AWS, Docker, Kubernetes)',
      'Published research: Real-Time Face Emotion Recognition System (RTFERS), IJFGCN',
    ],
  },
];

export const evidenceFooterLinks = [
  { label: 'Currently Building', href: '#experiments' },
  { label: 'Open source', href: '#open-source' },
  { label: 'Engineering Notebook', href: '/systems' },
  { label: 'System monitor', href: '/monitor' },
  { label: 'Resume', href: 'assets/files/Mangesh_Raut_Resume.pdf' },
  { label: 'GitHub', href: 'https://github.com/mangeshraut712', external: true },
  { label: 'Now', href: '/uses' },
  { label: 'Changelog', href: '/changelog' },
  { label: 'Writings', href: '/blog/' },
];

/** AI tooling tokenization — verified public telemetry from whoburnedmore.com/u/mrcommando712 */
export const tokenizationStack = whoburnedmoreProfile.tools;

/** @deprecated use lessonsLearned */
export const engineeringPrinciples = lessonsLearned;

export const buildingItems = [
  {
    id: 'monitor',
    title: 'Public System monitor',
    status: 'Live',
    summary: 'Open ops dashboard — API health, AI metrics, deployment surfaces, client probes.',
    stack: ['FastAPI', 'Vercel', 'SVG'],
    href: 'monitor.html',
    signal: '15 sections',
  },
  {
    id: 'github-intel',
    title: 'GitHub Project Intelligence',
    status: 'Production',
    summary:
      'Release-aware cards, activity lenses, fuzzy search, contributor hydration, WebXR previews.',
    stack: ['GitHub API', 'WebXR'],
    href: 'index.html#projects',
    signal: 'Public',
  },
];

export const staticBenchmarks = [
  {
    id: 'lighthouse',
    label: 'Lighthouse Performance',
    value: String(mobileGate.performance),
    unit: '/100',
    context: 'Deploy CI gate on built dist (desktop + mobile)',
  },
  {
    id: 'accessibility',
    label: 'Lighthouse Accessibility',
    value: String(mobileGate.accessibility),
    unit: '/100',
    context: 'Deploy CI gate (.github/workflows/deploy.yml)',
  },
  {
    id: 'local-actions',
    label: 'Local WebMCP Actions',
    value: 'Local',
    unit: '',
    context: 'WebMCP navigate / theme / resume',
  },
  {
    id: 'webmcp-mcp',
    label: 'WebMCP Client & Tools',
    value: String(WEBMCP_TOOL_COUNT),
    unit: 'tools',
    context: 'Deterministic browser tool execution',
  },
  {
    id: 'best-practices',
    label: 'Lighthouse Best Practices',
    value: String(mobileGate.bestPractices),
    unit: '/100',
    context: 'Deploy CI gate on built dist',
  },
  {
    id: 'seo',
    label: 'Lighthouse SEO',
    value: String(mobileGate.seo),
    unit: '/100',
    context: 'Structured data, meta, and crawlability gate',
  },
  {
    id: 'test-matrix',
    label: 'Automated test matrix',
    value: String(TEST_COUNTS.pytest + TEST_COUNTS.criticalBrowser),
    unit: 'tests',
    context: `${TEST_COUNTS.pytest} pytest · ${TEST_COUNTS.criticalBrowser} critical browser journeys · ${TEST_COUNTS.playwrightProjects} Playwright projects`,
  },
  {
    id: 'api-p95',
    label: 'API average latency',
    value: '—',
    unit: 'ms',
    context: 'Live telemetry from monitor',
    liveKey: 'apiP95',
  },
  {
    id: 'uptime',
    label: 'Uptime',
    value: '—',
    unit: '',
    context: 'Service runtime reported by the API',
    liveKey: 'uptime',
  },
  {
    id: 'dashboard-cut',
    label: 'Dashboard latency cut',
    value: '40',
    unit: '%',
    context: 'CES energy analytics',
  },
];

export const systemDesignTopics = [
  {
    slug: 'assistme',
    title: 'AssistMe — Local-First Agentic Chat',
    problem: 'Visitors need instant help without LLM latency for every action.',
    components: ['WebMCP tools', 'site_knowledge.py', 'model_router.py', 'NDJSON stream'],
    href: 'case-studies/portfolio.html',
  },
  {
    slug: 'github-showcase',
    title: 'GitHub Project Intelligence',
    problem: 'Static project lists go stale; recruiters need release and activity signals.',
    components: ['Activity lenses', 'Fuzzy search', 'Async hydration', 'WebXR modal'],
    href: 'index.html#projects',
  },
  {
    slug: 'monitor',
    title: 'Public Operations Monitor',
    problem: 'Prove production maturity without hiding behind a login.',
    components: ['/api/monitor/*', 'Client probes', 'Deployment surfaces', 'AI metrics'],
    href: 'monitor.html',
  },
];

export const caseStudyFlowSteps = [
  { key: 'problem', label: 'Problem' },
  { key: 'whyExistingFail', label: 'Constraints' },
  { key: 'approach', label: 'Architecture' },
  { key: 'tradeoffs', label: 'Tradeoffs' },
  { key: 'metrics', label: 'Benchmarks' },
  { key: 'improvements', label: 'Failures' },
  { key: 'results', label: 'Lessons' },
  { key: 'resultSummary', label: 'Result' },
];
