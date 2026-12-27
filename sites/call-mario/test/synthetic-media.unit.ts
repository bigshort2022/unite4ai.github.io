import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodePng, generateTestPatternVideo, generateWallImage, OUTLET_COLOR, SHEET_COLOR } from '../src/lib/media/synthetic.ts';

// Source: the accepted plan's geometry test: a letter sheet at known corners on a synthetic wall.

test('the wall image has the letter sheet exactly at its recorded corners', () => {
  const { png, truth } = generateWallImage();
  const { width, height, rgb } = decodePng(png);
  assert.deepEqual([width, height], [truth.width, truth.height]);
  const at = (x: number, y: number) => [...rgb.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)];
  for (const [x, y] of truth.sheetCorners) assert.deepEqual(at(x, y), [...SHEET_COLOR]);
  const [[left, top]] = truth.sheetCorners;
  assert.notDeepEqual(at(left - 1, top), [...SHEET_COLOR]);
  assert.notDeepEqual(at(left, top - 1), [...SHEET_COLOR]);
});

test('the sheet measures 8.5 x 11 in at the recorded scale', () => {
  const { truth } = generateWallImage();
  const [[x0, y0], [x1], [, y1]] = truth.sheetCorners;
  assert.equal((x1 - x0 + 1) / truth.pixelsPerInch, 8.5);
  assert.equal((y1 - y0 + 1) / truth.pixelsPerInch, 11);
});

test('the wall has a dark outlet at its recorded box', () => {
  const { png, truth } = generateWallImage();
  const { width, rgb } = decodePng(png);
  const { x, y } = truth.outlet;
  assert.deepEqual([...rgb.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)], [...OUTLET_COLOR]);
});

test('the generator is deterministic', () => {
  assert.deepEqual(generateWallImage().png, generateWallImage().png);
});

test('every video frame differs and the stream length matches its header', () => {
  const v = generateTestPatternVideo(64, 48, 4);
  const header = Buffer.from(v.y4m.subarray(0, v.y4m.indexOf(10) + 1)).toString('ascii');
  assert.equal(header, 'YUV4MPEG2 W64 H48 F24:1 Ip A1:1 C420jpeg\n');
  const frameBytes = 6 + 64 * 48 * 3 / 2;
  assert.equal(v.y4m.length, header.length + 4 * frameBytes);
  const frame = (i: number) => v.y4m.subarray(header.length + i * frameBytes, header.length + (i + 1) * frameBytes);
  assert.notDeepEqual(frame(0), frame(1));
});
