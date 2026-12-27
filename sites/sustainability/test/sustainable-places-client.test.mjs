import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { initPlacesWorkspace } from '../src/lib/sustainable-places/places-client.mjs';

const json = (payload) => new Response(JSON.stringify(payload), {
  headers: { 'Content-Type': 'application/json' },
});

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function workspace() {
  const handlers = new Map();
  const submit = { textContent: 'Evaluate' };
  const error = { hidden: true, textContent: '' };
  const site = { textContent: '' };
  const form = {
    location: '',
    addEventListener: (name, listener) => handlers.set(name, listener),
    querySelector: () => submit,
  };
  const elements = new Map([
    ['#places-map', { dataset: {} }],
    ['[data-location-search]', form],
    ['[data-search-error]', error],
    ['[data-site-name]', site],
  ]);
  const root = {
    querySelector: (selector) => elements.get(selector) ?? null,
    querySelectorAll: () => [],
  };
  return {
    root, submit, error, site,
    search(query) {
      form.location = query;
      return handlers.get('submit')({ currentTarget: form, preventDefault() {} });
    },
  };
}

if (process.versions.bun) {
  test('location selection regressions run in an isolated Node 24 process', () => {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const child = spawnSync('node', ['--test', fileURLToPath(import.meta.url)], {
      encoding: 'utf8',
      timeout: 15_000,
      env,
    });
    assert.ifError(child.error);
    assert.equal(child.status, 0, `${child.stdout}\n${child.stderr}`);
  });
} else {
  assert.equal(Number(process.versions.node.split('.')[0]), 24, 'Client regressions require Node 24');
  const { registerHooks } = await import('node:module');

test('location selection belongs to the latest user action', async (t) => {
  const mapKey = Symbol.for('sustainability-client-test-map');
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith('maplibre-gl')) return { url: `test-map:${specifier}`, shortCircuit: true };
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (!url.startsWith('test-map:')) return nextLoad(url, context);
      const source = url === 'test-map:maplibre-gl' ? `
        export function setWorkerUrl() {}
        export class AttributionControl {}
        export class Map {
          constructor() { this.handlers = new globalThis.Map(); globalThis[Symbol.for('sustainability-client-test-map')] = this; }
          addControl() {}
          addSource() {}
          addLayer() {}
          on(name, callback) { if (typeof callback === 'function') this.handlers.set(name, callback); }
          getZoom() { return 3; }
          flyTo() {}
          queryRenderedFeatures() { return []; }
        }
        export class Marker {
          setLngLat() { return this; }
          addTo() { return this; }
          remove() {}
        }
      ` : 'export default "test-worker.js";';
      return { format: 'module', source, shortCircuit: true };
    },
  });
  t.after(() => { hooks.deregister(); delete globalThis[mapKey]; });
  t.mock.method(globalThis, 'FormData', function (form) {
    this.get = () => form.location;
  });

  await t.test('an older success cannot replace a newer search or reset its button', async (t) => {
    const first = deferred();
    const second = deferred();
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (String(url).includes('/api/geocode?q=first')) return first.promise;
      if (String(url).includes('/api/geocode?q=second')) return second.promise;
      return new Response('down', { status: 503 });
    });
    const view = workspace();
    await initPlacesWorkspace(view.root);
    const oldSearch = view.search('first');
    const newSearch = view.search('second');
    first.resolve(json({ latitude: 21, longitude: 21, label: 'First site' }));
    await oldSearch;
    assert.equal(view.site.textContent, '');
    assert.equal(view.submit.textContent, 'Searching');
    assert.equal(view.error.hidden, true);
    second.resolve(json({ latitude: 22, longitude: 22, label: 'Second site' }));
    await newSearch;
    // Drain the evidence load started by selection before restoring the fetch mock.
    await new Promise(setImmediate);
    assert.equal(view.site.textContent, 'Second site');
    assert.equal(view.submit.textContent, 'Evaluate');
  });

  await t.test('a map selection cannot be replaced by a pending search', async (t) => {
    const pending = deferred();
    t.mock.method(globalThis, 'fetch', async (url) => String(url).includes('/api/geocode')
      ? pending.promise
      : new Response('down', { status: 503 }));
    const view = workspace();
    await initPlacesWorkspace(view.root);
    const search = view.search('older');
    globalThis[mapKey].handlers.get('click')({ lngLat: { lat: 23, lng: 23 }, point: {} });
    assert.equal(view.site.textContent, 'Custom site');
    pending.resolve(json({ latitude: 24, longitude: 24, label: 'Older search' }));
    await search;
    await new Promise(setImmediate);
    assert.equal(view.site.textContent, 'Custom site');
    assert.equal(view.error.hidden, true);
    assert.equal(view.submit.textContent, 'Evaluate');
  });

  await t.test('an older failure cannot overwrite a successful newer search', async (t) => {
    const pending = deferred();
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (String(url).includes('/api/geocode?q=slow')) return pending.promise;
      if (String(url).includes('/api/geocode?q=fast')) {
        return json({ latitude: 25, longitude: 25, label: 'Latest site' });
      }
      return new Response('down', { status: 503 });
    });
    const view = workspace();
    await initPlacesWorkspace(view.root);
    const older = view.search('slow');
    await view.search('fast');
    pending.resolve(new Response('down', { status: 503 }));
    await older;
    await new Promise(setImmediate);
    assert.equal(view.site.textContent, 'Latest site');
    assert.equal(view.error.hidden, true);
    assert.equal(view.submit.textContent, 'Evaluate');
  });

  await t.test('initial map loading does not cancel a pending user search', async (t) => {
    const pending = deferred();
    t.mock.method(globalThis, 'fetch', async (url) => String(url).includes('/api/geocode')
      ? pending.promise
      : new Response('down', { status: 503 }));
    const view = workspace();
    await initPlacesWorkspace(view.root);
    const search = view.search('before-map-load');
    globalThis[mapKey].handlers.get('load')();
    assert.equal(view.submit.textContent, 'Searching');
    pending.resolve(json({ latitude: 26, longitude: 26, label: 'Requested site' }));
    await search;
    await new Promise(setImmediate);
    assert.equal(view.site.textContent, 'Requested site');
    assert.equal(view.error.hidden, true);
    assert.equal(view.submit.textContent, 'Evaluate');
  });
});
}
