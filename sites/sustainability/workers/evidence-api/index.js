/**
 * Cloudflare Worker — edge evidence + geocode API for Sustainable Places.
 *
 * Deploy: cd workers/evidence-api && npx wrangler deploy
 * Set secret: wrangler secret put NREL_API_KEY
 *
 * Route the worker to https://sustainability.unite4ai.com/api/* (same origin), or to its own
 * origin and set PUBLIC_API_BASE in the Astro build environment.
 */

const FEED_TTLS = { power: 86400000, forecast: 900000, pvwatts: 604800000 };
const GEOCODE_TTL = 604800000;

/** @type {Map<string, { storedAt: number, ttlMs: number, payload: unknown }>} */
const cache = new Map();

function cacheKey(lat, lng) {
  return `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;
}

function getCached(key) {
  const entry = cache.get(key);
  if (!entry || Date.now() - entry.storedAt > entry.ttlMs) {
    cache.delete(key);
    return null;
  }
  return entry.payload;
}

function setCached(key, payload, ttlMs) {
  cache.set(key, { storedAt: Date.now(), ttlMs, payload });
}

async function fetchJson(url, env) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Unite4AI-EvidenceWorker/2.0' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Upstream ${response.status}`);
  return response.json();
}

async function fetchAllEvidence(lat, lng, env) {
  const observedAt = new Date().toISOString();
  const apiKey = env.NREL_API_KEY || 'DEMO_KEY';
  const isUs = lat >= 24 && lat <= 50 && lng >= -125 && lng <= -66;

  const [powerRes, forecastRes, pvRes] = await Promise.allSettled([
    fetchJson(`https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=ALLSKY_SFC_SW_DWN,WS10M,T2M,PRECTOTCORR&community=RE&longitude=${lng}&latitude=${lat}&format=JSON`, env),
    fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max&forecast_days=7&timezone=auto`, env),
    fetchJson(`https://developer.nrel.gov/api/pvwatts/v8.json?api_key=${apiKey}&azimuth=${lat < 0 ? 0 : 180}&system_capacity=1&losses=14&array_type=1&module_type=1&tilt=${Math.min(60, Math.max(10, Math.abs(lat)))}&lat=${lat}&lon=${lng}&dataset=${isUs ? 'nsrdb' : 'intl'}&timeframe=monthly`, env),
  ]);

  const health = { power: 'unavailable', forecast: 'unavailable', pvwatts: 'unavailable' };
  const evidence = [];

  if (powerRes.status === 'fulfilled') {
    const p = powerRes.value?.properties?.parameter;
    if (Number.isFinite(p?.ALLSKY_SFC_SW_DWN?.ANN) && p.ALLSKY_SFC_SW_DWN.ANN >= 0) {
      health.power = 'live';
      evidence.push({ key: 'solar-resource', label: 'Solar resource', value: Number(p.ALLSKY_SFC_SW_DWN.ANN.toFixed(2)), unit: 'kWh/m²/day', source: 'NASA POWER', status: 'live', observedAt });
    }
  }

  if (forecastRes.status === 'fulfilled') {
    const daily = forecastRes.value?.daily;
    if (Array.isArray(daily?.temperature_2m_max) && daily.temperature_2m_max.length
      && daily.temperature_2m_max.every(Number.isFinite)) {
      health.forecast = 'live';
      const avg = daily.temperature_2m_max.reduce((a, b) => a + b, 0) / daily.temperature_2m_max.length;
      evidence.push({ key: 'forecast-high', label: 'Forecast mean high', value: Number(avg.toFixed(1)), unit: '°C', source: 'Open-Meteo', status: 'live', observedAt });
    }
  }

  if (pvRes.status === 'fulfilled') {
    const ac = pvRes.value?.outputs?.ac_annual;
    if (Number.isFinite(ac) && ac >= 0 && !pvRes.value.errors?.length) {
      health.pvwatts = 'live';
      evidence.push({ key: 'pv-production', label: 'PV production', value: Math.round(ac), unit: 'kWh/kW/year', source: 'NREL PVWatts', status: 'live', observedAt });
    }
  }

  return { evidence, health, observedAt, cache: 'miss' };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: cors });
    }

    if (url.pathname === '/api/evidence') {
      const rawLat = url.searchParams.get('lat');
      const rawLng = url.searchParams.get('lng');
      const lat = rawLat?.trim() ? Number(rawLat) : NaN;
      const lng = rawLng?.trim() ? Number(rawLng) : NaN;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return new Response(JSON.stringify({ error: 'lat and lng required' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
      }
      const key = cacheKey(lat, lng);
      const hit = getCached(key);
      if (hit) {
        return new Response(JSON.stringify({ ...hit, cache: 'hit' }), {
          headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' },
        });
      }
      const result = await fetchAllEvidence(lat, lng, env);
      if (!Object.values(result.health).includes('live')) {
        return new Response(JSON.stringify({ error: 'Upstream sources unavailable', health: result.health }), {
          status: 502,
          headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
      setCached(key, result, FEED_TTLS.forecast);
      return new Response(JSON.stringify(result), {
        headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' },
      });
    }

    if (url.pathname === '/api/geocode') {
      const q = url.searchParams.get('q')?.trim();
      if (!q) {
        return new Response(JSON.stringify({ error: 'q required' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
      }
      const geoKey = `geo:${q.toLowerCase()}`;
      const hit = getCached(geoKey);
      if (hit) {
        return new Response(JSON.stringify(hit), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' } });
      }
      let results;
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, {
          headers: { 'Accept-Language': 'en', 'User-Agent': 'Unite4AI-EvidenceWorker/2.0 (https://unite4ai.com)' },
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`Upstream ${response.status}`);
        results = await response.json();
      } catch {
        return new Response(JSON.stringify({ error: 'Geocoding upstream unavailable' }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
      }
      if (!results?.[0]) {
        return new Response(JSON.stringify({ error: 'No results' }), { status: 404, headers: { ...cors, 'Content-Type': 'application/json' } });
      }
      const latitude = typeof results[0].lat === 'string' && results[0].lat.trim() ? Number(results[0].lat) : NaN;
      const longitude = typeof results[0].lon === 'string' && results[0].lon.trim() ? Number(results[0].lon) : NaN;
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
        || !Number.isFinite(longitude) || Math.abs(longitude) > 180
        || typeof results[0].display_name !== 'string') {
        return new Response(JSON.stringify({ error: 'Geocoding upstream returned invalid coordinates' }), {
          status: 502, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }
      const payload = {
        latitude,
        longitude,
        label: results[0].display_name.split(',').slice(0, 2).join(','),
      };
      setCached(geoKey, payload, GEOCODE_TTL);
      return new Response(JSON.stringify(payload), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' } });
    }

    return new Response('Not found', { status: 404, headers: cors });
  },
};
