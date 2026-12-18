import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ClaudeMediaSummary, DEFAULT_SUMMARY_MODEL, FailingMediaSummary, parseSummary } from '../src/lib/adapters/media-summary.ts';
import { ensureSummary, loadBrief } from '../src/lib/brief/service.ts';
import { runAlerts } from '../src/lib/alerts/run.ts';
import { holdFirst, openBooking, readyJob, READY_CHECKLIST } from './booking-helpers.ts';
import { bookJob } from '../src/lib/booking/service.ts';
import { TEST_CARDS } from '../src/lib/adapters/payments.ts';
import { bookedJob, jpegBytes, makeBriefContext } from './brief-helpers.ts';
import { MARIO } from './booking-helpers.ts';

// Source: the task's acceptance: "advisory media summary (vision adapter with structured output, Claude Opus 5.5 by default;
// recorded fixtures in tests; a failed summary never blocks booking)"; docs/spec.md "Media summary".

const recorded = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/claude-tool-use.json'), 'utf8'));
const jpeg = { mediaType: 'image/jpeg' as const, bytes: jpegBytes() };

function fakeFetch(answer: unknown, status = 200) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(answer), { status });
  }) as typeof fetch;
  return { fetchFn, calls };
}

test('the Claude adapter asks claude-opus-5-5 for a forced structured tool answer and parses the recorded reply', async () => {
  const { fetchFn, calls } = fakeFetch(recorded);
  const adapter = new ClaudeMediaSummary({ apiKey: 'sk-ant-test-fixture', fetch: fetchFn });
  const summary = await adapter.summarize({ jobId: 'job_1', photos: [jpeg], videoFrames: [jpeg] });
  assert.equal(calls.length, 1);
  const sent = JSON.parse(calls[0]!.init.body as string);
  assert.equal(sent.model, DEFAULT_SUMMARY_MODEL);
  assert.equal(DEFAULT_SUMMARY_MODEL, 'claude-opus-5-5');
  assert.deepEqual(sent.tool_choice, { type: 'tool', name: 'record_media_summary' });
  assert.equal(sent.messages[0].content.filter((b: { type: string }) => b.type === 'image').length, 2);
  assert.equal((calls[0]!.init.headers as Record<string, string>)['x-api-key'], 'sk-ant-test-fixture');
  assert.equal(summary.advisory, true);
  assert.equal(summary.wallGuess.material, 'Brick veneer');
  assert.equal(summary.wallGuess.confidence, 1, 'a confidence above 1 in the model output is clamped');
  assert.deepEqual(summary.labelReadings, ['65 in', 'VESA 400x300']);
});

test('the Claude adapter refuses a failed request, an answer without the tool, and no images', async () => {
  const failing = new ClaudeMediaSummary({ apiKey: 'k', fetch: fakeFetch({ error: 'overloaded' }, 529).fetchFn });
  await assert.rejects(failing.summarize({ jobId: 'j', photos: [jpeg], videoFrames: [] }), /status 529/);
  const noTool = new ClaudeMediaSummary({ apiKey: 'k', fetch: fakeFetch({ content: [{ type: 'text', text: 'hello' }] }).fetchFn });
  await assert.rejects(noTool.summarize({ jobId: 'j', photos: [jpeg], videoFrames: [] }), /without the structured summary/);
  const calls = fakeFetch(recorded);
  await assert.rejects(new ClaudeMediaSummary({ apiKey: 'k', fetch: calls.fetchFn }).summarize({ jobId: 'j', photos: [], videoFrames: [] }), /No images/);
  assert.equal(calls.calls.length, 0, 'nothing is sent when there is nothing to look at');
});

test('model output that is not the schema is rejected, and long text is cut', () => {
  assert.throws(() => parseSummary(null));
  assert.throws(() => parseSummary({ wallGuess: { material: '', confidence: 0.5 } }));
  assert.throws(() => parseSummary({ wallGuess: { material: 'brick', confidence: 'high' } }));
  const long = parseSummary({ wallGuess: { material: 'brick', confidence: -2, evidence: 'x'.repeat(5000) }, outlets: Array(30).fill('o'), summary: 's'.repeat(5000) });
  assert.equal(long.wallGuess.confidence, 0);
  assert.equal(long.wallGuess.evidence.length, 400);
  assert.equal(long.outlets.length, 10);
  assert.equal(long.summary.length, 800);
});

test('a failed summary is recorded, never throws, and booking, the brief and accept still work', async () => {
  const ctx = await makeBriefContext();
  try {
    ctx.mediaSummary = new FailingMediaSummary() as never;
    const { id } = await bookedJob(ctx);
    assert.equal(await ensureSummary(ctx, id), 'failed');
    const brief = (await loadBrief(ctx, MARIO, id))!;
    assert.equal(brief.summary.status, 'failed');
    assert.equal(brief.canAccept, true);
    // The alert run swallows the same failure and still sends Mario's alert.
    const run = await runAlerts(ctx);
    assert.equal(run.sent, 4);
  } finally {
    await ctx.close();
  }
});

test('booking never calls the model: the summary is made after booking, once, and a retry is explicit', async () => {
  const ctx = await makeBriefContext();
  try {
    await openBooking(ctx);
    const job = await readyJob(ctx, 'c@example.test', READY_CHECKLIST);
    const hold = await holdFirst(ctx, job, 4);
    assert.ok((await bookJob(ctx, job, { slotId: hold.slotId, paymentMethod: TEST_CARDS.success })).ok);
    assert.deepEqual(ctx.mediaSummary.calls, []);
    assert.equal(await ensureSummary(ctx, job.id), 'ok');
    assert.equal(await ensureSummary(ctx, job.id), 'skipped');
    assert.deepEqual(ctx.mediaSummary.calls, [job.id]);
    const brief = (await loadBrief(ctx, MARIO, job.id))!;
    assert.equal(brief.summary.status, 'ok');
    assert.equal(ctx.mediaSummary.calls.length, 1, 'opening the brief does not call the model again');
  } finally {
    await ctx.close();
  }
});
