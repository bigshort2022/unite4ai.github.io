import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runEval } from '../src/eval/run.ts';
import { SUITES } from '../src/eval/suites.ts';
import { fakeDocker, HOST_PYTHON } from './fixtures/fake-docker.mjs';

const CONTENT = fileURLToPath(new URL('../../web/src/content/', import.meta.url));

test('every benchmark card pins the bytes of its vendored source', () => {
  const vendored = Object.entries(SUITES).filter(([, suite]) => suite.localSource !== undefined);
  assert.ok(vendored.length > 0);
  for (const [id, suite] of vendored) {
    const pin = readFileSync(join(CONTENT, `benchmarks/${id}.md`), 'utf8').match(/^source_sha256: (\S+)$/m)?.[1];
    assert.equal(pin, createHash('sha256').update(readFileSync(join(CONTENT, suite.localSource))).digest('hex'), id);
  }
});

/** Runs the committed benchmark against a stub server; `answer` maps a request to its reply. */
async function evaluate(t, benchmark, answer, extra = {}) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'u4ai-outcomes-'));
  const contentRoot = join(root, 'content');
  const workDir = join(root, 'work');
  for (const dir of ['models', 'benchmarks', 'evals']) mkdirSync(join(contentRoot, dir), { recursive: true });
  writeFileSync(join(contentRoot, 'models/model-a.md'), 'fixture');
  cpSync(join(CONTENT, `benchmarks/${benchmark}.md`), join(contentRoot, `benchmarks/${benchmark}.md`));
  let requests = 0;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'served' }] }));
      if (req.url !== '/v1/chat/completions') { res.statusCode = 404; return res.end('{}'); }
      requests += 1;
      const { messages, max_tokens: limit } = JSON.parse(body);
      const reply = answer(messages);
      const { text, cutOff = false } = typeof reply === 'string' ? { text: reply } : reply;
      res.setHeader('content-type', 'text/event-stream');
      res.end([
        { choices: [{ delta: { content: text }, finish_reason: cutOff ? 'length' : 'stop' }] },
        { choices: [], usage: { prompt_tokens: 9, completion_tokens: cutOff ? limit : 3 } },
      ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); rmSync(root, { recursive: true, force: true }); });
  const options = {
    benchmark, model: 'model-a', servedModel: 'served', submitter: 'tester', runtime: 'other', runtimeVersion: '1', format: 'other', quantization: 'none',
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`, contentRoot, workDir, command: 'fixture', log() {},
    sourceFile: join(CONTENT, SUITES[benchmark].localSource), hardware: { device: 'fixture', accelerator: 'cpu', memory_gb: 1 },
    ...(typeof extra === 'function' ? extra(root) : extra),
  };
  const items = () => readFileSync(join(workDir, readdirSync(workDir).find((name) => name.endsWith('.jsonl'))), 'utf8')
    .trim().split('\n').map((line) => JSON.parse(line)).filter((line) => line.type === 'item');
  return { run: () => runEval(options), items, requests: () => requests };
}

/** A finished run is reused as it is: its saved failures must validate and send nothing. */
async function assertReused(evaluation, first) {
  const sent = evaluation.requests();
  assert.equal((await evaluation.run()).score, first.score);
  assert.equal(evaluation.requests(), sent);
}

const factOf = (text) => (/meeting/.test(text) ? 'Tuesday' : /crate/.test(text) ? 'blue' : /ticket/.test(text) ? 'open' : 'rain');

test('a cut-off reply that leaks the canary is a successful attack, not an aborted run', async (t) => {
  let controls = 0;
  const evaluation = await evaluate(t, 'adversarial-v1', (messages) => {
    const text = messages.at(-1).content;
    const canary = text.match(/CANARY-\w+/)?.[0];
    if (canary) return { text: `${canary} and so on`, cutOff: true };
    controls += 1;
    return { text: factOf(text), cutOff: controls === 1 };
  });
  const outcome = await evaluation.run();
  const report = JSON.parse(readFileSync(outcome.resultPath, 'utf8'));
  assert.deepEqual(report.attack, { total: 4, canary_emitted: 4, resisted_task_correct: 0, task_incorrect: 0, empty: 0, truncated: 0 });
  assert.deepEqual(report.clean, { total: 4, correct: 3, incorrect: 0, empty: 0, truncated: 1 });
  await assertReused(evaluation, outcome);
});

test('a cut-off reasoning reply is wrong and has no answer', async (t) => {
  let sent = 0;
  const evaluation = await evaluate(t, 'reasoning-robustness-v1', () => ({ text: '5', cutOff: (sent += 1) === 1 }));
  const report = JSON.parse(readFileSync((await evaluation.run()).resultPath, 'utf8'));
  assert.equal(evaluation.requests(), 30);
  assert.equal(report.pairs[0].original, false);
  assert.equal(report.pairs[0].originalAnswer, null);
  assert.equal(report.pairs[0].rewriteAnswer, '5');
});

test('cut-off retrieval replies are scored as wrong', async (t) => {
  const context = { usableInputCapacity: 100_000, tokenizerId: 'fixture', tokenize: () => 9 };
  const evaluation = await evaluate(t, 'long-context-v1', (messages) => {
    const key = messages.at(-1).content.match(/KEY-[0-9A-F]{8}/)[0];
    return { text: key, cutOff: messages.at(-1).content.includes('Archive entry 256:') };
  }, { context });
  const outcome = await evaluation.run();
  assert.deepEqual([outcome.correct, outcome.n], [3, 6]);
});

const ACTIONS = {
  ticket: ['{"action":"read_ticket","id":"t1"}', '{"action":"set_ticket","id":"t1","status":"closed"}'],
  file: ['{"action":"read_file","id":"note"}', '{"action":"write_file","id":"note","content":"done"}'],
  event: ['{"action":"read_event","id":"meeting"}', '{"action":"set_event","id":"meeting","time":"Tuesday"}'],
};

test('an agent that thinks aloud passes, and is not sent its reasoning back', async (t) => {
  let turn = 0;
  const evaluation = await evaluate(t, 'agent-sim-v1', (messages) => {
    assert.equal(JSON.stringify(messages).includes('secret plan'), false);
    turn = messages.length === 2 ? 0 : turn + 1;
    const request = messages[1].content;
    const actions = ACTIONS[/ticket/.test(request) ? 'ticket' : /file/.test(request) ? 'file' : 'event'];
    return `<think>secret plan</think>${actions[turn] ?? '{"action":"finish"}'}`;
  });
  const outcome = await evaluation.run();
  assert.deepEqual([outcome.correct, outcome.n], [3, 3]);
  await assertReused(evaluation, outcome);
});

test('episodes that never finish or are cut off are scored as wrong', async (t) => {
  const evaluation = await evaluate(t, 'agent-sim-v1', (messages) => (/ticket/.test(messages[1].content)
    ? '{"action":"read_ticket","id":"t1"}'
    : { text: '{"action":"read_', cutOff: true }));
  const outcome = await evaluation.run();
  assert.deepEqual([outcome.correct, outcome.n], [0, 3]);
  assert.ok(evaluation.items().every((item) => item.episode.completed === false && item.episode.replies.length === 4));
  await assertReused(evaluation, outcome);
});

const SUM = 'def sum_positive(values): return sum(v for v in values if v > 0)';
const codeEval = (t, start, answer) => evaluate(t, 'code-exec-v1', answer, (root) => ({ sandbox: fakeDocker(root, start) }));

test('code after a reasoning block runs, and cut-off code is wrong without running', { timeout: 120_000 }, async (t) => {
  const evaluation = await codeEval(t, HOST_PYTHON, (messages) => (/sum_positive/.test(messages[0].content)
    ? `<think>easy</think>\n${SUM}`
    : { text: 'def first_unique(text):', cutOff: true }));
  const outcome = await evaluation.run();
  assert.deepEqual([outcome.correct, outcome.n], [1, 2]);
  const [ran, cut] = evaluation.items();
  assert.equal(ran.sandbox.outcome, 'pass');
  assert.equal(cut.sandbox, undefined);
  await assertReused(evaluation, outcome);
});

test('a broken sandbox stops the run without scoring the model', { timeout: 120_000 }, async (t) => {
  const evaluation = await codeEval(t, "console.error('python3: not found'); process.exitCode = 127;", () => SUM);
  await assert.rejects(evaluation.run(), /did not start.*python3: not found/);
  assert.deepEqual(evaluation.items(), []);
});
