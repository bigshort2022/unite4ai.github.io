import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const asset = (name) => readFile(new URL(`../src/review/ui/${name}`, import.meta.url), 'utf8');

test('review page loads only local separate assets and provides accessible controls', async () => {
  const html = await asset('index.html');
  assert.match(html, /<html[^>]+lang=/i);
  assert.match(html, /name="viewport"/i);
  assert.match(html, /href="\.\/style\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.doesNotMatch(html, /(?:src|href)=["'](?:https?:)?\/\//i);
  for (const id of ['progress', 'prompt', 'reply-a', 'reply-b', 'previous', 'next', 'undo', 'reveal', 'export-aggregate', 'export-training', 'delete-session', 'error']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /aria-live=/);
  assert.match(html, /<label[^>]*for="rights"/);
  for (const kind of ['aggregate', 'training']) assert.match(html, new RegExp(`id="consent-${kind}"[^>]*type="checkbox"`));
});

test('review client renders untrusted content as text and authenticates mutations', async () => {
  const js = await asset('app.js');
  assert.doesNotMatch(js, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
  assert.match(js, /\.textContent\s*=/);
  assert.match(js, /location\.hash/);
  assert.match(js, /X-Review-Token/);
  for (const endpoint of ['/api/state', '/api/vote', '/api/export', '/api/delete', '/api/reveal']) assert.ok(js.includes(endpoint));
  assert.match(js, /consent:\s*true/);
});

test('review layout adapts to narrow viewports and preserves readable text', async () => {
  const css = await asset('style.css');
  assert.match(css, /@media/);
  assert.match(css, /white-space:\s*pre-wrap/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /:focus-visible/);
});

test('review interactions authenticate requests and display hostile text literally', async () => {
  class Element {
    constructor() { this.listeners = {}; this.children = []; this.dataset = {}; this.value = ''; this.checked = false; this.textContent = ''; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(name, value) { this[name] = value; }
    replaceChildren(...children) { this.children = children; }
    append(...children) { this.children.push(...children); }
    click() { return this.listeners.click?.({}); }
    remove() {}
  }
  const elements = new Map();
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const buttons = ['A', 'B', 'tie', 'neither', 'skip'].map((choice) => {
    const button = new Element();
    button.dataset.choice = choice;
    return button;
  });
  const calls = [];
  const hostile = '<img src=x onerror=alert(1)>';
  const items = [{ id: 'one', prompt: [{ role: 'user', content: hostile }], replies: [hostile, 'B reply'], choice: null }, { id: 'two', prompt: [], replies: ['other', 'reply'], choice: null }];
  const store = new Map();
  let voteResult = null;
  const context = {
    document: {
      getElementById: get,
      querySelectorAll: (selector) => selector === '[data-choice]' ? buttons : [...buttons, ...['undo', 'previous', 'next', 'reveal', 'export-aggregate', 'export-training', 'delete-session', 'consent-aggregate', 'consent-training', 'rights'].map(get)],
      createElement: () => new Element(),
      body: new Element(),
    },
    location: { hash: '#token=secret', pathname: '/', search: '' },
    history: { replaceState: (...args) => { context.replaced = args; } },
    sessionStorage: { setItem: (k, v) => store.set(k, v), getItem: (k) => store.get(k), removeItem: (k) => store.delete(k) },
    window: { confirm: () => true },
    URLSearchParams,
    URL: { createObjectURL: () => 'blob:local', revokeObjectURL() {} },
    setTimeout,
    fetch: async (path, options) => {
      calls.push({ path, options });
      return { ok: true, json: async () => path === '/api/state' ? { benchmark: { id: 'test', version: '1' }, reviewer: 'reader', items } : path === '/api/vote' ? { ok: true, choice: voteResult } : { runs: [{ id: 'one', model: 'model one' }, { id: 'two', model: 'model two' }], items: [{ id: 'one', swap: false }, { id: 'two', swap: true }] }, blob: async () => new Blob(['{}']) };
    },
  };
  vm.runInNewContext(await asset('app.js'), context);
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  await settled();
  assert.equal(calls[0].options.headers['X-Review-Token'], 'secret');
  assert.equal(context.replaced[2], '/');
  assert.equal(get('prompt').children[1].textContent, hostile);
  assert.equal(get('reply-a').textContent, hostile);
  voteResult = 'A';
  buttons[0].click();
  await settled();
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), { itemId: 'one', choice: 'A' });
  assert.equal(get('current-choice').textContent, 'Current choice: A');
  voteResult = 'B';
  buttons[1].click();
  await settled();
  voteResult = 'A';
  get('undo').click();
  await settled();
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), { itemId: 'one', choice: null });
  assert.equal(get('current-choice').textContent, 'Current choice: A', 'undo shows the earlier vote that the server restored');
  assert.match(get('notice').textContent, /earlier vote counts again: A/);
  voteResult = null;
  get('undo').click();
  await settled();
  assert.equal(get('current-choice').textContent, 'Not yet reviewed.');
  assert.equal(get('notice').textContent, 'Vote removed.');
  get('next').click();
  assert.equal(get('position').textContent, 'Item 2 of 2');
  get('previous').click();
  assert.equal(get('position').textContent, 'Item 1 of 2');
  get('consent-aggregate').checked = true;
  get('export-form').listeners.submit({ preventDefault() {}, submitter: { value: 'aggregate' } });
  await settled();
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), { kind: 'aggregate', consent: true, rights: '' });
  get('export-form').listeners.submit({ preventDefault() {}, submitter: { value: 'training' } });
  assert.match(get('error').textContent, /consent/i);
  get('consent-training').checked = true;
  get('export-form').listeners.submit({ preventDefault() {}, submitter: { value: 'training' } });
  assert.match(get('error').textContent, /rights/i);
  get('rights').value = 'I have permission';
  get('export-form').listeners.submit({ preventDefault() {}, submitter: { value: 'training' } });
  await settled();
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), { kind: 'training', consent: true, rights: 'I have permission' });
  get('reveal').click();
  await settled();
  assert.match(get('identities').textContent, /model one/);
  get('next').click();
  assert.match(get('identities').textContent, /A: model two/);
  get('delete-session').click();
  await settled();
  assert.equal(calls.at(-1).path, '/api/delete');
  assert.equal(store.has('review-token'), false);
  assert.ok(calls.every(({ options }) => options.headers['X-Review-Token'] === 'secret'));
});
