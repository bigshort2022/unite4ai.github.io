import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingGate, requiredItems, type Checklist, type PhotoKind, type RequiredId } from '../src/lib/capture/checklist.ts';
import { computeFlags } from '../src/lib/capture/flags.ts';

// Source: docs/spec.md "Required before booking" and "Flags Mario must tick before accepting".

const COMPLETE: Checklist = {
  tv: { diagonalIn: 65, weightLb: 55, vesa: { width: 400, height: 300 } },
  mount: { type: 'tilt', ratingLb: 100 },
  cablePlan: 'raceway',
  wallMaterial: 'drywall',
  aboveFireplace: false,
  placement: { centerX: 600, centerY: 400, diagonalIn: 65, aspect: [16, 9] },
  wallScale: 40,
  address: { street: '1 Test St', zip: '94110' },
  accessNotes: 'Gate code 0000, dog inside',
  phone: '(415) 555-0100',
  consents: { drill: true, estimate: true, policy: true },
};
const PHOTOS: ReadonlySet<PhotoKind> = new Set<PhotoKind>(['wall', 'room', 'outlet']);

test('a complete checklist unlocks booking', () => {
  assert.deepEqual(bookingGate(COMPLETE, PHOTOS), { locked: false, missing: [] });
});

const REMOVALS: Array<[RequiredId, (c: Checklist) => Checklist, ReadonlySet<PhotoKind>?]> = [
  ['tv-specs', (c) => ({ ...c, tv: { ...c.tv, weightLb: undefined } })],
  ['tv-specs', (c) => ({ ...c, tv: { ...c.tv, vesa: undefined } })],
  ['mount', (c) => ({ ...c, mount: { type: 'tilt' } })],
  ['wall-photo', (c) => c, new Set<PhotoKind>(['room', 'outlet'])],
  ['room-photo', (c) => c, new Set<PhotoKind>(['wall', 'outlet'])],
  ['outlet-photo', (c) => c, new Set<PhotoKind>(['wall', 'room'])],
  ['cable-plan', (c) => ({ ...c, cablePlan: undefined })],
  ['wall-material', (c) => ({ ...c, wallMaterial: undefined })],
  ['fireplace', (c) => ({ ...c, aboveFireplace: undefined })],
  ['placement', (c) => ({ ...c, placement: undefined })],
  ['placement', (c) => ({ ...c, tv: { ...c.tv, diagonalIn: 55 } })],
  ['address', (c) => ({ ...c, address: { street: '1 Test St', zip: '10001' } })],
  ['access-notes', (c) => ({ ...c, accessNotes: '  ' })],
  ['phone', (c) => ({ ...c, phone: '555' })],
  ['consents', (c) => ({ ...c, consents: { drill: true, estimate: true, policy: false } })],
];

for (const [id, mutate, photos] of REMOVALS) {
  test(`booking stays locked when ${id} is missing`, () => {
    const gate = bookingGate(mutate(COMPLETE), photos ?? PHOTOS);
    assert.equal(gate.locked, true);
    assert.deepEqual(gate.missing.map((m) => m.id), [id]);
  });
}

test('a readable TV label photo stands in for VESA; a mount that Mario brings needs no rating', () => {
  const noVesa: Checklist = { ...COMPLETE, tv: { diagonalIn: 65, weightLb: 55 }, mount: { marioBrings: true } };
  assert.equal(bookingGate(noVesa, PHOTOS).locked, true);
  assert.equal(bookingGate(noVesa, new Set<PhotoKind>([...PHOTOS, 'tv-label'])).locked, false);
});

test('"not sure" about the wall is a valid answer that books with a flag', () => {
  const list: Checklist = { ...COMPLETE, wallMaterial: 'unsure' };
  assert.equal(bookingGate(list, PHOTOS).locked, false);
  assert.deepEqual(computeFlags(list).map((f) => f.id), ['wall-unknown']);
});

test('an empty checklist lists every required item as missing', () => {
  assert.equal(requiredItems({}, new Set()).filter((i) => !i.done).length, 13);
});

const flagIds = (list: Checklist, input?: Parameters<typeof computeFlags>[1]) => computeFlags(list, input).map((f) => f.id);

test('a clean checklist raises no flags', () => {
  assert.deepEqual(flagIds(COMPLETE), []);
});

const CASES: Array<[string, Checklist, string[]]> = [
  ['plaster', { ...COMPLETE, wallMaterial: 'plaster' }, ['wall-hard']],
  ['brick', { ...COMPLETE, wallMaterial: 'brick' }, ['wall-hard']],
  ['tile', { ...COMPLETE, wallMaterial: 'tile' }, ['wall-hard']],
  ['TV plus mount over 80 lb', { ...COMPLETE, tv: { ...COMPLETE.tv, weightLb: 70 }, mount: { type: 'tilt', ratingLb: 150, weightLb: 15 } }, ['heavy-load']],
  ['full-motion arm on a 65 in TV', { ...COMPLETE, mount: { type: 'full-motion', ratingLb: 100 } }, ['full-motion-large']],
  ['full-motion arm on a 55 in TV is fine', { ...COMPLETE, tv: { ...COMPLETE.tv, diagonalIn: 55 }, mount: { type: 'full-motion', ratingLb: 100 } }, []],
  ['mount rated under 1.5x the TV weight', { ...COMPLETE, mount: { type: 'tilt', ratingLb: 80 } }, ['mount-underrated']],
  ['customer not sure about an outlet in the spot', { ...COMPLETE, outletOrSwitchInBay: 'unsure' }, ['outlet-unsure']],
  ['outlet in the bay', { ...COMPLETE, outletOrSwitchInBay: true }, ['outlet-in-bay']],
  ['kitchen wall', { ...COMPLETE, roomKind: 'kitchen' }, ['wet-or-exterior']],
  ['bath wall', { ...COMPLETE, roomKind: 'bath' }, ['wet-or-exterior']],
  ['exterior wall', { ...COMPLETE, roomKind: 'exterior' }, ['wet-or-exterior']],
  ['above a fireplace', { ...COMPLETE, aboveFireplace: true }, ['fireplace']],
];
for (const [name, list, expected] of CASES) {
  test(`flags: ${name}`, () => assert.deepEqual(flagIds(list), expected));
}

test('flags: customer says drywall, the media summary says plaster: disagreement flagged, customer answer kept', () => {
  assert.deepEqual(flagIds(COMPLETE, { wallGuess: { material: 'plaster on lath', confidence: 0.6 } }), ['wall-disagreement']);
});

test('flags: agreeing summary adds nothing; an unsure customer gets only wall-unknown', () => {
  assert.deepEqual(flagIds(COMPLETE, { wallGuess: { material: 'painted drywall', confidence: 0.8 } }), []);
  assert.deepEqual(flagIds({ ...COMPLETE, wallMaterial: 'unsure' }, { wallGuess: { material: 'plaster', confidence: 0.6 } }), ['wall-unknown']);
});

test('flags: VESA read from the label that differs from the entered one', () => {
  assert.deepEqual(flagIds(COMPLETE, { labelVesa: { width: 200, height: 200 } }), ['vesa-mismatch']);
  assert.deepEqual(flagIds(COMPLETE, { labelVesa: { width: 400, height: 300 } }), []);
});
