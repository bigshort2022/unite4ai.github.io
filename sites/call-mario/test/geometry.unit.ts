import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bracketFootprint, centerHeightIn, clampPlacement, ESTIMATE_LABEL, GeometryError, tvRect, tvSize, wallScale, type Corners } from '../src/lib/capture/geometry.ts';
import { generateWallImage } from '../src/lib/media/synthetic.ts';

// Source: the captain's acceptance list and docs/spec.md "Preview math": a 65 in 16:9 TV is 56.7 x 31.9 in; four sheet taps give scale.

const within = (actual: number, expected: number, pct: number) => Math.abs(actual - expected) / expected <= pct / 100;

test('65 in at 16:9 is 56.7 x 31.9 in', () => {
  const { width, height } = tvSize(65);
  assert.ok(within(width, 56.7, 1), String(width));
  assert.ok(within(height, 31.9, 1), String(height));
});

test('on the synthetic wall, a 65 in TV draws at 56.7 x 31.9 in within 1% from four sheet taps', () => {
  const wall = generateWallImage();
  const ppi = wallScale(wall.truth.sheetCorners);
  assert.ok(within(ppi, wall.truth.pixelsPerInch, 1), `scale ${ppi}`);
  const rect = tvRect({ centerX: 600, centerY: 450, diagonalIn: 65, aspect: [16, 9] }, ppi);
  assert.ok(within(rect.width / ppi, 56.7, 1));
  assert.ok(within(rect.height / ppi, 31.9, 1));
  assert.ok(within(rect.width / wall.truth.pixelsPerInch, 56.7, 1), 'against the true scale');
});

test('taps in either direction and either sheet orientation give the same scale', () => {
  const wall = generateWallImage();
  const c = wall.truth.sheetCorners;
  const reversed: Corners = [c[3], c[2], c[1], c[0]];
  assert.ok(within(wallScale(reversed), wall.truth.pixelsPerInch, 1));
  const landscape: Corners = [[0, 0], [440, 0], [440, 340], [0, 340]];
  assert.ok(within(wallScale(landscape), 40, 0.01));
});

test('taps that are not a convex quad in order are refused', () => {
  const c = generateWallImage().truth.sheetCorners;
  assert.throws(() => wallScale([c[0], c[2], c[1], c[3]]), GeometryError);
  assert.throws(() => wallScale([[0, 0], [10, 0], [20, 0], [30, 0]]), GeometryError);
});

test('a sheet that is far from 8.5 x 11 (not straight on) is refused', () => {
  assert.throws(() => wallScale([[0, 0], [340, 0], [340, 340], [0, 340]]), /straight/);
});

test('center-height readout counts inches from the floor line', () => {
  const placement = { centerX: 600, centerY: 500, diagonalIn: 65, aspect: [16, 9] as const };
  assert.ok(within(centerHeightIn(placement, 40, 900), 10, 0.01));
});

test('the bracket footprint is the VESA pattern plus plate margin', () => {
  const f = bracketFootprint({ width: 400, height: 300 });
  assert.ok(within(f.width, 400 / 25.4 + 3, 0.01));
  assert.ok(within(f.height, 300 / 25.4 + 3, 0.01));
});

test('dragging stops at the photo edge', () => {
  const clamped = clampPlacement({ centerX: -50, centerY: 2000, diagonalIn: 65, aspect: [16, 9] }, 10, { width: 1200, height: 900 });
  const { width, height } = tvSize(65);
  assert.ok(within(clamped.centerX, (width * 10) / 2, 0.01));
  assert.ok(within(clamped.centerY, 900 - (height * 10) / 2, 0.01));
});

test('the estimate label is the spec wording', () => {
  assert.equal(ESTIMATE_LABEL, 'estimate ±2 in, Mario confirms on site');
});
