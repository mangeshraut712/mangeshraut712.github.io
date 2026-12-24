// Bridge project hooks to Git without editing the shell command or retaining its contents.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { labels, readCredits } from './history.mjs';

const digest = text => createHash('sha256').update(text).digest('hex');
const lifetime = 20 * 60 * 1000; // The pre-commit browser suite runs before commit-msg.
const clean = (key, value) =>
  typeof value === 'string' && !/[\r\n]/.test(value)
    ? readCredits(labels[key] + ': ' + value)[key]
    : undefined;

function directory(cwd) {
  const path = execFileSync('git', ['rev-parse', '--absolute-git-dir'], {
    cwd,
    encoding: 'utf8',
  }).trim();
  return join(path, 'portfolio-credits');
}

function metadata(client, event) {
  const selected = event.model_id || event.modelName || event.model?.id || event.model;
  const effort =
    event.effort?.level ??
    event.reasoning_effort ??
    event.reasoningEffort ??
    event.model_params?.find?.(param => ['effort', 'reasoning_effort'].includes(param.id))?.value ??
    (typeof event.effort === 'string' ? event.effort : undefined);
  const fields = {
    model: /^(auto|default|router)$/i.test(selected) ? undefined : clean('model', selected),
    reasoning: clean('reasoning', effort),
  };
  if (client === 'claude') fields.cli = 'Claude Code';
  if (client === 'cursor') {
    if (/^cursor(?: agent)? cli$/i.test(event.clientName)) fields.cli = 'Cursor CLI';
    else fields.ide = 'Cursor';
  }
  if (client === 'grok') {
    const surface = event.clientName ?? event.client ?? event.originator;
    if (/^grok[ -]?bot$/i.test(surface)) fields.ide = 'Grok Bot';
    else if (/^(grok[ -]?)?(build[ -]?)?(cli|tui)$/i.test(surface)) fields.cli = 'Grok Build';
    else fields.ide = 'Grok Build';
  }
  if (client === 'antigravity') {
    const path = event.transcriptPath || '';
    const suffix = /^gemini-[a-z0-9.-]+-(none|low|medium|high|xhigh|max)$/i.exec(fields.model);
    if (!fields.reasoning && suffix) fields.reasoning = suffix[1];
    if (path.includes('/antigravity-cli/')) fields.cli = 'Antigravity CLI';
    else fields.ide = path.includes('/antigravity-ide/') ? 'Antigravity IDE' : 'Antigravity';
  }
  return fields;
}

function serverName(event, tool, input) {
  let output =
    event.result_json ??
    event.tool_output ??
    event.tool_response ??
    event.toolResult ??
    event.result;
  if (typeof output === 'string' && output.trimStart().startsWith('{')) {
    try {
      output = JSON.parse(output);
    } catch {
      return;
    }
  }
  if (
    event.error ||
    event.is_error ||
    event.success === false ||
    output?.isError ||
    output?.is_error ||
    output?.error ||
    output?.success === false ||
    event.status === 'error'
  )
    return;
  const name =
    event.mcp_server_name ??
    event.mcpServerName ??
    (typeof event.mcp_server === 'string' ? event.mcp_server : event.mcp_server?.name) ??
    (tool === 'call_mcp_tool' ? input?.ServerName : /^mcp__([a-z0-9_.-]+?)__.+/i.exec(tool)?.[1]);
  return typeof name === 'string' && /^[a-z0-9][a-z0-9_.-]{0,48}$/i.test(name) ? name : undefined;
}

