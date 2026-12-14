import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inlineHeadScripts, removePageComments } from '../../scripts/build/html-edits.mjs';

test('inline only the intended external scripts, preserving script text and other markup', () => {
  const scripts = new Map([['head.js', '<script>start()</script>']]);
  const before = '<p class="unchanged">Text</p><!-- <script src="head.js"></script> -->';
  const after = '<script defer src="head.js"></script><script src="other.js"></script>';
  const html = before + "<script src='head.js?v=4'></script>" + after;
  assert.equal(inlineHeadScripts(html, scripts), before + scripts.get('head.js') + after);
});

test('remove ordinary HTML comments without rewriting raw script text or conditional comments', () => {
  const script = '<script>const s = "<!-- literal -->";</script>';
  const conditional = '<!--[if IE]>legacy<![endif]-->';
  const text = '<p title="<!-- literal -->">text</p>';
  assert.equal(
    removePageComments(script + '<!-- note -->' + conditional + text),
    script + conditional + text
  );
});
