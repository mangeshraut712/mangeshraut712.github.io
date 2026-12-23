import test from 'node:test';
import assert from 'node:assert/strict';
import { getFormsApiBase, submitStoredForm } from '../../src/js/services/form-submission.js';

test('structured API errors give readers a useful message rather than object coercion', async () => {
  for (const payload of [
    { detail: [{ msg: 'Invalid input' }] },
    { error: { code: 'unavailable' } },
  ]) {
    await assert.rejects(
      submitStoredForm(
        '/api/contact',
        {},
        {
          fetchImpl: async () => ({ ok: false, status: 422, json: async () => payload }),
        }
      ),
      { message: 'The form could not be saved. Please try again.' }
    );
  }
});

test('both static portfolio sites can contact the Worker before page configuration loads', () => {
  for (const hostname of ['mangeshraut712.github.io', 'mangeshrautarchive.vercel.app']) {
    assert.equal(getFormsApiBase({ hostname }), 'https://assistme-chat.mangeshraut712.workers.dev');
  }
  assert.equal(getFormsApiBase({ hostname: 'localhost' }), 'http://127.0.0.1:8001');
});
