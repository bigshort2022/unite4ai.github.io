import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scheduleAllowed } from '../src/lib/booking/http.ts';

// Source: the accepted plan's vercel.json: folder-limited ignore command, security headers, CSP, scheduled routes.
const config = JSON.parse(readFileSync(join(import.meta.dirname, '../vercel.json'), 'utf8'));
const headers = new Map<string, string>(config.headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]));

test('the ignore command only compares this folder', () => {
  assert.match(config.ignoreCommand, /-- \.$/);
});

test('security headers and a CSP with no inline scripts are set', () => {
  for (const key of ['Content-Security-Policy', 'Strict-Transport-Security', 'X-Content-Type-Options', 'Referrer-Policy']) {
    assert.ok(headers.has(key), key);
  }
  assert.match(headers.get('Content-Security-Policy')!, /script-src 'self';/);
  assert.match(headers.get('Content-Security-Policy')!, /frame-ancestors 'none'/);
});

test('each declared schedule has a route file', () => {
  for (const cron of config.crons) {
    assert.match(cron.path, /^\/api\/schedules\/(alerts|deadlines|retention|reconcile)$/);
  }
  assert.equal(config.crons.length, 4);
});

test('a schedule route is open only to a caller with the cron secret, and never when the secret is unset', () => {
  const call = (auth: string | undefined, secret: string | undefined) => scheduleAllowed(new Request('http://x.test/', { headers: auth ? { authorization: auth } : {} }), secret);
  assert.equal(call(undefined, 'cron_fake'), false);
  assert.equal(call('Bearer wrong', 'cron_fake'), false);
  assert.equal(call('Bearer cron_fake', 'cron_fake'), true);
  assert.equal(call('Bearer undefined', undefined), false);
});
