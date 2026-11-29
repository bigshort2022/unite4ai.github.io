import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizePreference } from '../src/preferences.ts';

const counts = (wins=0, losses=0, ties=0, neither=0, skips=0) => ({wins, losses, ties, neither, skips});

test('computes preference using only wins, losses and half ties and reports all outcomes', () => {
  const rows = [counts(1), counts(0, 1), counts(0, 0, 1), counts(0, 0, 0, 1), counts(0, 0, 0, 0, 1)];
  const result = summarizePreference(rows);
  assert.deepEqual(result.counts, counts(1, 1, 1, 1, 1));
  assert.equal(result.denominator, 3);
  assert.equal(result.win_rate, 0.5);
  assert.equal(result.items, 5);
  assert.ok(result.interval[0] <= result.win_rate && result.interval[1] >= result.win_rate);
  assert.deepEqual(result, summarizePreference(rows));
});

test('reports no estimated rate or interval without decided comparisons', () => {
  const result = summarizePreference([counts(0, 0, 0, 1), counts(0, 0, 0, 0, 1)]);
  assert.equal(result.denominator, 0);
  assert.equal(result.win_rate, null);
  assert.equal(result.interval, null);
});

test('one unanimous item produces a bounded degenerate interval', () => {
  const result = summarizePreference([counts(1)]);
  assert.equal(result.win_rate, 1);
  assert.deepEqual(result.interval, [1, 1]);
});
