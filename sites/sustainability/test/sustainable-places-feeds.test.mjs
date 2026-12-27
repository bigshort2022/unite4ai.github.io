import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fetchJson,
  fetchPvWatts,
  normalizeForecast,
  normalizePower,
  normalizePvWatts,
} from '../src/lib/sustainable-places/evidence-service.mjs';
import { getCachedEvidence, setCachedEvidence } from '../src/lib/sustainable-places/evidence-cache.mjs';
import {
  fetchLocationEvidence,
  fetchLocationEvidenceProgressive,
  geocodeQuery,
} from '../src/lib/sustainable-places/feeds.mjs';

const observedAt = '2026-08-24T16:00:00.000Z';

test('normalizePower exposes annual climate values with source provenance', () => {
  const records = normalizePower({
    properties: {
      parameter: {
        ALLSKY_SFC_SW_DWN: { ANN: 5.82 },
        T2M: { ANN: 14.1 },
        WS10M: { ANN: 4.2 },
        PRECTOTCORR: { ANN: 2.4 },
      },
    },
    header: { range: 'January 2001 - December 2020' },
  }, observedAt);

  assert.deepEqual(records[0], {
    key: 'solar-resource',
    label: 'Solar resource',
    value: 5.82,
    unit: 'kWh/m²/day',
    source: 'NASA POWER',
    sourceUrl: 'https://power.larc.nasa.gov/',
    observedAt,
    coverage: 'global',
    status: 'live',
    confidence: 'medium',
    detail: '20-year climatology',
  });
  assert.equal(records.find((record) => record.key === 'wind-speed').value, 4.2);
});

test('normalizeForecast summarizes a seven-day daily forecast', () => {
  const records = normalizeForecast({
    daily: {
      time: ['2026-08-24', '2026-08-25', '2026-08-26'],
      temperature_2m_max: [28, 30, 32],
      temperature_2m_min: [14, 16, 18],
      precipitation_sum: [0, 1, 2],
      sunshine_duration: [36_000, 32_400, 39_600],
      wind_speed_10m_max: [20, 30, 25],
    },
  }, observedAt);

  assert.equal(records.find((record) => record.key === 'forecast-high').value, 30);
  assert.equal(records.find((record) => record.key === 'forecast-rain').value, 3);
  assert.equal(records.find((record) => record.key === 'forecast-wind').value, 30);
});

test('normalizePvWatts exposes annual production for a one-kilowatt system', () => {
  const records = normalizePvWatts({
    outputs: {
      ac_annual: 1640.44,
      capacity_factor: 18.73,
    },
  }, observedAt);

  assert.equal(records[0].key, 'pv-production');
  assert.equal(records[0].value, 1640);
  assert.equal(records[0].unit, 'kWh/kW/year');
  assert.equal(records[0].status, 'live');
  assert.equal(records[1].value, 18.7);
});

const json = (payload) => new Response(JSON.stringify(payload), {
  headers: { 'Content-Type': 'application/json' },
});
const liveEvidence = {
  observedAt,
  health: { power: 'live', forecast: 'unavailable', pvwatts: 'unavailable' },
  evidence: [{ key: 'solar-resource', value: 5, status: 'live' }],
};

test('normalizers reject missing primary observations rather than manufacturing live values', () => {
  for (const value of [undefined, null, -999, NaN]) {
    assert.throws(() => normalizePower({
      properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: value } } },
    }));
    assert.throws(() => normalizePvWatts({ outputs: { ac_annual: value } }));
  }
  assert.throws(() => normalizeForecast({ daily: { time: ['2026-08-24'], temperature_2m_max: [null] } }));
  assert.throws(() => normalizeForecast({ daily: { time: ['2026-08-24'] } }));
});

test('normalizers keep real zero observations and omit missing secondary observations', () => {
  assert.deepEqual(
    normalizePower({ properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: 0 } } } }).map(({ key, value }) => [key, value]),
    [['solar-resource', 0]],
  );
  assert.deepEqual(
    normalizeForecast({ daily: { time: ['2026-08-24'], temperature_2m_max: [0] } }).map(({ key, value }) => [key, value]),
    [['forecast-high', 0]],
  );
  assert.deepEqual(
    normalizePvWatts({ outputs: { ac_annual: 0 } }).map(({ key, value }) => [key, value]),
    [['pv-production', 0]],
  );
});

test('PVWatts requests face the equator in both hemispheres', async (t) => {
  const azimuths = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    azimuths.push(new URL(url).searchParams.get('azimuth'));
    return json({ outputs: { ac_annual: 1500 } });
  });
  await fetchPvWatts(-33, 151, observedAt);
  await fetchPvWatts(40, -105, observedAt);
  assert.deepEqual(azimuths, ['0', '180']);
});

test('fetchJson passes an already-aborted signal to fetch', async (t) => {
  const controller = new AbortController();
  controller.abort();
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
    signal.throwIfAborted();
    throw new Error('Expected an aborted signal');
  });
  await assert.rejects(fetchJson('https://example.test', { signal: controller.signal }), { name: 'AbortError' });
});

