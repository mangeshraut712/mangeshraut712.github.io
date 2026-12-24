import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { history } from '../../scripts/changelog/history.mjs';
import { capture, consume } from '../../scripts/changelog/client-hooks.mjs';

async function repo(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'changelog integration '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const env = {
    PATH: process.env.PATH,
    HOME: cwd,
    CLAUDE_PROJECT_DIR: cwd,
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const run = (exe, args, input) =>
    execFileSync(exe, args, { cwd, env, input, encoding: 'utf8' }).trim();
  const git = (...args) =>
    run('git', ['-c', 'user.name=Example', '-c', 'user.email=test@example.com', ...args]);
  git('init', '-q');
  git('commit', '--allow-empty', '-qm', 'Archive');
  const boundary = git('rev-parse', 'HEAD');
  await mkdir(join(cwd, 'src/js/data'), { recursive: true });
  for (const item of ['scripts/changelog', 'package.json', 'src/js/data/changelog-entries.js'])
    await cp(item, join(cwd, item), { recursive: true });
  run(process.execPath, ['scripts/changelog/install-hook.mjs']);
  return { cwd, git, run, boundary };
}

test('project hooks feed real Git commits and the published history generator', async t => {
  const { git, run, cwd, boundary } = await repo(t);
  const session = 'example-session';
  const cases = [
    [
      '.claude/settings.json',
      'Claude Code',
      { session_id: session, model: 'claude-example[1m]', effort: { level: 'high' } },
      { tool_name: 'mcp__Calendar__list', tool_response: { isError: false } },
      command => ({ tool_name: 'Bash', tool_input: { command } }),
      'claude-example[1m]',
      'high',
      'cli',
    ],
    [
      '.cursor/hooks.json',
      'Cursor',
      {
        conversation_id: session,
        model: 'auto',
        model_id: 'composer-example',
        model_params: [{ id: 'effort', value: 'max' }],
      },
      { mcp_server_name: 'Calendar', result_json: '{"isError":false}' },
      command => ({ tool_name: 'Shell', tool_input: { command } }),
      'composer-example',
      'max',
      'ide',
    ],
    [
      '.agents/hooks.json',
      'Antigravity CLI',
      {
        conversationId: session,
        modelName: 'gemini-example-medium',
        transcriptPath: '/example/antigravity-cli/brain/hidden',
      },
      { toolCall: { name: 'call_mcp_tool', args: { ServerName: 'Calendar' } }, error: '' },
      command => ({ toolCall: { name: 'run_command', args: { CommandLine: command } } }),
      'gemini-example-medium',
      'medium',
      'cli',
    ],
    [
      '.grok/hooks/changelog.json',
      'Grok Bot',
      { sessionId: session, clientName: 'Grok Bot', model: 'grok-example', reasoningEffort: 'low' },
      { toolName: 'mcp__Calendar__list', success: true },
      command => ({ toolName: 'Bash', toolInput: { command } }),
      'grok-example',
      'low',
      'ide',
    ],
  ];
  for (const [file, client, common, success, shell, model, reasoning, key] of cases) {
    const config = JSON.parse(await readFile(file, 'utf8'));
    const hooks = config.hooks ?? config['portfolio-changelog'];
    const trigger = (kind, data) => {
      const name = client === 'Cursor' ? kind[0].toLowerCase() + kind.slice(1) : kind;
      const hook = hooks[name][0];
      const event =
        client === 'Cursor' || client === 'Claude Code'
          ? { hook_event_name: name }
          : { hookEventName: name };
      const command = hook.command || hook.hooks[0].command;
      assert.match(command, /^node [a-zA-Z0-9 "$./_-]+$/);
      run('/bin/sh', ['-c', command], JSON.stringify({ ...common, ...data, ...event }));
    };
    if (client === 'Cursor') {
      trigger('AfterMCPExecution', { mcp_server_name: 'Failed', result_json: '{"isError":true}' });
      trigger('AfterMCPExecution', success);
    } else trigger('PostToolUse', success);
    const title = 'Record ' + client;
    const command =
      client === 'Claude Code'
        ? `git commit -m "$(cat <<'EOF'\n${title}\n\nExample body\nEOF\n)"`
        : 'git add . && git commit -m "' + title + '"';
    trigger('PreToolUse', shell(command));
    git('commit', '--allow-empty', '-m', title);
    const [entry] = history(cwd, boundary, []);
    assert.equal(entry[key], client);
    assert.equal(entry.model, model);
    assert.equal(entry.reasoning, reasoning);
    assert.equal(entry.mcp, 'Calendar');
    assert.doesNotMatch(git('log', '-1', '--format=%B'), /example-session|hidden|git add/);
    assert.deepEqual(await consume(title, cwd), {});
  }
});

test('incomplete and failed events, unknown routing and conflicting sessions never invent credits', async t => {
  const { cwd } = await repo(t);
  const event = {
    sessionId: 'first',
    hookEventName: 'PreToolUse',
    toolName: 'Bash',
    model: 'auto',
    toolInput: { command: "git commit -m 'Same title'" },
  };
  await capture(
    'grok',
    { ...event, hookEventName: 'PostToolUse', toolName: 'mcp__Failed__read', success: false },
    cwd
  );
  await capture('grok', event, cwd);
  assert.deepEqual(await consume('Different title', cwd), {});
  assert.deepEqual(await consume('Same title', cwd), { ide: 'Grok Build' });
  await capture('grok', event, cwd);
  await capture('grok', { ...event, sessionId: 'second' }, cwd);
  assert.deepEqual(await consume('Same title', cwd), {});
  await capture('grok', event, cwd);
  await capture('grok', { ...event, hookEventName: 'Stop' }, cwd);
  assert.deepEqual(await consume('Same title', cwd), {});
});

test('concurrent structured Claude MCP events survive a background commit and expire with the turn', async t => {
  const { cwd, git } = await repo(t);
  const base = { session_id: 'example', model: 'claude-example', hook_event_name: 'PostToolUse' };
  await Promise.all(
    ['Calendar', 'Search'].map(name =>
      capture(
        'claude',
        {
          ...base,
          tool_name: 'mcp__other__read',
          mcp_server: { name, source: 'project' },
          tool_response: { isError: false },
        },
        cwd
      )
    )
  );
  const shell = {
    ...base,
    tool_name: 'Bash',
    tool_input: { command: "git commit -m 'Background update' &" },
  };
  await capture('claude', { ...shell, hook_event_name: 'PreToolUse' }, cwd);
  await capture('claude', shell, cwd);
  await capture('claude', { ...base, hook_event_name: 'Stop' }, cwd);
  git('commit', '--allow-empty', '-m', 'Background update');
  assert.match(git('log', '-1', '--format=%B'), /MCP: Calendar, Search/);
  await capture('claude', { ...shell, hook_event_name: 'PreToolUse' }, cwd);
  assert.equal((await consume('Background update', cwd)).mcp, undefined);
});

test('Antigravity stop is a direct command and clears previous MCP usage', async t => {
  const { cwd, run } = await repo(t);
  const config = JSON.parse(await readFile('.agents/hooks.json', 'utf8'));
  const stop = config['portfolio-changelog'].Stop[0];
  assert.equal(stop.type, 'command');
  assert.equal(stop.command, 'node scripts/changelog/client-hooks.mjs antigravity');
  const base = { conversationId: 'one', transcriptPath: '/test/antigravity-ide/brain/example' };
  await capture(
    'antigravity',
    {
      ...base,
      hookEventName: 'PostToolUse',
      toolCall: { name: 'call_mcp_tool', args: { ServerName: 'Calendar' } },
    },
    cwd
  );
  run('/bin/sh', ['-c', stop.command], JSON.stringify({ ...base, hookEventName: 'Stop' }));
  await capture(
    'antigravity',
    {
      ...base,
      hookEventName: 'PreToolUse',
      toolCall: { name: 'run_command', args: { CommandLine: "git commit -m 'Next turn'" } },
    },
    cwd
  );
  assert.deepEqual(await consume('Next turn', cwd), { ide: 'Antigravity IDE' });
});
