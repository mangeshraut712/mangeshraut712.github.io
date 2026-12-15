import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import prettier from 'prettier';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const output = resolve(root, 'src/js/data/markdown-blog-posts.js');

export async function readMarkdownPosts(directory = resolve(root, 'content/blog')) {
  const filenames = (await readdir(directory)).filter(name => name.endsWith('.md')).sort();
  const posts = [];
  for (const filename of filenames) {
    const source = await readFile(resolve(directory, filename), 'utf8');
    const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/);
    if (!match) throw new Error(`${filename}: expected YAML frontmatter and Markdown body`);
    const metadata = yaml.load(match[1], { schema: yaml.JSON_SCHEMA });
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata))
      throw new Error(`${filename}: expected a metadata mapping`);
    for (const key of [
      'id',
      'title',
      'kicker',
      'summary',
      'readerPromise',
      'pullQuote',
      'date',
      'updatedAt',
    ]) {
      if (typeof metadata[key] !== 'string' || !metadata[key].trim())
        throw new Error(`${filename}: missing string ${key}`);
    }
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(metadata.id) ||
      metadata.id !== basename(filename, '.md')
    )
      throw new Error(`${filename}: id must match the filename slug`);
    for (const key of ['tags', 'highlights']) {
      if (
        !Array.isArray(metadata[key]) ||
        !metadata[key].length ||
        metadata[key].some(value => typeof value !== 'string' || !value.trim())
      )
        throw new Error(`${filename}: expected nonempty ${key}`);
    }
    const content = match[2].trim();
    const readTime = `${Math.ceil(content.split(/\s+/).length / 190 + 1.5)} min read`;
    posts.push({ ...metadata, readTime, content });
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export async function renderMarkdownPosts() {
  const posts = await readMarkdownPosts();
  const config = (await prettier.resolveConfig(output)) || {};
  return prettier.format(
    `// Generated from content/blog/*.md by npm run build:blog-content. Do not edit.\nexport const markdownBlogPosts = ${JSON.stringify(posts)};\n`,
    { ...config, parser: 'babel' }
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const generated = await renderMarkdownPosts();
  const current = await readFile(output, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  if (process.argv.includes('--check')) {
    if (current !== generated) {
      console.error('Markdown blog data is stale. Run npm run build:blog-content.');
      process.exitCode = 1;
    } else console.log('Markdown blog data matches its source files.');
  } else if (current !== generated) {
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, generated);
    console.log('Generated Markdown blog data.');
  } else console.log('Markdown blog data is current.');
}