for (const [name, load] of [
  ['batch', fetchLocationEvidence],
  ['progressive', fetchLocationEvidenceProgressive],
]) {
  test(`${name} rejects an aborted cached load without publishing`, async (t) => {
    const location = { latitude: name === 'batch' ? 10 : 11, longitude: 20 };
    setCachedEvidence(location.latitude, location.longitude, liveEvidence);
    const controller = new AbortController();
    controller.abort();
    let updates = 0;
    t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network access'); });
    await assert.rejects(load({
      ...location, signal: controller.signal, onUpdate: () => { updates += 1; },
    }), { name: 'AbortError' });
    assert.equal(updates, 0);
  });

  test(`${name} ignores an API result aborted while its body resolves`, async (t) => {
    const location = { latitude: name === 'batch' ? 12 : 13, longitude: 20 };
    const controller = new AbortController();
    let updates = 0;
    t.mock.method(globalThis, 'fetch', async () => ({
      ok: true,
      json: async () => {
        controller.abort();
        return liveEvidence;
      },
    }));
    await assert.rejects(load({
      ...location, signal: controller.signal, onUpdate: () => { updates += 1; },
    }), { name: 'AbortError' });
    assert.equal(updates, 0);
    assert.equal(getCachedEvidence(location.latitude, location.longitude), null);
  });

  test(`${name} does not cache total failure but retains healthy partial evidence`, async (t) => {
    const location = { latitude: name === 'batch' ? 14 : 15, longitude: 20 };
    const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('down', { status: 503 }));
    const failed = await load(location);
    assert.deepEqual(failed.health, { power: 'unavailable', forecast: 'unavailable', pvwatts: 'unavailable' });
    assert.equal(getCachedEvidence(location.latitude, location.longitude), null);

    fetchMock.mock.mockImplementation(async (url) => String(url).includes('power.larc')
      ? json({ properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: 6 } } } })
      : new Response('down', { status: 503 }));
    const partial = await load(location);
    assert.deepEqual(partial.health, { power: 'live', forecast: 'unavailable', pvwatts: 'unavailable' });
    assert.equal(partial.evidence.find(({ key }) => key === 'solar-resource').value, 6);
    assert.equal(partial.evidence.find(({ key }) => key === 'pv-production').status, 'modeled');
    assert.deepEqual(getCachedEvidence(location.latitude, location.longitude), partial);
  });

  test(`${name} rejects cancellation during upstream fallback without caching`, async (t) => {
    const location = { latitude: name === 'batch' ? 16 : 17, longitude: 20 };
    const controller = new AbortController();
    let updates = 0;
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (String(url).startsWith('/api/')) return new Response('down', { status: 503 });
      controller.abort();
      return json({ properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: 6 } } } });
    });
    await assert.rejects(load({
      ...location, signal: controller.signal, onUpdate: () => { updates += 1; },
    }), { name: 'AbortError' });
    assert.equal(updates, 0);
    assert.equal(getCachedEvidence(location.latitude, location.longitude), null);
  });
}

test('geocode accepts zero coordinates from the API without a second lookup', async (t) => {
  const result = { latitude: 0, longitude: 0, label: 'Origin' };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => json(result));
  assert.deepEqual(await geocodeQuery('Origin'), result);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('geocode cancellation never starts a fallback lookup', async (t) => {
  const controller = new AbortController();
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    controller.abort();
    throw controller.signal.reason;
  });
  await assert.rejects(geocodeQuery('Origin', controller.signal), { name: 'AbortError' });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('geocode rejects missing upstream coordinates instead of coercing them to zero', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => String(url).startsWith('/api/')
    ? new Response('down', { status: 503 })
    : json([{ lat: null, lon: '10', display_name: 'Unknown' }]));
  await assert.rejects(geocodeQuery('Unknown'), /coordinates/);
});

test('geocode does not retry when an aborted API lookup resolves with an error status', async (t) => {
  const controller = new AbortController();
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    controller.abort();
    return new Response('down', { status: 503 });
  });
  await assert.rejects(geocodeQuery('Origin', controller.signal), { name: 'AbortError' });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('an API response containing only modeled evidence does not prevent direct recovery', async (t) => {
  const location = { latitude: 18, longitude: 20 };
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).startsWith('/api/')) {
      return json({
        health: { power: 'unavailable', forecast: 'unavailable', pvwatts: 'unavailable' },
        evidence: [{ key: 'solar-resource', value: 5.8, status: 'modeled' }],
      });
    }
    if (String(url).includes('power.larc')) {
      return json({ properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: 7 } } } });
    }
    return new Response('down', { status: 503 });
  });
  const result = await fetchLocationEvidenceProgressive(location);
  assert.equal(result.health.power, 'live');
  assert.equal(result.evidence.find(({ key }) => key === 'solar-resource').value, 7);
  assert.equal(getCachedEvidence(location.latitude, location.longitude).health.power, 'live');
});
