import { execFileSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { glob, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { consume } from './client-hooks.mjs';
import { labels, readCredits } from './history.mjs';

export async function sessionCredits(env, cwd) {
  const id = env.CODEX_THREAD_ID;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return {};
  const root = join(env.CODEX_HOME || join(homedir(), '.codex'), 'sessions');
  for await (const file of glob('*/*/*/*-' + id + '.jsonl', { cwd: root })) {
    const lines = createInterface({
      input: createReadStream(join(root, file)),
      crlfDelay: Infinity,
    });
    let ide, model, reasoning;
    const servers = new Set();
    for await (const line of lines) {
      // Only structured metadata from the active thread. No prompt, argument,
      // transcript, endpoint or tool output is copied to Git.
      if (!/"type"\s*:\s*"(session_meta|turn_context|event_msg)"/.test(line.slice(0, 120)))
        continue;
      if (line.includes('"event_msg"') && !line.includes('"mcp_tool_call_end"')) continue;
      let record;
      try {
        record = JSON.parse(line);
      } catch {
        continue;
      }
      const data = record.payload;
      if (record.type === 'session_meta') {
        if (data.id !== id || data.cwd !== cwd) return {};
        ide = new Map([
          ['Codex Desktop', 'Codex Desktop'],
          ['codex_cli_rs', 'Codex CLI'],
          ['codex_vscode', 'Codex VS Code'],
        ]).get(data.originator);
      } else if (record.type === 'turn_context') {
        model = data.model;
        reasoning = data.effort;
        servers.clear();
      } else if (data.type === 'mcp_tool_call_end' && data.result?.Ok && !data.result.Ok.isError) {
        const name = data.invocation?.server;
        if (/^[a-z][a-z0-9_-]{0,48}$/i.test(name || '')) servers.add(name);
      }
    }
    if (!model || !ide) return {};
    return {
      model: model === 'gpt-6.3-astra' ? 'GPT-6.3 Astra' : model,
      reasoning: reasoning === 'medium' ? 'Medium' : reasoning,
      ...(ide === 'Codex CLI' ? { cli: ide } : { ide }),
      mcp: [...servers].join(', '),
    };
  }
  return {};
}

export async function addCredits(path, env = process.env, cwd = process.cwd()) {
  const text = await readFile(path, 'utf8');
  if (/^(?:Merge |Revert "|fixup! |squash! )/.test(text)) return;
  const exec = (args, input) =>
    execFileSync('git', ['interpret-trailers', ...args], { cwd, input, encoding: 'utf8' });
  const existing = readCredits(exec(['--parse'], text));
  const supplied = {
    model: env.CHANGELOG_MODEL,
    reasoning: env.CHANGELOG_REASONING,
    ide: env.CHANGELOG_IDE,
    cli: env.CHANGELOG_CLI,
    mcp: env.CHANGELOG_MCP,
  };
  const captured = await consume(text, cwd);
  const session = Object.keys(captured).length
    ? captured
    : existing.model || supplied.model
      ? {}
      : await sessionCredits(env, cwd);
  const args = [];
  for (const [key, label] of Object.entries(labels)) {
    const value = supplied[key] || session[key];
    if (!value || existing[key] || /[\r\n]/.test(value)) continue;
    const trailer = label + ': ' + value;
    if (readCredits(trailer)[key] === value) args.push('--trailer', trailer);
  }
  if (args.length) await writeFile(path, exec(args, text));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await addCredits(process.argv[2]);
  } catch {
    console.warn('Changelog credits unavailable. Preserving the original commit message.');
  }
}
