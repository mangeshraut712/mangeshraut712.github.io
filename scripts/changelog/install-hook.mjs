import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

const path = execFileSync('git', ['rev-parse', '--git-path', 'hooks/commit-msg'], {
  encoding: 'utf8',
}).trim();
const hook = `#!/bin/sh
# Portfolio changelog credits
if [ -f scripts/changelog/commit-credits.mjs ]; then
  node scripts/changelog/commit-credits.mjs "$1" || echo "Unable to collect changelog credits" >&2
fi
`;
try {
  await writeFile(path, hook, { flag: 'wx', mode: 0o755 });
} catch (error) {
  if (error.code !== 'EEXIST' || (await readFile(path, 'utf8')) !== hook) throw error;
}
console.log('Changelog hook installed for this checkout.');
