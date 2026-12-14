import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFragment } from 'parse5';
import { Marked } from 'marked';
import DOMPurify from 'isomorphic-dompurify';
import katex from 'katex';
import markedFootnote from 'marked-footnote';
import { markdownService } from '../../src/js/services/MarkdownService.js';

// Use the same package exports as scripts/build/rich-markdown-entry.js.
// The generated vendor bundle targets a browser window; the source exports
// also let this test exercise the actual parser, sanitizer and KaTeX in Node.
markdownService._vendor = { Marked, DOMPurify, katex, markedFootnote };
markdownService._ensureConfigured();

function textContent(node) {
  if (node.nodeName === '#text') return node.value;
  return (node.childNodes || []).map(textContent).join('');
}

function codeText(html) {
  const values = [];
  const visit = node => {
    if (node.tagName === 'code') values.push(textContent(node).trimEnd());
    for (const child of node.childNodes || []) visit(child);
  };
  visit(parseFragment(html));
  return values;
}

const codeCases = [
  ['backtick fence', '```bash\necho $HOME $PATH\n```', 'echo $HOME $PATH'],
  ['tilde fence', '~~~bash\necho $HOME $PATH\n~~~', 'echo $HOME $PATH'],
  [
    'long fence containing a shorter fence',
    '````bash\n```\necho $HOME $PATH\n```\n````',
    '```\necho $HOME $PATH\n```',
  ],
  ['unfinished fence', '```bash\necho $HOME $PATH', 'echo $HOME $PATH'],
  ['indented block', '    echo $HOME $PATH\n', 'echo $HOME $PATH'],
  ['single-backtick span', 'Run `echo $HOME $PATH` now.', 'echo $HOME $PATH'],
  ['double-backtick span', 'Run ``echo `$HOME` $PATH`` now.', 'echo `$HOME` $PATH'],
  ['fence in a blockquote', '> ```bash\n> echo $HOME $PATH\n> ```', 'echo $HOME $PATH'],
  ['fence in a list', '- command:\n\n  ```bash\n  echo $HOME $PATH\n  ```', 'echo $HOME $PATH'],
];

for (const [name, markdown, expected] of codeCases) {
  test(`rich math rendering preserves literal code in ${name}`, () => {
    const html = markdownService.render(markdown);
    assert.deepEqual(codeText(html), [expected]);
    assert.doesNotMatch(html, /katex/);
  });
}

test('renders math adjacent to literal shell code without changing the copied command', () => {
  const html = markdownService.render('Run `echo $HOME $PATH` then compute $x^2$.');
  assert.deepEqual(codeText(html), ['echo $HOME $PATH']);
  assert.match(html, /class="katex"/);
  assert.match(html, /annotation>x\^2<\/annotation>/);
});

for (const [name, markdown] of [
  ['inline dollar', '$x^2$'],
  ['display dollar', '$$x^2$$'],
  ['inline backslash', String.raw`\(x^2\)`],
  ['display backslash', String.raw`\[x^2\]`],
  ['display across blank lines', '$$\nx^2\n\n+y^2\n$$'],
]) {
  test(`keeps ${name} math rendering outside code`, () => {
    const html = markdownService.render(markdown);
    assert.match(html, /class="katex"/);
    assert.deepEqual(codeText(html), []);
  });
}

test('keeps details, spoilers and footnotes while rendering math', () => {
  const html = markdownService.render(
    '::: More\n`echo $HOME $PATH` and $x$\n:::\n\n||Hidden|| note[^1]\n\n[^1]: Source'
  );
  assert.deepEqual(codeText(html), ['echo $HOME $PATH']);
  assert.match(html, /<details/);
  assert.match(html, /rich-spoiler/);
  assert.match(html, /class="katex"/);
  assert.match(html, /<section[^>]*footnotes[\s\S]*Source/);
});

test('keeps separate code spans and a preceding dollar opener literal', () => {
  const html = markdownService.render('Use `$HOME` and `$PATH`; it costs $5 to run `echo $HOME`.');
  assert.deepEqual(codeText(html), ['$HOME', '$PATH', 'echo $HOME']);
  assert.doesNotMatch(html, /katex/);
});

test('does not pair a stray display opener with dollars inside a later fence', () => {
  const html = markdownService.render('$$\nnot closed\n\n```bash\necho $$\n```');
  assert.deepEqual(codeText(html), ['echo $$']);
  assert.doesNotMatch(html, /katex/);
});

test('keeps raw inline HTML code literal while rendering adjacent math', () => {
  const html = markdownService.render('<code>$x$</code> and $y$');
  assert.deepEqual(codeText(html), ['$x$']);
  assert.equal((html.match(/class="katex"/g) || []).length, 1);
});

