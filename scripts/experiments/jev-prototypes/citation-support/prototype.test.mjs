import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepare } from './prototype.mjs';

const passage = (text, source = 'Synthetic test source') => ({ source, text });

test('finds literal quotes and claim occurrences within attributed passages', () => {
  const result = prepare({
    claim: 'The directory lists providers.',
    quote: 'lists providers',
    passages: [
      passage('The directory lists providers.', 'Synthetic source A'),
      passage('Another directory lists providers too.', 'Synthetic source B'),
    ],
  });
  assert.deepEqual(result.baseline, {
    kind: 'lexical-only',
    passageCount: 2,
    quote: { status: 'present', passageIndexes: [0, 1] },
    claim: { status: 'present', passageIndexes: [0] },
  });
  assert.deepEqual(result.state.passages[0], {
    source: 'Synthetic source A', text: 'The directory lists providers.',
  });
});

test('never creates quote or claim matches by joining separate passages', () => {
  const { baseline } = prepare({
    claim: 'Payment is refundable.',
    quote: 'Payment is refundable.',
    passages: [passage('Payment is '), passage('refundable.')],
  });
  assert.deepEqual(baseline.quote, { status: 'missing', passageIndexes: [] });
  assert.deepEqual(baseline.claim, { status: 'missing', passageIndexes: [] });
});

test('literal matching preserves case, punctuation, and whitespace', () => {
  const { baseline } = prepare({
    claim: 'Payment is refundable.',
    quote: 'payment is refundable',
    passages: [passage('Payment  is refundable!')],
  });
  assert.equal(baseline.quote.status, 'missing');
  assert.equal(baseline.claim.status, 'missing');
});

test('missing evidence and an unrequested quote remain explicit without semantic labels', () => {
  const { state, baseline } = prepare({ claim: 'A payment was delivered.', passages: [] });
  assert.deepEqual(state, { claim: 'A payment was delivered.', passages: [] });
  assert.deepEqual(baseline, {
    kind: 'lexical-only', passageCount: 0,
    quote: { status: 'not-requested', passageIndexes: [] },
    claim: { status: 'missing', passageIndexes: [] },
  });
  assert.deepEqual(prepare({ claim: 'Claim', passages: [], quote: 'Quote' }).baseline.quote,
    { status: 'missing', passageIndexes: [] });
});

test('selects only supplied claim, passages, and optional quote without mutation or aliasing', () => {
  const input = Object.freeze({
    claim: '  Exact claim.  ', quote: ' Exact ',
    passages: Object.freeze([Object.freeze(passage('  Exact claim.  '))]),
  });
  const first = prepare(input);
  assert.deepEqual(first.state, input);
  first.state.passages[0].text = 'Changed output';
  first.state.passages.push(passage('Additional output'));
  assert.equal(input.passages[0].text, '  Exact claim.  ');
  assert.equal(input.passages.length, 1);
  assert.deepEqual(prepare(input).state, input);
});

test('accepts eight passages but rejects absent fields, unknown keys, invalid types, and bounds', () => {
  const valid = { claim: 'Claim', passages: [] };
  assert.equal(prepare({ ...valid, passages: Array.from({ length: 8 }, () => passage('Text')) }).state.passages.length, 8);
  const invalid = [
    null, [], 'claim', {}, { claim: 'Claim' }, { passages: [] },
    { ...valid, claim: '' }, { ...valid, claim: ' \n ' }, { ...valid, claim: 1 },
    { ...valid, passages: null }, { ...valid, passages: 'text' },
    { ...valid, passages: Array.from({ length: 9 }, () => passage('Text')) },
    { ...valid, passages: [null] }, { ...valid, passages: ['Text'] },
    { ...valid, passages: [{ source: 'Source' }] },
    { ...valid, passages: [{ text: 'Text' }] },
    { ...valid, passages: [passage('Text', '')] },
    { ...valid, passages: [passage(' \n ')] },
    { ...valid, passages: [passage(1)] },
    { ...valid, passages: [passage('Text', false)] },
    { ...valid, passages: [{ ...passage('Text'), expected: 'supports' }] },
    { ...valid, quote: '' }, { ...valid, quote: '  ' }, { ...valid, quote: 4 },
    { ...valid, quote: null }, { ...valid, quote: undefined },
    { ...valid, expected: 'supports' }, { ...valid, provenance: 'Not input' },
    { ...valid, quotes: 'Mistyped field' },
  ];
  for (const input of invalid) assert.throws(() => prepare(input), TypeError);
});

test('offers an abstaining relation and an independent qualification question', () => {
  const { questions } = prepare({ claim: 'Claim', passages: [] });
  assert.deepEqual(Object.keys(questions), ['relation', 'qualification']);
  assert.equal(questions.relation.type, 'choice');
  assert.deepEqual(Object.keys(questions.relation.criteria), [
    'supports', 'contradicts', 'mixed', 'not-addressed', 'insufficient-context',
  ]);
  assert.equal(questions.qualification.type, 'noul');
  for (const question of Object.values(questions)) {
    assert.equal(typeof question.instructions, 'string');
    assert.ok(question.instructions.length > 0);
  }
});

test('demonstration labels and provenance never enter the prepared request', () => {
  const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'));
  assert.ok(cases.length >= 4);
  for (const fixture of cases) {
    const before = prepare(fixture.input);
    fixture.expected = { relation: 'DO-NOT-SEND-LABEL', qualification: 'DO-NOT-SEND-LABEL' };
    fixture.provenance = 'DO-NOT-SEND-PROVENANCE';
    const after = prepare(fixture.input);
    assert.deepEqual(after, before);
    assert.deepEqual(after.state, fixture.input);
    assert.ok(!JSON.stringify(after).includes('DO-NOT-SEND'));
    assert.throws(() => prepare(fixture), TypeError);
  }
});
