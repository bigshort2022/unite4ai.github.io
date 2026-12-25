import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));

test('public preference page and feed explain empty subjective evidence without fabricating scores', { timeout: 120_000 }, () => {
  const output = mkdtempSync(join(tmpdir(), 'u4-preferences-page-'));
  try {
    const build = spawnSync('bun', ['run', 'astro', 'build', '--outDir', output], { cwd: root, encoding: 'utf8', timeout: 120_000 });
    assert.equal(build.status, 0, build.stderr);
    const html = readFileSync(join(output, 'evals/preferences/index.html'), 'utf8');
    assert.match(html, /human preference/i);
    assert.match(html, /no preference comparisons/i);
    assert.match(html, /self-reported/i);
    const feed = JSON.parse(readFileSync(join(output, 'data/preferences.json'), 'utf8'));
    assert.deepEqual(feed.records, []);
  } finally { rmSync(output, {recursive:true,force:true}); }
});

test('published fixture evidence shows its cohort, counts and interval without private text', { timeout: 120_000 }, () => {
  const output = mkdtempSync(join(tmpdir(), 'u4-preferences-fixture-'));
  const exchange = mkdtempSync(join(tmpdir(), 'u4-preferences-exchange-'));
  try {
    for (const dir of ['hypotheses', 'findings', 'reviews']) mkdirSync(join(exchange, dir));
    const env = { ...process.env, U4AI_EVALS_DIR: './test/fixtures/evals', U4AI_PREFERENCES_DIR: './test/fixtures/preferences', U4AI_EXCHANGE_DIR: exchange };
    const build = spawnSync('bun', ['run', 'astro', 'build', '--outDir', output], { cwd: root, encoding: 'utf8', timeout: 120_000, env });
    assert.equal(build.status, 0, build.stderr);
    const html = readFileSync(join(output, 'evals/preferences/index.html'), 'utf8');
    assert.match(html, /gsm8k-200/);
    assert.match(html, /75\.0%/);
    assert.match(html, /95% interval/);
    assert.match(html, /1 A.*0 B.*1 ties/);
    assert.match(html, /1 not blind \(after reveal\)/);
    assert.match(html, /fixture-reviewer/);
    const feed = JSON.parse(readFileSync(join(output, 'data/preferences.json'), 'utf8'));
    assert.equal(feed.records.length, 1);
    assert.equal(feed.records[0].summary.win_rate, 0.75);
    assert.doesNotMatch(JSON.stringify(feed), /private prompt|private reply/);
  } finally { rmSync(output, {recursive:true,force:true}); rmSync(exchange, {recursive:true,force:true}); }
});
