import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { changelogEntries } from '../../src/js/data/changelog-entries.js';

// Last change covered by the curated archive. Keep this boundary fixed.
const archiveEnd = '85b74516e39d31793c01790695a76571e89815b4';
export const labels = {
  model: 'Model',
  reasoning: 'Reasoning',
  ide: 'Tool',
  cli: 'CLI',
  mcp: 'MCP',
};

export function readCredits(trailers) {
  const credits = {};
  const fields = new Map([
    ['model', 'model'],
    ['reasoning', 'reasoning'],
    ['reasoning-effort', 'reasoning'],
    ['tool', 'ide'],
    ['ide', 'ide'],
    ['cli', 'cli'],
    ['mcp', 'mcp'],
  ]);
  for (const line of trailers.split('\n')) {
    const match = /^([\w-]+):[ \t]*(.+)$/.exec(line);
    if (!match) continue;
    const key = fields.get(match[1].toLowerCase());
    const value = match[2].trim();
    if (
      !key ||
      !/^[\p{L}\p{N}][\p{L}\p{N} ._+,()&[\]-]{0,99}$/u.test(value) ||
      /^(unknown|unavailable|not recorded|null)$/i.test(value) ||
      (key !== 'reasoning' && /^none$/i.test(value))
    )
      continue;
    if (!credits[key]) credits[key] = value;
    else if (credits[key] !== value) credits[key] += ', ' + value;
  }
  return credits;
}

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trimEnd();
}

export function history(cwd, boundary = archiveEnd, archive = changelogEntries) {
  let range = boundary + '..HEAD';
  try {
    git(cwd, 'merge-base', '--is-ancestor', boundary, 'HEAD');
  } catch {
    // Pages supplies the canonical feed. A Vercel or local shallow clone can
    // still preview the changes it has without replaying the entire archive.
    if (process.env.GITHUB_PAGES === 'true') throw new Error('Missing changelog history');
    try {
      if (git(cwd, 'rev-parse', '--is-shallow-repository') !== 'true') return [];
    } catch {
      return [];
    }
    range = 'HEAD';
  }
  const known = archive.filter(item => item.sha).map(item => item.sha);
  const fields = git(
    cwd,
    'log',
    '-z',
    '--topo-order',
    '--format=%H%x00%cs%x00%s%x00%(trailers:only,unfold)',
    range
  ).split('\0');
  const entries = [];
  for (let i = 0; i + 3 < fields.length; i += 4) {
    const [sha, date, subject, trailers] = fields.slice(i, i + 4);
    if (known.some(prefix => sha.startsWith(prefix))) continue;
    const credits = readCredits(trailers);
    const title =
      subject
        .replace(/^(?:fix|feat|docs|chore|refactor|test|ci|build|perf)(?:\([^)]+\))?!?:\s*/i, '')
        .trim() || 'Repository update';
    const type = /^fix(?:\b|\()/i.test(subject)
      ? 'fix'
      : /^(?:feat|release)\b/i.test(subject)
        ? 'release'
        : 'improvement';
    const tags = /^(ci|build)\b/i.test(subject)
      ? ['deploy']
      : /^perf\b/i.test(subject)
        ? ['performance']
        : ['other'];
    entries.push({
      id: sha,
      sha,
      date,
      title,
      type,
      tags,
      commitVerified: true,
      ...(Object.keys(credits).length ? { attributionSource: 'commit-message', ...credits } : {}),
    });
  }
  return entries;
}

export async function writeHistory(cwd, distDir) {
  const entries = history(cwd);
  await writeFile(join(distDir, 'js/data/changelog-commits.json'), JSON.stringify(entries) + '\n');
  return entries;
}
