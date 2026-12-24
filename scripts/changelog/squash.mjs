import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCredits } from './history.mjs';

export function recoverCredits(entry, pr) {
  if (
    entry.attributionSource ||
    pr?.mergeCommit?.oid !== entry.sha ||
    !pr.commits.nodes.length ||
    pr.commits.totalCount !== pr.commits.nodes.length
  )
    return;
  const sources = pr.commits.nodes.map(({ commit }) => {
    const trailers = execFileSync('git', ['interpret-trailers', '--parse'], {
      input: commit.message,
      encoding: 'utf8',
    });
    return readCredits(trailers);
  });
  // A squash may combine work from unrelated clients. Only retain fields
  // explicitly shared by every contributing commit.
  for (const [key, value] of Object.entries(sources[0])) {
    if (sources.every(source => source[key] === value)) {
      entry[key] = value;
      entry.attributionSource = 'pull-request';
    }
  }
}

async function enrich(path) {
  const entries = JSON.parse(await readFile(path, 'utf8'));
  const candidates = entries.filter(
    entry => !entry.attributionSource && /^[0-9a-f]{40}$/.test(entry.sha)
  );
  for (let i = 0; i < candidates.length; i += 10) {
    const batch = candidates.slice(i, i + 10);
    const fields = batch.map(
      (entry, j) => `
      p${j}:object(oid:"${entry.sha}") {
        ... on Commit {
          associatedPullRequests(first: 2) {
            nodes {
              mergeCommit {oid}
              commits(first:100) {totalCount nodes {commit {message}}}
            }
          }
        }
      }`
    );
    const query =
      '{repository(owner:"mangeshraut712", name:"mangeshraut712.github.io"){' +
      fields.join(' ') +
      '}}';
    try {
      const response = JSON.parse(
        execFileSync('gh', ['api', 'graphql', '-f', 'query=' + query], {
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024,
          timeout: 30000,
        })
      );
      batch.forEach((entry, j) => {
        const prs = response.data.repository['p' + j]?.associatedPullRequests?.nodes || [];
        for (const pr of prs) recoverCredits(entry, pr);
      });
    } catch {
      console.warn('Pull request credits unavailable. Keeping the Git records for this batch.');
    }
  }
  await writeFile(path, JSON.stringify(entries) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await enrich(process.argv[2]);
}
