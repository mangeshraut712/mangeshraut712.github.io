import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { history, readCredits } from '../../scripts/changelog/history.mjs';
import { addCredits } from '../../scripts/changelog/commit-credits.mjs';
import { recoverCredits } from '../../scripts/changelog/squash.mjs';

async function repository(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'portfolio-history-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      { cwd, encoding: 'utf8' }
    ).trim();
  git('init', '-q');
  return { cwd, git };
}

test('new Git commits appear once with only their recorded credit fields', async t => {
  const { git, cwd } = await repository(t);
  const commit = message => git('commit', '-q', '--allow-empty', '-m', message);
  commit('Archive');
  const boundary = git('rev-parse', 'HEAD');
  commit(
    'fix: Keep position\n\nPrivate text\n\nModel: Example 2.1\nReasoning: High\nIDE: Editor\nCLI: Example CLI\nMCP: Calendar\nOther: omitted'
  );
  const sha = git('rev-parse', 'HEAD');
  commit('Another update');
  const records = history(cwd, boundary, []);
  assert.equal(records.length, 2);
  assert.equal(records[0].model, undefined);
  assert.equal(records[1].sha, sha);
  assert.equal(records[1].title, 'Keep position');
  assert.equal(records[1].mcp, 'Calendar');
  assert.equal(records[1].ide, 'Editor');
  assert.equal(records[1].cli, 'Example CLI');
  assert.equal(records[1].reasoning, 'High');
  assert.doesNotMatch(JSON.stringify(records), /Private text|omitted/);
  assert.deepEqual(history(cwd, boundary, [{ sha: sha.slice(0, 8) }]), [records[0]]);
});

test('capture is scoped to the current session, respects supplied credits and omits tool arguments', async t => {
  const { cwd } = await repository(t);
  const id = '11111111-1111-1111-1111-111111111111';
  const env = { CODEX_HOME: cwd, CODEX_THREAD_ID: id };
  const dir = join(cwd, 'sessions', '2026', '12', '24');
  await mkdir(dir, { recursive: true });
  const log = [
    { type: 'session_meta', payload: { id, cwd, originator: 'Codex Desktop' } },
    { type: 'turn_context', payload: { model: 'gpt-6.3-astra', effort: 'medium' } },
    {
      type: 'event_msg',
      payload: {
        type: 'mcp_tool_call_end',
        invocation: { server: 'Calendar', arguments: 'omitted' },
        result: { Ok: {} },
      },
    },
    {
      type: 'event_msg',
      payload: {
        type: 'mcp_tool_call_end',
        invocation: { server: 'Failed' },
        result: { Err: 'omitted' },
      },
    },
  ];
  await writeFile(
    join(dir, 'rollout-' + id + '.jsonl'),
    log.map(x => JSON.stringify(x)).join('\n')
  );
  const file = join(cwd, 'message');
  await writeFile(file, 'Change\n');
  await addCredits(file, env, cwd);
  await addCredits(file, env, cwd);
  const text = await readFile(file, 'utf8');
  assert.equal(text.match(/Model:/g).length, 1);
  assert.deepEqual(readCredits(text), {
    model: 'GPT-6.3 Astra',
    ide: 'Codex Desktop',
    reasoning: 'Medium',
    mcp: 'Calendar',
  });
  assert.doesNotMatch(text, /omitted|Failed/);
  await writeFile(file, 'Change\n\nModel: Other\n');
  await addCredits(file, env, cwd);
  assert.equal(await readFile(file, 'utf8'), 'Change\n\nModel: Other\n');
  assert.deepEqual(readCredits('MCP: https://example.com/private\nReasoning: unknown'), {});
});

test('squash credits require a matching merge and agreement across the complete pull request', () => {
  const pr = {
    mergeCommit: { oid: 'abc' },
    commits: {
      totalCount: 2,
      nodes: ['A', 'B'].map(model => ({
        commit: { message: 'Change\n\nModel: ' + model + '\nTool: Editor\n' },
      })),
    },
  };
  const entry = { sha: 'abc' };
  recoverCredits(entry, pr);
  assert.equal(entry.ide, 'Editor');
  assert.equal(entry.model, undefined);
  const other = { sha: 'wrong' };
  recoverCredits(other, pr);
  assert.equal(other.ide, undefined);
  pr.commits.totalCount = 3;
  const partial = { sha: 'abc' };
  recoverCredits(partial, pr);
  assert.equal(partial.ide, undefined);
});
