import test from 'node:test';
import assert from 'node:assert/strict';
import { isStaleExpectedTimestamp } from '../server/concurrency.mjs';

test('isStaleExpectedTimestamp flags strictly newer server timestamps', () => {
  assert.equal(
    isStaleExpectedTimestamp('2026-12-07T20:10:00.000Z', '2026-12-07T20:09:00.000Z'),
    true,
  );
  assert.equal(
    isStaleExpectedTimestamp('2026-12-07T20:10:00+00:00', '2026-12-07T15:09:59-05:00'),
    true,
  );
});

test('isStaleExpectedTimestamp allows matching, older, missing, or invalid timestamps', () => {
  assert.equal(
    isStaleExpectedTimestamp('2026-12-07T20:10:00.000Z', '2026-12-07T20:10:00.000Z'),
    false,
  );
  assert.equal(
    isStaleExpectedTimestamp('2026-12-07T20:08:00.000Z', '2026-12-07T20:10:00.000Z'),
    false,
  );
  assert.equal(isStaleExpectedTimestamp(null, '2026-12-07T20:10:00.000Z'), false);
  assert.equal(isStaleExpectedTimestamp('2026-12-07T20:10:00.000Z', null), false);
  assert.equal(isStaleExpectedTimestamp(undefined, undefined), false);
  assert.equal(isStaleExpectedTimestamp('', '2026-12-07T20:10:00.000Z'), false);
  assert.equal(isStaleExpectedTimestamp('not-a-date', '2026-12-07T20:10:00.000Z'), false);
  assert.equal(isStaleExpectedTimestamp('2026-12-07T20:10:00.000Z', 'not-a-date'), false);
});
