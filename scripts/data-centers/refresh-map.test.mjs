import assert from 'node:assert/strict';
import test from 'node:test';
import { isMapSnapshot, normalizeQLever } from './refresh-map.mjs';

const timestamp = new Date('2026-01-01T12:00:00Z');
const response = {
  meta: { 'result-size-total': 3 },
  results: {
    bindings: [
      { pt: { value: 'POINT(-154.982 20.048)' }, name: 'Not published' },
      { pt: { value: 'POINT(-155.003 20.041)' } },
      { pt: { value: 'POINT(180 90)' } },
    ],
  },
};

test('generalizes, merges and strips attributes from OSM features', () => {
  const snapshot = normalizeQLever(response, timestamp);
  assert.ok(isMapSnapshot(snapshot));
  assert.equal(snapshot.source.timestamp, '2026-01-01T12:00:00.000Z');
  assert.deepEqual(snapshot.points, [{ lat: 90, lon: -180 }, { lat: 20, lon: -155 }]);
  assert.equal(isMapSnapshot({ ...snapshot, points: [{ lat: 20.012345, lon: -155 }] }), false);
  assert.equal(isMapSnapshot({ ...snapshot, points: [{ lat: 20, lon: -155, id: 1 }] }), false);
});

test('rejects incomplete or malformed source results', () => {
  assert.throws(() => normalizeQLever({ ...response, exception: 'runtime error' }, timestamp));
  assert.throws(() => normalizeQLever({ ...response, results: { bindings: [] } }, timestamp));
  assert.throws(() => normalizeQLever({ ...response, meta: { 'result-size-total': 4 } }, timestamp));
  assert.throws(() => normalizeQLever({
    ...response, meta: { 'result-size-total': 1 }, results: { bindings: [{ pt: { value: 'POINT(180 91)' } }] },
  }, timestamp));
});
