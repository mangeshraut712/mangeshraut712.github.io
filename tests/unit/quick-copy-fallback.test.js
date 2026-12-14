import assert from 'node:assert/strict';
import test from 'node:test';
import { copyToClipboard } from '../../src/js/modules/quick-copy.js';

test('clipboard fallback cleans up and preserves focus on success and failure', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  globalThis.window = { isSecureContext: false };
  try {
    assert.equal(await copyToClipboard('code'), false);
    for (const outcome of ['throw', false, true]) {
      const attached = new Set();
      let focusedWith;
      let restoredWith;
      class Trigger {
        focus(options) {
          restoredWith = options;
          document.activeElement = this;
        }
      }
      globalThis.HTMLElement = Trigger;
      const trigger = new Trigger();
      const textArea = {
        style: {},
        focus: options => {
          focusedWith = options;
          document.activeElement = textArea;
        },
        select() {},
        remove: () => attached.delete(textArea),
      };
      globalThis.document = {
        activeElement: trigger,
        createElement: () => textArea,
        body: {
          appendChild: () => attached.add(textArea),
          removeChild: () => attached.delete(textArea),
        },
        execCommand: () => {
          if (outcome === 'throw') throw new Error('Clipboard not available');
          return outcome;
        },
      };
      assert.equal(await copyToClipboard('code'), outcome === true);
      assert.equal(attached.size, 0);
      assert.equal(document.activeElement, trigger);
      assert.deepEqual(focusedWith, { preventScroll: true });
      assert.deepEqual(restoredWith, { preventScroll: true });
    }
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    delete globalThis.window;
    delete globalThis.HTMLElement;
    delete globalThis.document;
  }
});
