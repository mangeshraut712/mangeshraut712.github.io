import { parse } from 'parse5';

// Edit parser-reported source ranges so untouched markup stays byte-for-byte intact.
function rewrite(html, replacement) {
  const edits = [];
  function visit(node) {
    const location = node.sourceCodeLocation;
    if (location) {
      const text = replacement(node, location);
      if (text !== undefined) {
        edits.push({ start: location.startOffset, end: location.endOffset, text });
        return;
      }
    }
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(parse(html, { sourceCodeLocationInfo: true }));
  let result = '';
  let offset = 0;
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    result += html.slice(offset, edit.start) + edit.text;
    offset = edit.end;
  }
  return result + html.slice(offset);
}

export function inlineHeadScripts(html, scripts) {
  return rewrite(html, (node, location) => {
    if (node.tagName !== 'script' || !location.endTag || node.childNodes.length) return;
    // Scripts with scheduling, module or other attributes must retain their semantics.
    if (node.attrs.length !== 1 || node.attrs[0].name !== 'src') return;
    return scripts.get(node.attrs[0].value.split('?')[0]);
  });
}

export function removePageComments(html) {
  return rewrite(html, node => {
    if (node.nodeName === '#comment' && !/^\s*\[?if\b/i.test(node.data)) return '';
  });
}
