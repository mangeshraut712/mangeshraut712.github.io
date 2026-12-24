// Emit only the portfolio bundle. The repository's api/ directory belongs to FastAPI.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const output = '.vercel/output';
const config = JSON.parse(await readFile('dist/build-config.json', 'utf8'));
if (!config.gitCommit || config.gitCommit !== process.env.VERCEL_GIT_COMMIT_SHA) {
  throw new Error('Static bundle does not match the deployment commit');
}

await mkdir(output, { recursive: true });
await cp('dist', output + '/static', {
  recursive: true,
  filter: path => !path.endsWith('/.DS_Store') && !path.endsWith('/CNAME'),
});

const subpage = '/(systems|monitor|travel|uses|changelog|cities)';
const routes = [
  { src: subpage + '/$', status: 308, headers: { Location: '/$1' } },
  {
    src: '/(build-config[.]json|service-worker[.]js)',
    headers: { 'Cache-Control': 'no-cache' },
    continue: true,
  },
  // These snapshots are refreshed in the Pages workflow even when main hasn't changed.
  ...['github-stats.json', 'work-evidence.js', 'changelog-commits.json'].map(file => ({
    src: '/js/data/' + file.replace('.', '[.]') + '$',
    dest: 'https://mangeshraut712.github.io/mangeshrautarchive/js/data/' + file,
  })),
  { handle: 'filesystem' },
  { src: subpage + '$', dest: '/$1.html' },
  { src: '/(.*)', status: 404, dest: '/404.html' },
];
await writeFile(output + '/config.json', JSON.stringify({ version: 3, routes }));
