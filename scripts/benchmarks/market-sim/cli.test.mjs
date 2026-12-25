import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../market-sim.mjs', import.meta.url));
function run(args, status = 0) {
  const r = spawnSync('node', [cli, ...args], { encoding: 'utf8', timeout: 120_000 });
  assert.equal(r.status, status, `${r.error ?? ''} ${r.stderr} ${r.stdout}`);
  return JSON.parse(status ? r.stderr : r.stdout);
}
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'market-lab-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('one-hour and monthly delivery survive lost responses; sealed replay is portable', { timeout: 120_000 }, t => {
  const path = join(folder(t), 'lab.jsonl');
  const r = run(['run', '--journal', path]);
  assert.equal(r.delivered, 2);
  assert.equal(r.refundedPayments, 3);
  assert.equal(r.received, r.refunded + r.earned);
  assert.equal(r.allocations, 3);
  assert.equal(r.cleaned, 3);
  assert.equal(r.unresolved, 0);
  assert.equal(r.missedDeadlines, 1);
  assert.deepEqual(r.recoveries, ['acknowledgment', 'provider-acceptance', 'refund-broadcast']);
  assert.equal(r.net, 3600000 - 4000000 - 50000);
  assert.equal(run(['replay', path]).root, r.root);
  run(['run', '--journal', path], 1);
  assert.equal(run([]).root, r.root);
});

test('stress sustains both products and settles every booked amount once', { timeout: 120_000 }, () => {
  const r = run(['stress']);
  assert.equal(r.quotes, 36000);
  assert.deepEqual(r.peakActive, { gpu: 10, storage: 10 });
  assert.equal(r.available, 36000);
  assert.equal(r.earned, 36000000);
  assert.equal(r.net, 5800000);
  assert.equal(r.outstanding, 0);
  assert.equal(r.delivered, 20);
  assert.equal(r.cleaned, 20);
  assert.equal(r.missedDeadlines, 0);
});

test('zero capital, unknown fields and attempts to enable live settlement fail closed', { timeout: 120_000 }, t => {
  const path = join(folder(t), 'zero.json');
  const inputs = JSON.parse(readFileSync(new URL('lab.json', import.meta.url)));
  inputs.cash.base = inputs.cash.solana = inputs.providers.gpu.credit = inputs.providers.storage.credit = 0;
  writeFileSync(path, JSON.stringify(inputs));
  const r = run(['run', '--inputs', path]);
  assert.equal(r.halted, true);
  assert.equal(r.received, 0);
  assert.equal(r.spent, 0);
  assert.equal(r.purchases, 0);
  assert.ok(r.rejected.halted > 0);
  writeFileSync(path, JSON.stringify({ ...inputs, key: 'not-a-key' }));
  run(['run', '--inputs', path], 1);
  run(['run', '--live'], 2);
});
