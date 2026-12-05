import assert from 'node:assert/strict';
import test from 'node:test';
import { artifactSchema, inferenceSchema, evalBundleSchema, storageSchema, computeSchema, eventSchema } from '@unite4ai/schema';

const links = [
  [artifactSchema, (url) => ({ kind: 'weights', url })],
  [inferenceSchema, (url) => ({ endpoint_url: url })],
  [inferenceSchema, (url) => ({ run_local_guide: url })],
  [evalBundleSchema, (url) => ({ url, sha256: 'a'.repeat(64) })],
  [storageSchema, (url) => ({ mirror_urls: [url] })],
  [computeSchema, (url) => ({ name: 'Compute', summary: 'Fixture', maintainers: ['tester'], protocol: 'self-hosted', open_source_url: url, pricing_model: 'free', updated: '2026-11-01' })],
  [eventSchema, (url) => ({ title: 'Event', summary: 'Fixture', starts: '2026-11-01', kind: 'workshop', register_url: url })],
];

test('registry links reject control characters instead of silently changing the destination', () => {
  for (const [schema, value] of links) {
    for (const url of ['https://example.org/a', 'http://localhost:8080/model', 'HTTPS://example.org/model']) {
      assert.equal(schema.safeParse(value(url)).success, true, url);
    }
    for (const url of ['javascript:alert(1)', 'data:text/html,hello', '//evil.example/path', 'https://exa\nmple.org/model', 'https://example.org/a\tb', 'https://example.org/a\rb', 'https://example.org/a\0b', 'https://example.org/a\u007fb']) {
      assert.equal(schema.safeParse(value(url)).success, false, JSON.stringify(url));
    }
  }
});

test('local inference guides cannot resolve to a protocol-relative external destination', () => {
  for (const run_local_guide of ['/', '/school/run-open-weights', '/school/guide?q=one#setup']) {
    assert.equal(inferenceSchema.safeParse({ run_local_guide }).success, true, run_local_guide);
  }
  for (const run_local_guide of ['//evil.example', '/\\evil.example', '/\n/evil.example', '/\r/evil.example', '/\t/evil.example', '/guide\0', '/guide\u007f']) {
    assert.equal(inferenceSchema.safeParse({ run_local_guide }).success, false, JSON.stringify(run_local_guide));
  }
});

test('a trailing newline is not an exception to link control-character validation', () => {
  for (const [schema, value] of links) {
    for (const ending of ['\n', '\r', '\r\n']) {
      assert.equal(schema.safeParse(value(`https://example.org/file${ending}`)).success, false);
      assert.equal(inferenceSchema.safeParse({ run_local_guide: `/school/guide${ending}` }).success, false);
    }
  }
});
