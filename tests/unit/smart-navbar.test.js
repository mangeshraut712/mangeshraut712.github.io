import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../../src/js/utils/smart-navbar.js', import.meta.url), 'utf8');

function navbar(hrefs, sections = []) {
  const document = {
    readyState: 'loading',
    addEventListener() {},
    getElementById: id => sections.find(section => section.id === id),
    querySelectorAll: () => sections,
  };
  const links = hrefs.map(href => ({ getAttribute: () => href }));
  const context = vm.createContext({ document, links, window: { scrollY: 0, innerHeight: 800 } });
  vm.runInContext(source.slice(0, source.lastIndexOf('export {')), context);
  vm.runInContext('state.navLinks = links', context);
  return expression => vm.runInContext(expression, context);
}

test('the top fallback skips cross-page links, empty anchors and absent hrefs', () => {
  const run = navbar(['systems.html', 'other.html#intro', '#', null, '#home', '#work']);
  assert.deepEqual([...run('getNavSectionIds()')], ['home', 'work']);
  assert.equal(run('getVisibleSectionId()'), 'home');
});

test('only cross-page destinations cannot become local section IDs', () => {
  assert.deepEqual([...navbar(['systems.html'])('getNavSectionIds()')], []);
});

test('engineering pages still track sections without a menu entry', () => {
  const run = navbar(['systems.html'], [{ id: 'engineering' }, { id: 'extra' }]);
  assert.deepEqual([...run('getNavSectionIds()')], ['engineering', 'extra']);
});
