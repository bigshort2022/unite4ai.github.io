import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const endpoint = 'https://qlever.dev/api/osm-planet';
const attribution = '© OpenStreetMap contributors';
const license = 'ODbL-1.0';
const licenseUrl = 'https://www.openstreetmap.org/copyright';
const coverage = 'Worldwide OpenStreetMap objects tagged telecom=data_center, merged at 0.1° latitude/longitude. A point is an approximate mapped area, not a facility count. Coverage is uneven and is not a census.';
const query = `PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
SELECT (geof:centroid(?wkt) AS ?pt) WHERE {
  ?osm osmkey:telecom "data_center" .
  ?osm geo:hasGeometry/geo:asWKT ?wkt .
}`;
const destination = fileURLToPath(new URL('../../apps/web/public/data/data-centers-map.json', import.meta.url));

function hasKeys(value, keys) {
  return value !== null && typeof value === 'object' && Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key));
}

function isCoordinate(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function isMapSnapshot(value) {
  if (!hasKeys(value, ['version', 'source', 'coverage', 'points']) || value.version !== 1 ||
      !hasKeys(value.source, ['url', 'attribution', 'license', 'licenseUrl', 'timestamp']) ||
      value.source.url !== endpoint || value.source.attribution !== attribution ||
      value.source.license !== license || value.source.licenseUrl !== licenseUrl || value.coverage !== coverage ||
      typeof value.source.timestamp !== 'string' || !Number.isFinite(Date.parse(value.source.timestamp)) ||
      new Date(value.source.timestamp).toISOString() !== value.source.timestamp ||
      !Array.isArray(value.points) || !value.points.length) return false;

  const occupied = new Set();
  for (const point of value.points) {
    if (!hasKeys(point, ['lat', 'lon'])) return false;
    const { lat, lon } = point;
    if (!isCoordinate(lat, -90, 90) || !isCoordinate(lon, -180, 179.9) ||
        !Number.isInteger(lat * 10) || !Number.isInteger(lon * 10)) return false;
    const key = `${lat},${lon}`;
    if (occupied.has(key)) return false;
    occupied.add(key);
  }
  return true;
}

export function normalizeQLever(payload, fetchedAt) {
  const rows = payload?.results?.bindings;
  if (payload?.exception || !Array.isArray(rows) || !rows.length || rows.length !== payload.meta?.['result-size-total']) {
    throw new Error('QLever did not return a complete nonempty result');
  }
  const occupied = new Map();
  for (const row of rows) {
    const value = row?.pt?.value;
    const match = typeof value === 'string' && /^POINT\(\s*([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s*\)$/i.exec(value);
    if (!match) throw new Error('QLever returned an invalid centroid');
    const lat = Number(match[2]);
    const lon = Number(match[1]);
    if (!isCoordinate(lat, -90, 90) || !isCoordinate(lon, -180, 180)) {
      throw new Error('QLever returned an out-of-range centroid');
    }
    const cellLat = Math.round(lat * 10) / 10 || 0;
    const roundedLon = Math.round(lon * 10) / 10 || 0;
    const cellLon = roundedLon === 180 ? -180 : roundedLon;
    occupied.set(`${cellLat},${cellLon}`, { lat: cellLat, lon: cellLon });
  }
  return {
    version: 1,
    source: { url: endpoint, attribution, license, licenseUrl, timestamp: fetchedAt.toISOString() },
    coverage,
    points: [...occupied.values()].sort((a, b) => a.lon - b.lon || a.lat - b.lat),
  };
}

async function refresh() {
  if (process.argv.length !== 2) throw new Error('Usage: node scripts/data-centers/refresh-map.mjs');
  const url = new URL(endpoint);
  url.searchParams.set('query', query);
  const response = await fetch(url, {
    headers: { accept: 'application/sparql-results+json', 'user-agent': 'Unite4AI data-centers snapshot (https://unite4ai.com)' },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`QLever returned HTTP ${response.status}`);
  const snapshot = normalizeQLever(await response.json(), new Date());
  if (!isMapSnapshot(snapshot)) throw new Error('Refusing to publish an invalid snapshot');

  await mkdir(dirname(destination), { recursive: true });
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, { flag: 'wx' });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`Refreshed ${snapshot.points.length} approximate mapped areas`);
}

if (import.meta.main) {
  try {
    await refresh();
  } catch (error) {
    console.error('Map refresh failed:', error);
    process.exitCode = 1;
  }
}
