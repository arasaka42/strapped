// Proves the runner finds and runs tests in test/. Replaced by real tests from M1.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('runner executes tests in test/', () => {
  assert.equal(1 + 1, 2);
});
