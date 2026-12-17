import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeContributions,
  fetchWorkEvidence,
  serializeWorkEvidence,
} from '../../scripts/integrations/sync-work-evidence.mjs';
import { workEvidence } from '../../src/js/data/work-evidence.js';
import { getWorkStream } from '../../src/js/data/work-editorial.js';

const pr = (repo = 'apple/example', number = 1) => ({
  html_url: `https://github.com/${repo}/pull/${number}`,
  title: 'Fix example',
  user: { login: 'mangeshraut712' },
  pull_request: { merged_at: '2026-11-20T00:00:00Z' },
});
test('contribution evidence excludes duplicates, own accounts, unmerged work and other authors', () => {
  const other = pr('apple/example', 2);
  other.user.login = 'someone-else';
  assert.equal(
    normalizeContributions([
      pr(),
      pr(),
      pr('dayx61/example'),
      pr('mangeshraut712/example'),
      { ...pr('apple/example', 3), pull_request: {} },
      other,
    ]).length,
    1
  );
});
test('work streams keep forks and profile infrastructure out of original project cards', () => {
  assert.equal(getWorkStream({ name: 'example', fork: true }), null);
  assert.equal(getWorkStream({ name: 'mangeshraut712' }), null);
  assert.equal(getWorkStream({ name: 'mangeshraut712.github.io' }), 'projects');
  assert.equal(getWorkStream({ name: 'portfolio-redirect-backup-20261217' }), null);
  for (const name of ['fieldfix', 'maharashtra-sachet', 'bolsalon', 'briefgate-promptwars']) {
    assert.equal(getWorkStream({ name }), 'hackathons');
  }
  assert.equal(getWorkStream({ name: 'original' }), 'projects');
  assert.equal(getWorkStream({ name: 'prototype', topics: ['hackathon'] }), 'hackathons');
});
test('incomplete contribution searches fail instead of publishing a partial milestone', async () => {
  await assert.rejects(
    fetchWorkEvidence({
      fetchImpl: async url =>
        Response.json(
          String(url).includes('/repos?')
            ? []
            : { incomplete_results: true, items: [], total_count: 99 }
        ),
    }),
    /Incomplete/
  );
});
test('contribution snapshots fetch all pages and preserve merged dates', async () => {
  const result = await fetchWorkEvidence({
    fetchImpl: async url =>
      Response.json(
        String(url).includes('/repos?')
          ? []
          : {
              incomplete_results: false,
              total_count: 101,
              items: String(url).endsWith('page=2')
                ? [pr('apple/example', 101)]
                : Array.from({ length: 100 }, (_, n) => pr('apple/example', n + 1)),
            }
      ),
  });
  assert.equal(result.contributions.length, 101);
  assert.equal(result.contributions[0].mergedAt, '2026-11-20T00:00:00Z');
});
test('contribution identity survives capitalization and repository renames', () => {
  assert.equal(normalizeContributions([pr('Apple/Example'), pr('apple/example')]).length, 1);
  assert.equal(
    normalizeContributions([
      { ...pr('apple/old-name'), id: 42 },
      { ...pr('apple/new-name'), id: 42 },
    ]).length,
    1
  );
});
test('generated evidence retains GitHub records, legacy URLs and absent fields', async () => {
  const legacy = {
    ...workEvidence.contributions[0],
    url: 'https://github.com/Old/Name/pull/0001',
  };
  const partial = { id: 7, name: 'partial', homepage: '', topics: [], license: null };
  const snapshot = {
    ...workEvidence,
    contributions: [...workEvidence.contributions, legacy],
    repositories: [...workEvidence.repositories, partial],
  };
  const recordsUrl = new URL('../../src/js/data/work-evidence-records.js', import.meta.url).href;
  const generated = (await serializeWorkEvidence(snapshot)).replace(
    './work-evidence-records.js',
    recordsUrl
  );
  const loaded = await import(
    `data:text/javascript;base64,${Buffer.from(generated).toString('base64')}`
  );
  assert.deepEqual(loaded.workEvidence, snapshot);
});

test('new repositories enter exactly one stream and move when their topics change', () => {
  const repo = { name: 'brand-new-build', topics: [] };
  assert.equal(getWorkStream(repo), 'projects');
  for (const topic of ['hackathon', 'hackathons', 'portfolio-hackathon', 'HACKATHON']) {
    assert.equal(getWorkStream({ ...repo, topics: [topic] }), 'hackathons');
  }
  assert.equal(getWorkStream({ ...repo, topics: [] }), 'projects');
  assert.equal(getWorkStream({ ...repo, topics: ['hackathon', 'portfolio-exclude'] }), null);
  assert.equal(getWorkStream({ ...repo, topics: ['hackathon'], private: true }), null);
});
test('repository pagination deduplicates renamed identities and omits private records', async () => {
  const repo = {
    id: 1,
    name: 'old',
    full_name: 'mangeshraut712/old',
    owner: { login: 'mangeshraut712' },
  };
  const result = await fetchWorkEvidence({
    fetchImpl: async url =>
      Response.json(
        String(url).includes('/repos?')
          ? String(url).endsWith('page=2')
            ? [
                { ...repo, name: 'renamed', full_name: 'mangeshraut712/renamed' },
                { ...repo, id: 2, private: true },
              ]
            : Array.from({ length: 100 }, () => repo)
          : { incomplete_results: false, items: [pr()], total_count: 1 }
      ),
  });
  assert.equal(result.repositories.length, 1);
  assert.equal(result.repositories[0].name, 'renamed');
});
test('later refreshes include new merged PRs once and retain earlier contributions', async () => {
  let items = [pr()];
  const fetchImpl = async url =>
    Response.json(
      String(url).includes('/repos?')
        ? []
        : {
            incomplete_results: false,
            items,
            total_count: items.length,
          }
    );
  assert.equal((await fetchWorkEvidence({ fetchImpl })).contributions.length, 1);
  items = [pr(), pr('adobe/new-project', 2)];
  const refreshed = await fetchWorkEvidence({ fetchImpl });
  assert.equal(refreshed.contributions.length, 2);
  assert.equal(new Set(refreshed.contributions.map(item => item.url)).size, 2);
});
test('transient GitHub 5xx responses are retried but client errors fail immediately', async () => {
  let calls = 0;
  const waits = [];
  const result = await fetchWorkEvidence({
    sleep: async ms => waits.push(ms),
    fetchImpl: async url => {
      calls++;
      if (calls === 1) return new Response('boom', { status: 500 });
      return Response.json(
        String(url).includes('/repos?')
          ? []
          : { incomplete_results: false, total_count: 0, items: [] }
      );
    },
  });
  assert.equal(result.contributions.length, 0);
  assert.deepEqual(waits, [1000]);

  let clientCalls = 0;
  await assert.rejects(
    fetchWorkEvidence({
      sleep: async () => {},
      fetchImpl: async () => {
        clientCalls++;
        return new Response('nope', { status: 403 });
      },
    }),
    /failed: 403/
  );
  assert.equal(clientCalls, 1);

  let persistent = 0;
  await assert.rejects(
    fetchWorkEvidence({
      sleep: async () => {},
      fetchImpl: async () => {
        persistent++;
        return new Response('down', { status: 502 });
      },
    }),
    /failed: 502/
  );
  assert.equal(persistent, 3);
});