test('keeps multiline code spans containing standalone dollar delimiters literal', () => {
  const html = markdownService.render('Code `first\n$$\necho $HOME\n$$\nlast` then $x$.');
  assert.deepEqual(codeText(html), ['first $$ echo $HOME $$ last']);
  assert.equal((html.match(/class="katex"/g) || []).length, 1);
});

test('paragraph-initial multiline code span', () => {
  const html = markdownService.render('`first\n$$\necho $HOME\n$$\nlast` then $x$.');
  assert.deepEqual(codeText(html), ['first $$ echo $HOME $$ last']);
});

test('quoted multiline code span', () => {
  const html = markdownService.render('> `first\n> $$\n> echo $HOME\n> $$\n> last`');
  assert.deepEqual(codeText(html), ['first $$ echo $HOME $$ last']);
  assert.doesNotMatch(html, /katex/);
});

test('list-item multiline code span', () => {
  const html = markdownService.render('- `first\n  $$\n  echo $HOME\n  $$\n  last`');
  assert.deepEqual(codeText(html), ['first $$ echo $HOME $$ last']);
  assert.doesNotMatch(html, /katex/);
});

test('stray display opener before a quoted fence', () => {
  const html = markdownService.render('$$\nnot closed\n\n> ```bash\n> echo $$\n> ```');
  assert.deepEqual(codeText(html), ['echo $$']);
  assert.doesNotMatch(html, /katex/);
});

test('stray display opener before indented code', () => {
  const html = markdownService.render('$$\nnot closed\n\n    echo $$\n');
  assert.deepEqual(codeText(html), ['echo $$']);
  assert.doesNotMatch(html, /katex/);
});

function mathText(html) {
  const values = [];
  const visit = node => {
    if (node.attrs?.some(attr => attr.name === 'class' && attr.value === 'katex-html')) {
      values.push(textContent(node));
    }
    for (const child of node.childNodes || []) visit(child);
  };
  visit(parseFragment(html));
  return values;
}

for (const [name, markdown] of [
  ['body cell', '| Expression |\n| --- |\n| $\\|v\\|$ |'],
  ['header cell', '| $\\|v\\|$ |\n| --- |\n| value |'],
  ['nested emphasis', '| Expression |\n| --- |\n| **$\\|v\\|$** |'],
  ['code before math in the same cell', '| Expression |\n| --- |\n| `$\\|v\\|$` then $\\|v\\|$ |'],
]) {
  test(`preserves escaped TeX pipes in a table ${name}`, () => {
    assert.deepEqual(mathText(markdownService.render(markdown)), ['∥v∥']);
  });
}

test('keeps table text and code pipes literal beside repeated norm expressions', () => {
  const html = markdownService.render(
    '| Label | Expression |\n| --- | --- |\n| a\\|b | $\\|v\\|$ |\n| `$\\|v\\|$` | $\\|v\\|$ |'
  );
  assert.deepEqual(mathText(html), ['∥v∥', '∥v∥']);
  assert.deepEqual(codeText(html), ['$|v|$']);
  assert.match(html, /a\|b/);
});

test('renders math and formatting in link labels without changing the destination', () => {
  const html = markdownService.render('[Compute **$x^2$**](https://example.com/reference)');
  assert.deepEqual(mathText(html), ['x2']);
  assert.match(html, /<strong>/);
  assert.match(html, /href="https:\/\/example.com\/reference"/);
});

test('keeps code in a link label literal', () => {
  const html = markdownService.render('[`echo $HOME $PATH`](https://example.com/reference)');
  assert.deepEqual(codeText(html), ['echo $HOME $PATH']);
  assert.doesNotMatch(html, /katex/);
});

test('keeps a norm expression in a linked table cell', () => {
  const html = markdownService.render(
    '| Expression |\n| --- |\n| [**$\\|v\\|$**](https://example.com/reference) |'
  );
  assert.deepEqual(mathText(html), ['∥v∥']);
});

test('keeps the existing link URL policy when parsing a math label', () => {
  const html = markdownService.render('[Compute $x$](javascript:alert(1))');
  assert.deepEqual(mathText(html), ['x']);
  assert.doesNotMatch(html, /<a\b/);
});

test('even backslashes before a table delimiter', () => {
  assert.deepEqual(
    mathText(markdownService.render('| A | B |\n| --- | --- |\n| $\\|v\\|$\\\\| $\\|v\\|$ |')),
    ['\u2225v\u2225', '\u2225v\u2225']
  );
});

test('different norm expressions after an even-backslash delimiter', () => {
  assert.deepEqual(
    mathText(markdownService.render('| A | B |\n| --- | --- |\n| $\\|a\\|$\\\\| $\\|b\\|$ |')),
    ['\u2225a\u2225', '\u2225b\u2225']
  );
});

test('keeps an indented code block at the start of details literal', () => {
  const html = markdownService.render('::: Command\n    echo $HOME $PATH\n:::');
  assert.deepEqual(codeText(html), ['echo $HOME $PATH']);
  assert.doesNotMatch(html, /katex/);
});
