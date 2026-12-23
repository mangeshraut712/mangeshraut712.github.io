/* global process */
import { execFileSync } from 'node:child_process';
const code = process.argv[2];
if (!/^[0-9a-f]{32}$/.test(code || ''))
  throw Error('Use the 32-character code shown on the owner consent page.');
execFileSync(
  'npx',
  [
    'wrangler',
    'd1',
    'execute',
    'INBOX',
    '--remote',
    '--command',
    `INSERT INTO owner_approvals(challenge,expires) VALUES ('${code}',unixepoch()+300)`,
  ],
  { stdio: 'inherit' }
);
