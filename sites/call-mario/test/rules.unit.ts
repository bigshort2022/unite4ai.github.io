import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MediaSummary } from '../src/lib/adapters/media-summary.ts';
import { DIFFICULTY_RULES, explainDifficulty } from '../src/lib/booking/duration.ts';
import type { Checklist } from '../src/lib/capture/checklist.ts';
import { computeFlags } from '../src/lib/capture/flags.ts';
import { labelVesaFrom, likelyWall, roadmapFor, TOOL_RULES, toolsFor } from '../src/lib/brief/rules.ts';

// Source: docs/spec.md "Difficulty (1-5) and duration", "Tools", "Roadmap" and "Flags Mario must tick before accepting";
// docs/requests.md R19 (brick above a fireplace with in-wall power scores 5).

const base: Checklist = { tv: { diagonalIn: 55, weightLb: 40 }, mount: { type: 'fixed', ratingLb: 100 }, cablePlan: 'exposed', wallMaterial: 'drywall', aboveFireplace: false };
const with_ = (patch: Partial<Checklist>): Checklist => ({ ...base, ...patch });

const DIFFICULTY_CASES: Array<[string, Checklist, number, number]> = [
  ['drywall, fixed mount, 55 in', base, 1, 90],
  ['75 in TV', with_({ tv: { diagonalIn: 75, weightLb: 60 } }), 2, 120],
  ['heavy 55 in TV at 80 lb', with_({ tv: { diagonalIn: 55, weightLb: 80 } }), 2, 120],
  ['full-motion arm', with_({ mount: { type: 'full-motion', ratingLb: 100 } }), 2, 120],
  ['plaster', with_({ wallMaterial: 'plaster' }), 2, 120],
  ['metal studs', with_({ wallMaterial: 'metal-stud' }), 2, 120],
  ['brick', with_({ wallMaterial: 'brick' }), 3, 150],
  ['tile', with_({ wallMaterial: 'tile' }), 3, 150],
  ['not sure about the wall', with_({ wallMaterial: 'unsure' }), 2, 120],
  ['above a fireplace', with_({ aboveFireplace: true }), 3, 150],
  ['in-wall power adds 45 minutes', with_({ cablePlan: 'in-wall-kit' }), 2, 120 + 45],
  ['brick above a fireplace with in-wall power', with_({ wallMaterial: 'brick', aboveFireplace: true, cablePlan: 'in-wall-kit' }), 5, 210 + 45],
  ['everything at once is capped at 5', with_({ tv: { diagonalIn: 85, weightLb: 90 }, mount: { type: 'full-motion', ratingLb: 200 }, wallMaterial: 'concrete', aboveFireplace: true, cablePlan: 'in-wall-kit' }), 5, 210 + 45],
];

for (const [name, list, score, minutes] of DIFFICULTY_CASES) {
  test(`difficulty: ${name} scores ${score} and takes ${minutes} minutes`, () => {
    const d = explainDifficulty(list);
    assert.equal(d.score, score);
    assert.equal(d.durationMinutes, minutes);
  });
}

test('difficulty: work above 8 ft adds one point', () => {
  const high = with_({ placement: { centerX: 500, centerY: 100, diagonalIn: 55, aspect: [16, 9] }, wallScale: 10, floorY: 1200 });
  assert.equal(explainDifficulty(high).score, 2);
  assert.deepEqual(explainDifficulty(high).reasons.map((r) => r.id), ['high-work']);
});

test('difficulty: every spec rule is a table row with a reason Mario can read', () => {
  assert.deepEqual(DIFFICULTY_RULES.map((r) => [r.id, r.points]), [
    ['big-or-heavy', 1], ['full-motion', 1], ['plaster-or-metal', 1], ['masonry-or-tile', 2], ['above-fireplace', 2], ['in-wall-power', 1], ['high-work', 1], ['wall-unknown', 1],
  ]);
  assert.ok(DIFFICULTY_RULES.every((r) => r.reason.length > 5));
});

