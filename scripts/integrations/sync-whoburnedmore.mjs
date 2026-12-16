#!/usr/bin/env node
/** Refresh the public lifetime snapshot. Never substitute example data on a failed sync. */
import { writeFile } from 'node:fs/promises';
import { format } from 'prettier';

const user = 'mrcommando712';
const profileUrl = 'https://whoburnedmore.com/u/' + user;
const response = await fetch(profileUrl, { signal: AbortSignal.timeout(20000) });
if (!response.ok) throw new Error('Profile HTTP ' + response.status);
const stream = [...(await response.text()).matchAll(/self\.__next_f\.push\(\[1,"(.*?)"\]\)/g)]
  .map(match => JSON.parse('"' + match[1] + '"'))
  .join('');
// Read the profile object, not the first day's nested byTool/byModel fields.
const start = stream.indexOf('"profile":{"usageAsOf":');
if (start < 0) throw new Error('Public usage snapshot unavailable');
const raw = stream.slice(start + 10);
let depth = 0,
  quoted = false,
  profile;
for (let i = 0; i < raw.length; i++) {
  const c = raw[i];
  if (quoted && c === '\\') {
    i++;
    continue;
  }
  if (c === '"') quoted = !quoted;
  if (quoted) continue;
  if (c === '{') depth++;
  if (c === '}' && --depth === 0) {
    profile = JSON.parse(raw.slice(0, i + 1));
    break;
  }
}
if (profile?.handle !== user || !profile.profilePublic)
  throw new Error('Expected a public profile for ' + user);
const {
  totals: t,
  byTool,
  byModel,
  cache,
  pace,
  allTimeRank,
  weeklyRank,
  dailyRank,
  messageCount,
} = profile;
const check = n => {
  if (!Number.isFinite(n) || n < 0) throw new Error('Invalid usage data');
  return n;
};
const total = check(t.tokens);
if (
  !total ||
  !byTool.length ||
  !byModel.length ||
  byTool.reduce((n, row) => n + check(row.tokens), 0) !== total
)
  throw new Error('Incomplete aggregate');
const tokens = n =>
  new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(
    check(n)
  );
const dollars = n =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: check(n) < 100 ? 2 : 0,
    minimumFractionDigits: 0,
  }).format(n);
const names = {
  codex: 'Codex CLI',
  cursor: 'Cursor',
  grokbot: 'Grok Bot',
  antigravity: 'Antigravity',
  kilo: 'Kilo Code',
  'antigravity-extension': 'Antigravity Extension',
  qoder: 'Qoder',
  cline: 'Cline',
  droid: 'Droid',
  kiro: 'Kiro',
  openclaw: 'OpenClaw',
  gemini: 'Gemini CLI',
  grok: 'Grok',
  opencode: 'OpenCode',
  copilot: 'GitHub Copilot',
  hermes: 'Hermes',
};
const row = ({ tool, model, tokens: n, costUSD }) => ({
  name: names[tool] || model || tool,
  tokens: tokens(n),
  tokensRaw: n,
  share: n < total / 2000 ? '<0.1%' : ((n * 100) / total).toFixed(1) + '%',
  spend: dollars(costUSD),
});
const result = {
  username: user,
  profileUrl,
  asOf: new Date(profile.usageAsOf).toISOString(),
  lastSynced:
    new Date(profile.usageAsOf).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }) + ' UTC',
  lifetimeBurn: tokens(total),
  lifetimeBurnRaw: total,
  estimatedCost: dollars(t.costUSD),
  activeDays: check(t.days),
  currentStreak: check(t.streakDays) + 'd',
  longestStreak: check(t.longestStreakDays) + 'd',
  dailyAvgBurn: tokens(pace.avgDailyTokens),
  totalMessages: check(messageCount).toLocaleString('en-US'),
  rankings: { allTime: check(allTimeRank), weekly: check(weeklyRank), daily: check(dailyRank) },
  cache: {
    hitRate: (check(cache.hitRate) * 100).toFixed(2) + '%',
    dollarsSaved: dollars(cache.savingsUSD),
  },
  cacheTelemetry: [
    ['Cache reads', t.cacheReadTokens, 'Reused input'],
    ['Cache writes', t.cacheCreationTokens, 'New cache entries'],
    ['Input', t.inputTokens, 'Uncached input'],
    ['Output', t.outputTokens, 'Model responses'],
  ].map(([title, n, desc]) => ({
    title,
    value: tokens(n),
    unit: 'tokens',
    rate: ((100 * n) / total).toFixed(2) + '%',
    desc,
  })),
  tools: byTool.map(row),
  modelCount: byModel.length,
  models: byModel
    .slice()
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 9)
    .map(row),
};
const source =
  '// Generated from ' +
  profileUrl +
  ' by scripts/integrations/sync-whoburnedmore.mjs.\nexport const whoburnedmoreProfile = ' +
  JSON.stringify(result) +
  ';\n';
await writeFile(
  new URL('../../src/js/data/whoburnedmore-data.js', import.meta.url),
  await format(source, { parser: 'babel', singleQuote: true, printWidth: 100 })
);
console.log(result.asOf, result.lifetimeBurn, result.tools.length, result.modelCount);
