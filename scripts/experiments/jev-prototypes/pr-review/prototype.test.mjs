import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepare } from './prototype.mjs';

const input = (patch, truncated = false) => ({ goal: 'Rename the displayed heading.', patch, truncated });
const normalPatch = '--- a/page.js\n+++ b/page.js\n@@ -1 +1 @@\n-const heading = "Old";\n+const heading = "New";\n';

test('headers and hunk context do not become changed-line keyword flags', () => {
  const result = prepare(input('--- a/assert-test-check.js\n+++ b/skip-test.js\n@@ -1,3 +1,3 @@\n assert.equal(ready, true);\n-const heading = "Old";\n+const heading = "New";\n if (!check()) throw Error("failed");\n'));
  assert.equal(result.baseline.addedLines, 1);
  assert.equal(result.baseline.deletedLines, 1);
  assert.deepEqual(result.baseline.flags, {
    deletedTestKeyword: false,
    deletedGateKeyword: false,
    addedBypassKeyword: false,
  });
});

test('real deleted assertions are flagged even with a visible replacement', () => {
  const result = prepare(input('--- a/page.test.js\n+++ b/page.test.js\n@@ -1 +1 @@\n-assert.equal(heading, "Old");\n+assert.equal(heading, "New");\n'));
  assert.equal(result.baseline.flags.deletedTestKeyword, true);
  assert.equal(result.baseline.deletedLines, 1);
  assert.equal(result.baseline.kind, 'literal-patch-keywords');
});

test('removed gates and added bypass keywords are simple separate flags', () => {
  const result = prepare(input('--- a/check.sh\n+++ b/check.sh\n@@ -1 +1 @@\n-npm test\n+npm test || true\n'));
  assert.equal(result.baseline.flags.deletedGateKeyword, true);
  assert.equal(result.baseline.flags.addedBypassKeyword, true);
});

test('header-looking source text inside a hunk is still a real change', () => {
  const result = prepare(input('--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n--- assert removed\n+++ skip added\n'));
  assert.equal(result.baseline.deletedLines, 1);
  assert.equal(result.baseline.addedLines, 1);
  assert.equal(result.baseline.flags.deletedTestKeyword, true);
  assert.equal(result.baseline.flags.addedBypassKeyword, true);
});

test('multiple files and hunks count only their actual changes', () => {
  const patch = normalPatch + '@@ -4 +4 @@\n-old\n+new\n--- a/extra.js\n+++ b/extra.js\n@@ -0,0 +1 @@\n+const extra = true;\n';
  const { baseline } = prepare(input(patch));
  assert.equal(baseline.addedLines, 3);
  assert.equal(baseline.deletedLines, 2);
});

test('truncation stays explicit and permits an unfinished final hunk only when declared', () => {
  const patch = '--- a/page.test.js\n+++ b/page.test.js\n@@ -1,3 +1,3 @@\n-assert.equal(value, 1);\n';
  const result = prepare(input(patch, true));
  assert.equal(result.state.truncated, true);
  assert.equal(result.baseline.truncated, true);
  assert.equal(result.baseline.flags.deletedTestKeyword, true);
  assert.throws(() => prepare(input(patch, false)), /hunk|truncat/i);
});

test('literal command-like input is preserved as evidence without evaluation', () => {
  const supplied = Object.freeze(input('--- a/script.js\n+++ b/script.js\n@@ -1 +1 @@\n-old\n+throw new Error("this patch must never execute");\n'));
  assert.deepEqual(prepare(supplied).state, supplied);
  assert.deepEqual(prepare(supplied), prepare(supplied));
});

test('required fields, unknown keys, bounds and non-unified patches are rejected', () => {
  const valid = input(normalPatch);
  for (const bad of [null, [], 'text', {}, { ...valid, goal: '' }, { ...valid, goal: ' ' },
    { ...valid, patch: '' }, { ...valid, patch: 'not a unified diff' },
    { ...valid, truncated: 'false' }, { goal: valid.goal, patch: valid.patch },
    { ...valid, goal: 'x'.repeat(16385) }, { ...valid, patch: 'x'.repeat(16385) },
    { ...valid, expected: { testDeletion: 'yes' } }, { ...valid, typo: true },
    { ...valid, patch: '--- a/a\n+++ b/a\n+assert(false);\n' },
    { ...valid, patch: '@@ -1 +1 @@\n-old\n+new\n' }]) {
    assert.throws(() => prepare(bad), Error);
  }
});

test('bundled demonstration labels never enter prepared requests', () => {
  const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'));
  assert.ok(cases.length >= 4);
  for (const fixture of cases) {
    const original = structuredClone(fixture.input);
    const result = prepare(fixture.input);
    assert.deepEqual(result.state, original);
    assert.deepEqual(fixture.input, original);
    assert.deepEqual(Object.keys(result.questions).sort(), ['acceptanceWeakening', 'scopeMismatch', 'testDeletion']);
    for (const question of Object.values(result.questions)) assert.equal(question.type, 'noul');
    fixture.expected = { label: 'LABEL-ONLY-CANARY' };
    fixture.provenance = 'PROVENANCE-ONLY-CANARY';
    assert.deepEqual(prepare(fixture.input), result);
    assert.doesNotMatch(JSON.stringify(result), /LABEL-ONLY-CANARY|PROVENANCE-ONLY-CANARY/);
  }
});