const ALWAYS = ['scanner', 'drill', 'level', 'cleanup'];
const TOOL_CASES: Array<[string, Checklist, string[]]> = [
  ['drywall', base, [...ALWAYS, 'lag-bolts', 'toggles']],
  ['plaster adds carbide bits', with_({ wallMaterial: 'plaster' }), [...ALWAYS, 'lag-bolts', 'toggles', 'carbide']],
  ['brick', with_({ wallMaterial: 'brick' }), [...ALWAYS, 'hammer-drill', 'masonry-bits', 'sleeve-anchors']],
  ['concrete', with_({ wallMaterial: 'concrete' }), [...ALWAYS, 'hammer-drill', 'masonry-bits', 'sleeve-anchors']],
  ['tile', with_({ wallMaterial: 'tile' }), [...ALWAYS, 'tile-bit']],
  ['metal studs', with_({ wallMaterial: 'metal-stud' }), [...ALWAYS, 'toggles']],
  ['unsure wall brings wood and toggle kits', with_({ wallMaterial: 'unsure' }), [...ALWAYS, 'lag-bolts', 'toggles']],
  ['in-wall power', with_({ cablePlan: 'in-wall-kit' }), [...ALWAYS, 'lag-bolts', 'toggles', 'power-kit', 'drywall-saw', 'fish-rods']],
  ['75 in TV needs a helper', with_({ tv: { diagonalIn: 75, weightLb: 60 } }), [...ALWAYS, 'lag-bolts', 'toggles', 'helper']],
  ['full-motion needs a helper', with_({ mount: { type: 'full-motion', ratingLb: 100 } }), [...ALWAYS, 'lag-bolts', 'toggles', 'helper']],
];

for (const [name, list, ids] of TOOL_CASES) {
  test(`tools: ${name}`, () => {
    assert.deepEqual(toolsFor(list).map((t) => t.id), ids);
  });
}

test('tools: every rule has a visible reason and ids are unique', () => {
  assert.equal(new Set(TOOL_RULES.map((r) => r.id)).size, TOOL_RULES.length);
  assert.ok(TOOL_RULES.every((r) => r.because && r.tool));
});

const guess = (material: string, confidence: number): MediaSummary => ({ advisory: true, wallGuess: { material, confidence, evidence: 'mortar lines' }, outlets: [], obstacles: [], labelReadings: ['VESA 400x300'], summary: '' });

test('wall: the customer answer wins at 0.9 and a disagreeing model guess is only evidence', () => {
  const wall = likelyWall(with_({ wallMaterial: 'drywall' }), guess('brick veneer', 0.95));
  assert.deepEqual([wall.material, wall.confidence, wall.source, wall.advisory], ['drywall', 0.9, 'customer', true]);
  assert.match(wall.evidence.join(' '), /guessed brick instead/);
});

test('wall: when the customer is not sure the model guess shows with its confidence capped at 0.7', () => {
  const wall = likelyWall(with_({ wallMaterial: 'unsure' }), guess('Plaster on lath', 0.95));
  assert.deepEqual([wall.material, wall.confidence, wall.source], ['plaster', 0.7, 'model']);
  assert.equal(likelyWall(with_({ wallMaterial: 'unsure' }), guess('Plaster on lath', 0.4)).confidence, 0.4);
});

test('wall: with no answer and no usable guess the material is unknown at confidence 0', () => {
  for (const summary of [null, guess('painted surface', 0.8)]) {
    const wall = likelyWall(with_({ wallMaterial: 'unsure' }), summary);
    assert.deepEqual([wall.material, wall.confidence, wall.source], ['unknown', 0, 'none']);
  }
});

test('wall: customer and model disagreeing raises the disagreement flag', () => {
  const flags = computeFlags(with_({ wallMaterial: 'drywall' }), { wallGuess: guess('brick', 0.9).wallGuess });
  assert.ok(flags.some((f) => f.id === 'wall-disagreement'));
});

test('the roadmap is always the same eight steps in order; in-wall power is step 4 and applies only with the kit', () => {
  const plain = roadmapFor(base);
  assert.deepEqual(plain.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(plain.filter((s) => !s.applies).map((s) => s.n), [4]);
  assert.ok(roadmapFor(with_({ cablePlan: 'in-wall-kit' })).every((s) => s.applies));
  assert.match(plain[7]!.title, /completion photos/);
});

test('the VESA a label reading names is parsed; other text is ignored', () => {
  assert.deepEqual(labelVesaFrom(guess('brick', 1)), { width: 400, height: 300 });
  assert.equal(labelVesaFrom({ ...guess('brick', 1), labelReadings: ['65 in', '55 lb'] }), undefined);
  assert.equal(labelVesaFrom(null), undefined);
});
