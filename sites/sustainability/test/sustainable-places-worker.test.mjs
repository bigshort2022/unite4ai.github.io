import assert from 'node:assert/strict';
import test from 'node:test';

import worker from '../workers/evidence-api/index.js';

const json = (payload) => new Response(JSON.stringify(payload), {
  headers: { 'Content-Type': 'application/json' },
});

async function withFetch(stub, run) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

const call = (path) => worker.fetch(new Request(`https://example.test${path}`), {});

test('evidence rejects missing or blank coordinates instead of treating them as 0,0', async () => {
  let upstreamCalls = 0;
  await withFetch(async () => { upstreamCalls += 1; return json({}); }, async () => {
    for (const path of ['/api/evidence', '/api/evidence?lat=10', '/api/evidence?lat=&lng=%20', '/api/evidence?lat=abc&lng=5']) {
      const response = await call(path);
      assert.equal(response.status, 400, path);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    }
  });
  assert.equal(upstreamCalls, 0);
});

test('evidence rejects out-of-range coordinates', async () => {
  let upstreamCalls = 0;
  await withFetch(async () => { upstreamCalls += 1; return json({}); }, async () => {
    assert.equal((await call('/api/evidence?lat=91&lng=0')).status, 400);
    assert.equal((await call('/api/evidence?lat=0&lng=-181')).status, 400);
  });
  assert.equal(upstreamCalls, 0);
});

test('evidence returns 502 without caching when every upstream fails', async () => {
  const path = '/api/evidence?lat=-33.87&lng=151.21';

  await withFetch(async () => new Response('down', { status: 503 }), async () => {
    const response = await call(path);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.deepEqual(await response.json(), {
      error: 'Upstream sources unavailable',
      health: { power: 'unavailable', forecast: 'unavailable', pvwatts: 'unavailable' },
    });
  });

  const requested = [];
  await withFetch(async (url) => {
    requested.push(String(url));
    if (String(url).includes('power.larc.nasa.gov')) {
      return json({ properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: 5.123 } } } });
    }
    if (String(url).includes('open-meteo.com')) return json({ daily: { temperature_2m_max: [20, 22] } });
    return json({ outputs: { ac_annual: 1500.4 } });
  }, async () => {
    const response = await call(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=900');
    const body = await response.json();
    assert.equal(body.cache, 'miss');
    assert.deepEqual(body.health, { power: 'live', forecast: 'live', pvwatts: 'live' });
    assert.equal(body.evidence.find((record) => record.key === 'solar-resource').value, 5.12);
  });
  assert.equal(requested.length, 3);
  // Southern-hemisphere arrays face north.
  assert.match(requested.find((url) => url.includes('pvwatts')), /azimuth=0&/);
});

test('evidence rejects a NASA POWER payload without an annual value', async () => {
  await withFetch(async (url) => {
    if (String(url).includes('power.larc.nasa.gov')) {
      return json({ properties: { parameter: { ALLSKY_SFC_SW_DWN: {} } } });
    }
    return new Response('down', { status: 503 });
  }, async () => {
    const response = await call('/api/evidence?lat=40.01&lng=-105.27');
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const body = await response.json();
    assert.equal(body.health.power, 'unavailable');
  });
});

test('geocode returns 502 when the upstream answers 429 with HTML', async () => {
  await withFetch(async () => new Response('<html>Too Many Requests</html>', {
    status: 429,
    headers: { 'Content-Type': 'text/html' },
  }), async () => {
    const response = await call('/api/geocode?q=Boulder');
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(typeof (await response.json()).error, 'string');
  });
});

test('invalid successful upstream responses are unavailable and do not poison the cache', async () => {
  const path = '/api/evidence?lat=12.34&lng=56.78';
  await withFetch(async (url) => {
    if (String(url).includes('power.larc')) {
      return json({ properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: -999 } } } });
    }
    if (String(url).includes('open-meteo')) return json({ daily: { temperature_2m_max: [null] } });
    return json({ outputs: { ac_annual: null } });
  }, async () => {
    assert.equal((await call(path)).status, 502);
  });

  await withFetch(async (url) => {
    if (String(url).includes('open-meteo')) return json({ daily: { temperature_2m_max: [0, 2] } });
    return json({});
  }, async () => {
    const response = await call(path);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.cache, 'miss');
    assert.deepEqual(body.health, { power: 'unavailable', forecast: 'live', pvwatts: 'unavailable' });
    assert.equal(body.evidence[0].value, 1);
  });

  await withFetch(async () => { throw new Error('Cached partial data must not refetch'); }, async () => {
    const response = await call(path);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.cache, 'hit');
    assert.deepEqual(body.health, { power: 'unavailable', forecast: 'live', pvwatts: 'unavailable' });
  });
});

test('geocode rejects missing coordinates without caching a false zero location', async () => {
  const path = '/api/geocode?q=missing-coordinate';
  await withFetch(async () => json([{ lat: null, lon: '20', display_name: 'Unknown' }]), async () => {
    const response = await call(path);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  });
  await withFetch(async () => json([{ lat: '0', lon: '20', display_name: 'Equator, Test' }]), async () => {
    const response = await call(path);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { latitude: 0, longitude: 20, label: 'Equator, Test' });
  });
});
