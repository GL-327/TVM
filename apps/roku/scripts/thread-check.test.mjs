import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runChecks } from './thread-check.mjs';

test('no MAIN|TASK-only objects on the render thread and no undeclared node fields', () => {
  assert.deepEqual(runChecks(), []);
});
