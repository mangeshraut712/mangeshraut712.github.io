import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  readMarkdownPosts,
  renderMarkdownPosts,
} from '../../scripts/build/generate-markdown-posts.mjs';
import { markdownBlogPosts } from '../../src/js/data/markdown-blog-posts.js';
import { blogPosts } from '../../src/js/modules/blog-data.js';

test('published Markdown posts and tracked browser data stay in sync', async () => {
  const posts = await readMarkdownPosts();
  assert.equal(posts.length, 2);
  assert.deepEqual(markdownBlogPosts, posts);
  for (const post of posts) {
    assert.equal(blogPosts.filter(item => item.id === post.id).length, 1);
    assert.match(post.date, /^2026-12-\d{2}$/);
    assert.ok(post.content.includes('### Sources'));
  }
  assert.equal(
    await readFile(new URL('../../src/js/data/markdown-blog-posts.js', import.meta.url), 'utf8'),
    await renderMarkdownPosts()
  );
});

test('Markdown authoring rejects malformed metadata and mismatched public slugs', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'portfolio-blog-'));
  try {
    const file = resolve(directory, 'example.md');
    await writeFile(file, '# No frontmatter\n');
    await assert.rejects(readMarkdownPosts(directory), /expected YAML frontmatter/);
    const example = await readFile(
      new URL('../../content/blog/google-gemini-agent-2026.md', import.meta.url),
      'utf8'
    );
    await writeFile(file, example);
    await assert.rejects(readMarkdownPosts(directory), /id must match the filename slug/);
    await writeFile(file, example.replace(/^title:.*\n/m, ''));
    await assert.rejects(readMarkdownPosts(directory), /missing string title/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
