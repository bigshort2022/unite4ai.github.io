import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scheduleStub } from '../src/lib/schedule.ts';

// Source: the accepted plan's vercel.json: folder-limited ignore command, security headers, CSP, stubbed schedules.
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

test('a schedule route refuses a caller without the cron secret and answers a stub with it', async () => {
  process.env.CRON_SECRET = 'cron_fake';
  try {
    const route = scheduleStub('alerts');
    const call = (auth?: string) => route({ request: new Request('http://x.test/', { headers: auth ? { authorization: auth } : {} }) } as never) as Response;
    assert.equal(call().status, 401);
    assert.equal(call('Bearer wrong').status, 401);
    assert.equal(call('Bearer cron_fake').status, 501);
  } finally {
    delete process.env.CRON_SECRET;
  }
});
