import assert from 'node:assert/strict';
import test from 'node:test';

async function navbar(t, hrefs, rectangles = {}, scrollY = 0) {
  const sections = Object.entries(rectangles).map(([id, [top, bottom]]) => ({
    id,
    getBoundingClientRect: () => ({ top, bottom }),
  }));
  const links = hrefs.map(href => {
    const classes = new Set();
    return {
      dataset: href?.startsWith('#') ? {} : { navSection: 'engineering' },
      getAttribute: name => (name === 'href' ? href : null),
      classList: {
        contains: name => classes.has(name),
        toggle: (name, active) => (active ? classes.add(name) : classes.delete(name)),
      },
      addEventListener() {},
      setAttribute() {},
      removeAttribute() {},
    };
  });
  const nav = {
    dataset: {},
    offsetHeight: 48,
    querySelectorAll: () => links,
    querySelector: () => null,
    classList: { toggle() {} },
  };
  const queried = new Set();
  globalThis.document = {
    readyState: 'loading',
    addEventListener() {},
    querySelector: () => nav,
    querySelectorAll: selector => (selector === 'main > section[id]' ? sections : []),
    getElementById(id) {
      queried.add(id);
      return sections.find(section => section.id === id);
    },
  };
  globalThis.window = {
    scrollY,
    innerHeight: 800,
    innerWidth: 720,
    location: { hash: '' },
    addEventListener() {},
    removeEventListener() {},
  };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  const { initSmartNavbar, destroySmartNavbar } =
    await import('../../src/js/utils/smart-navbar.js');
  initSmartNavbar();
  const active = links
    .filter(link => link.classList.contains('active'))
    .map(link => link.getAttribute('href'));
  destroySmartNavbar();
  return { active, queried };
}

test('an empty page falls back to Home and looks up only local section IDs', async t => {
  const { active, queried } = await navbar(t, [
    'systems.html',
    'other.html#intro',
    '#',
    null,
    '#home',
    '#work',
  ]);
  assert.deepEqual(active, ['#home']);
  assert.deepEqual(queried, new Set(['engineering', 'home', 'work']));
});

test('only cross-page destinations leave the menu inactive', async t => {
  const { active, queried } = await navbar(t, ['systems.html']);
  assert.deepEqual(active, []);
  assert.deepEqual(queried, new Set(['engineering']));
});

test('the section with greater reading-band overlap wins after scrolling', async t => {
  // With a 48px nav and an 800px viewport the reading band spans 120 to 376.
  const { active } = await navbar(
    t,
    ['#home', '#work', '#next'],
    {
      home: [-200, 145],
      work: [145, 390],
      next: [390, 800],
    },
    500
  );
  assert.deepEqual(active, ['#work']);
});

test('an unlinked engineering page section clears the menu highlight', async t => {
  const { active } = await navbar(
    t,
    ['systems.html', '#home'],
    {
      engineering: [-200, 145],
      extra: [145, 450],
    },
    500
  );
  assert.deepEqual(active, []);
});
