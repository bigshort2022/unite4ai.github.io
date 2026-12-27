import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preferenceResultSchema } from '@unite4ai/schema';
import { validatePreferences } from '@unite4ai/core/validate-preferences';
import { createReviewPackCommand } from '../src/eval/review-pack-command.ts';
import { SUITES } from '../src/eval/suites.ts';
import { startReviewServer } from '../src/review/server.ts';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const web = fileURLToPath(new URL('../../web/', import.meta.url));

test('synthetic transcripts flow through blinded review, consented exports, and static publication', { timeout: 180_000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'u4-synthetic-flow-'));
  let server;
  try {
    const hostile = '<img src=x onerror=alert(12345)>';
    const source = Array.from({ length: 5 }, (_, i) => JSON.stringify({ question: `PRIVATE_SYNTHETIC_PROMPT_${i}`, answer: '#### 2' })).join('\n') + '\n';
    const benchmark = { id: 'gsm8k-200', version: '2', source_sha256: hash(source), prompt_version: 'gsm8k-2', split: 'train', items: 5 };
    const prompts = SUITES[benchmark.id].items(source, 5).map((item) => item.messages);
    const model = 'darsy-xray-analysis';
    const transcript = (variant, split = 'train') => [
      { type: 'header', benchmark: benchmark.id, benchmark_version: benchmark.version, source_sha256: benchmark.source_sha256, prompt_version: benchmark.prompt_version, split, model, served_model: model, runtime: 'mlx-lm', runtime_version: '0.0.0', format: 'mlx', quantization: '4bit', max_tokens: 2048 },
      ...prompts.map((prompt, index) => ({ type: 'item', index, prompt_sha256: hash(JSON.stringify(prompt)), reply: index === 0 && variant === 'a' ? hostile : `PRIVATE_SYNTHETIC_REPLY_${variant}_${index}`, correct: true })),
      { type: 'complete', date: '2026-11-01' },
    ].map(JSON.stringify).join('\n') + '\n';
    const manifest = JSON.stringify(benchmark);
    const transcripts = [transcript('a'), transcript('b')];
    for (const [name, value] of Object.entries({ manifest, source, a: transcripts[0], b: transcripts[1], cross: transcript('b', 'test') })) await writeFile(join(root, name), value);
    const args = ['--manifest', join(root, 'manifest'), '--manifest-sha256', hash(manifest), '--source', join(root, 'source'), '--a', join(root, 'a'), '--b', join(root, 'b'), '--out', 'pack.json'];
    const badArgs = args.slice(); badArgs[badArgs.indexOf('--b') + 1] = join(root, 'cross');
    await assert.rejects(createReviewPackCommand(badArgs, root), /split/i);
    const packPath = await createReviewPackCommand(args, root);
    const pack = JSON.parse(await readFile(packPath, 'utf8'));
    assert.deepEqual(pack.items.map((item) => item.prompt), prompts);
    assert.deepEqual(pack.runs.map((run) => run.id), transcripts.map(hash));
    assert.equal(pack.items[0].replies[0], hostile);

    const splitBytes = Buffer.from(JSON.stringify({ schema_version: 1, assignments: [
      ...pack.items.map((item, i) => ({ prompt_sha256: item.prompt_sha256, group: `train-${i}`, split: 'train' })),
      { prompt_sha256: hash('held-out synthetic prompt'), group: 'held-out', split: 'held-out' },
    ] }));
    const splitPath = join(root, 'splits.json');
    await writeFile(splitPath, splitBytes);
    const options = { packPath, reviewer: 'fixture-reviewer', root, splitManifestPath: splitPath, splitManifestSha256: hash(splitBytes) };
    server = await startReviewServer(options);
    const connect = (instance) => {
      const url = new URL(instance.url);
      const token = new URLSearchParams(url.hash.slice(1)).get('token');
      const get = (path) => fetch(url.origin + path, { headers: { 'x-review-token': token } });
      const post = (path, body) => fetch(url.origin + path, { method: 'POST', headers: { 'x-review-token': token, 'content-type': 'application/json', origin: url.origin }, body: JSON.stringify(body) });
      return { get, post, origin: url.origin };
    };
    let api = connect(server);
    const initial = await (await api.get('/api/state')).json();
    assert.equal(initial.items.length, 5);
    assert.equal(JSON.stringify(initial).includes(model), false);
    assert.ok(initial.items.some((item) => item.replies.includes(hostile)));
    const page = await (await fetch(api.origin + '/')).text();
    const js = await (await fetch(api.origin + '/app.js')).text();
    assert.doesNotMatch(page, /<img src=x onerror=alert\(12345\)>/);
    assert.doesNotMatch(js, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
    assert.match(js, /\.textContent\s*=/);
    for (const [index, choice] of ['A', 'B'].entries()) assert.equal((await api.post('/api/vote', { itemId: initial.items[index].id, choice })).status, 200);
    const partial = await (await api.get('/api/state')).json();
    server.stop(); server = undefined;
    server = await startReviewServer(options);
    api = connect(server);
    assert.deepEqual(await (await api.get('/api/state')).json(), partial);
    for (const [offset, choice] of ['tie', 'neither', 'skip'].entries()) assert.equal((await api.post('/api/vote', { itemId: initial.items[offset + 2].id, choice })).status, 200);
    assert.equal((await api.post('/api/vote', { itemId: initial.items[0].id, choice: hostile })).status, 400);
    for (const kind of ['training', 'aggregate']) assert.equal((await api.post('/api/export', { kind, consent: false, rights: 'synthetic rights' })).status, 400);
    assert.equal((await api.post('/api/export', { kind: 'training', consent: true, rights: '' })).status, 400);
    const reveal = await (await api.post('/api/reveal', {})).json();
    const trainingResponse = await api.post('/api/export', { kind: 'training', consent: true, rights: 'Synthetic fixtures are permitted' });
    assert.equal(trainingResponse.status, 200);
    const training = await trainingResponse.json();
    assert.equal(training.examples.length, 2);
    for (const [index, choice] of ['A', 'B'].entries()) {
      const id = initial.items[index].id;
      const original = pack.items.find((item) => item.id === id);
      const swap = reveal.items.find((item) => item.id === id).swap;
      const selected = ((choice === 'A') !== swap) ? 0 : 1;
      const example = training.examples.find((item) => item.id === id);
      assert.equal(example.chosen, original.replies[selected]);
      assert.equal(example.rejected, original.replies[1 - selected]);
    }
    const aggregateResponse = await api.post('/api/export', { kind: 'aggregate', consent: true, rights: '' });
    assert.equal(aggregateResponse.status, 200);
    const aggregate = await aggregateResponse.json();
    assert.equal(preferenceResultSchema.safeParse(aggregate).success, true);
    assert.equal(aggregate.counts.wins + aggregate.counts.losses, 2);
    assert.equal(aggregate.counts.ties, 1);
    assert.equal(aggregate.counts.neither, 1);
    assert.equal(aggregate.counts.skips, 1);
    for (const secret of ['PRIVATE_SYNTHETIC_PROMPT_', 'PRIVATE_SYNTHETIC_REPLY_', hostile]) assert.equal(JSON.stringify(aggregate).includes(secret), false);

    const fixturePath = join(web, 'test/fixtures/evals/darsy-xray-analysis--gsm8k-200--fixture-bot--2026-11-01--11111111.json');
    const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
    const evals = join(root, 'evals'); const preferences = join(root, 'preferences'); const exchange = join(root, 'exchange'); const output = join(root, 'site');
    for (const dir of [evals, preferences, exchange, ...['hypotheses', 'findings', 'reviews'].map((name) => join(exchange, name))]) await mkdir(dir);
    const results = new Map();
    for (const [i, run] of pack.runs.entries()) {
      const result = structuredClone(fixture);
      result.evidence.sha256 = run.id;
      const id = `${model}--gsm8k-200--fixture-bot--2026-11-01--${run.id.slice(0, 8)}`;
      results.set(id, result);
      await writeFile(join(evals, `${id}.json`), JSON.stringify(result));
    }
    const catalog = { models: new Set([model]), benchmarks: new Map([[benchmark.id, { version: '2', previous_versions: [] }]]), results };
    assert.deepEqual(validatePreferences([{ id: 'synthetic-review', data: aggregate }], catalog, new Date().toISOString().slice(0, 10)), []);
    await writeFile(join(preferences, 'synthetic-review.json'), JSON.stringify(aggregate));
    const build = spawnSync('bun', ['run', 'astro', 'build', '--outDir', output], { cwd: web, encoding: 'utf8', timeout: 150_000, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', U4AI_EVALS_DIR: evals, U4AI_PREFERENCES_DIR: preferences, U4AI_EXCHANGE_DIR: exchange } });
    assert.equal(build.status, 0, `Static build failed:\n${build.stdout}\n${build.stderr}`);
    const html = await readFile(join(output, 'evals/preferences/index.html'), 'utf8');
    const feedText = await readFile(join(output, 'data/preferences.json'), 'utf8');
    const feed = JSON.parse(feedText);
    assert.equal(feed.records.length, 1);
    assert.deepEqual(feed.records[0].data, aggregate);
    assert.match(html, /fixture-reviewer/);
    assert.match(html, /gsm8k-200/);
    for (const secret of ['PRIVATE_SYNTHETIC_PROMPT_', 'PRIVATE_SYNTHETIC_REPLY_', hostile]) {
      assert.equal(html.includes(secret), false);
      assert.equal(feedText.includes(secret), false);
    }
  } finally {
    server?.stop();
    await rm(root, { recursive: true, force: true });
  }
});