function subject(command) {
  if (typeof command !== 'string') return;
  // Match a literal Git message only. Never evaluate substitutions or scripts.
  const prefix =
    /(?:^|&&|;|\n)\s*git\s+commit\b[^;&|\n]*?\s(?:-[a-z]*m\s*|--message(?:=|\s+))/.exec(command);
  if (!prefix) return;
  const literal = command.slice(prefix.index + prefix[0].length);
  const match = /^(?:"([^"\n$\\`]+)(?:"|\n)|'([^'\n]+)(?:'|\n))/.exec(literal);
  if (match) return (match[1] || match[2]).trim();
  // Claude Code also sends a quoted here-document for longer commit messages.
  return /^"\$\(cat\s+<<\s*'[A-Za-z_]\w*'\s*\n([^\n]+)/.exec(literal)?.[1].trim();
}

async function records(dir) {
  const files = await readdir(dir).catch(() => []);
  const active = [];
  for (const file of files) {
    if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
    const path = join(dir, file);
    const record = await readFile(path, 'utf8')
      .then(JSON.parse)
      .catch(() => null);
    if (!record || !(record.expires > Date.now())) await unlink(path).catch(() => {});
    else active.push({ path, record });
  }
  return active;
}

export async function capture(client, event, cwd) {
  const id = event.session_id || event.sessionId || event.conversation_id || event.conversationId;
  if (!id || typeof id !== 'string') return;
  if (event.workspaceRoot && resolve(event.workspaceRoot) !== resolve(cwd)) return;
  const kind = (event.hook_event_name || event.hookEventName || '').toLowerCase();
  const tool = event.tool_name || event.toolName || event.toolCall?.name || '';
  const input = event.tool_input || event.toolInput || event.toolCall?.args;
  const message = /^(bash|shell|run_command|run_terminal_cmd|terminal|execute_command)$/i.test(tool)
    ? subject(input?.command ?? input?.CommandLine)
    : undefined;
  const server =
    ['posttooluse', 'aftermcpexecution'].includes(kind) && serverName(event, tool, input);
  const reset = ['userpromptsubmit', 'beforesubmitprompt', 'stop', 'sessionend'].includes(kind);
  if (!server && !message && !reset) return;
  const dir = directory(cwd);
  const session = digest(JSON.stringify([client, id, event.agent_id || '']));
  const expires = Date.now() + lifetime;
  // Publish one immutable file per server so simultaneous MCP completions
  // never replace another server or an in-flight commit.
  if (server) {
    await publish(dir, { session, expires, server });
    return;
  }
  const active = (await records(dir)).filter(item => item.record.session === session);
  const key = message && digest(message);
  if (reset || kind !== 'pretooluse') {
    for (const { path, record } of active) {
      const ended = !record.background || kind === 'posttoolusefailure';
      if (ended && (reset || record.subject === key)) await unlink(path).catch(() => {});
    }
    return;
  }
  const fields = metadata(client, event);
  const names = [...new Set(active.map(item => item.record.server).filter(Boolean))].sort();
  if (names.length) fields.mcp = clean('mcp', names.join(', '));
  const background = Boolean(
    input.run_in_background ||
    input.IsDaemon ||
    input.is_background ||
    /(?:^|[^&])&\s*(?:$|\n)/.test(input.command ?? input.CommandLine)
  );
  await publish(dir, { session, expires, subject: key, background, fields });
}

async function publish(dir, record) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, digest(randomUUID()));
  await writeFile(path + '.tmp', JSON.stringify(record), { mode: 0o600, flag: 'wx' });
  await rename(path + '.tmp', path + '.json');
}

export async function consume(message, cwd) {
  const key = digest(message.split('\n')[0].trim());
  const matches = (await records(directory(cwd))).filter(({ record }) => record.subject === key);
  if (matches.length !== 1) {
    for (const item of matches) await unlink(item.path).catch(() => {});
    return {};
  }
  const [{ path, record }] = matches;
  try {
    await unlink(path);
  } catch {
    return {};
  }
  return record.fields;
}

if (
  process.argv[1]?.endsWith('client-hooks.mjs') &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  const client = process.argv[2];
  let pre = false;
  try {
    let raw = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) raw += chunk;
    const event = JSON.parse(raw);
    pre = event.hook_event_name === 'preToolUse';
    // Grok Build can also load the Claude and Cursor hook files.
    if (!process.env.GROK_HOOK_EVENT || client === 'grok')
      await capture(client, event, process.cwd());
  } catch {
    /* An unavailable optional credit must never block a tool. */
  }
  if (client === 'cursor' && !process.env.GROK_HOOK_EVENT)
    console.log(JSON.stringify(pre ? { permission: 'allow' } : { continue: true }));
}
