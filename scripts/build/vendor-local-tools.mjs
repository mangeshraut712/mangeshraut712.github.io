import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

await build({
  entryPoints: ['node_modules/decimal.js/decimal.mjs'],
  outfile: 'src/js/vendor/decimal.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  legalComments: 'inline',
});

await build({
  entryPoints: ['tools/cities/scene.js'],
  outfile: 'src/js/vendor/cities.js',
  bundle: true,
  format: 'esm',
  target: ['es2020'],
  minify: true,
  banner: { js: '/*! ' + (await readFile('node_modules/three/LICENSE', 'utf8')) + ' */' },
});
