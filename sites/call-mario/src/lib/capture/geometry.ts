/** Preview math. Spec: docs/spec.md, "Preview math". All lengths are inches unless a name says pixels. */

export type Point = readonly [number, number];
export type Corners = readonly [Point, Point, Point, Point];

export const SHEET_SHORT_IN = 8.5;
export const SHEET_LONG_IN = 11;
export const ESTIMATE_LABEL = 'estimate ±2 in, Mario confirms on site';

/** Edge scales may differ this much before the photo counts as not straight-on. */
const MAX_SCALE_SPREAD = 0.15;

export class GeometryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeometryError';
  }
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function cross(o: Point, a: Point, b: Point): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/**
 * Pixels per inch on the wall plane from taps on the sheet corners, in order around the sheet
 * (either direction, either orientation). Averaging the four edges means one slightly off tap
 * moves the scale by a quarter of its error; a photo that is not straight-on is refused.
 */
export function wallScale(corners: Corners): number {
  const [a, b, c, d] = corners;
  const turns = [cross(a, b, c), cross(b, c, d), cross(c, d, a), cross(d, a, b)];
  const convex = turns.every((t) => t > 0) || turns.every((t) => t < 0);
  if (!convex) throw new GeometryError('Tap the four sheet corners in order around the sheet.');
  const ab = (dist(a, b) + dist(c, d)) / 2;
  const bc = (dist(b, c) + dist(d, a)) / 2;
  const [short, long] = ab < bc ? [ab, bc] : [bc, ab];
  const fromShort = short / SHEET_SHORT_IN;
  const fromLong = long / SHEET_LONG_IN;
  if (Math.abs(fromShort - fromLong) / Math.max(fromShort, fromLong) > MAX_SCALE_SPREAD) {
    throw new GeometryError('The sheet does not look like 8.5 x 11 in. Retake the wall photo straight on.');
  }
  return (fromShort + fromLong) / 2;
}

export interface Size {
  width: number;
  height: number;
}

/** Screen size of a TV from its diagonal and aspect ratio. 65 in at 16:9 is 56.7 x 31.9 in. */
export function tvSize(diagonalIn: number, aspect: readonly [number, number] = [16, 9]): Size {
  if (!(diagonalIn > 0)) throw new GeometryError('TV diagonal must be positive.');
  const [w, h] = aspect;
  const diag = Math.hypot(w, h);
  return { width: (diagonalIn * w) / diag, height: (diagonalIn * h) / diag };
}

export interface Vesa {
  width: number;
  height: number;
}

/** Footprint of the wall plate: the VESA hole pattern (mm) plus 1.5 in of plate beyond the holes on each side. */
export const BRACKET_MARGIN_IN = 1.5;
export const DEFAULT_VESA_MM: Vesa = { width: 400, height: 300 };

export function bracketFootprint(vesaMm: Vesa = DEFAULT_VESA_MM): Size {
  return {
    width: vesaMm.width / 25.4 + 2 * BRACKET_MARGIN_IN,
    height: vesaMm.height / 25.4 + 2 * BRACKET_MARGIN_IN,
  };
}

export interface Placement {
  /** TV center in photo pixels. */
  centerX: number;
  centerY: number;
  diagonalIn: number;
  aspect: readonly [number, number];
}

/** TV rectangle in photo pixels, given the wall scale. */
export function tvRect(placement: Placement, pixelsPerInch: number): { x: number; y: number; width: number; height: number } {
  const { width, height } = tvSize(placement.diagonalIn, placement.aspect);
  const w = width * pixelsPerInch;
  const h = height * pixelsPerInch;
  return { x: placement.centerX - w / 2, y: placement.centerY - h / 2, width: w, height: h };
}

/** Inches from the floor line (a pixel row) up to the TV center. */
export function centerHeightIn(placement: Placement, pixelsPerInch: number, floorY: number): number {
  return (floorY - placement.centerY) / pixelsPerInch;
}

/** Keeps the TV inside the photo; the person drags, this stops the drag at the edge. */
export function clampPlacement(placement: Placement, pixelsPerInch: number, image: { width: number; height: number }): Placement {
  const { width, height } = tvSize(placement.diagonalIn, placement.aspect);
  const halfW = (width * pixelsPerInch) / 2;
  const halfH = (height * pixelsPerInch) / 2;
  const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  return {
    ...placement,
    centerX: clamp(placement.centerX, halfW, image.width - halfW),
    centerY: clamp(placement.centerY, halfH, image.height - halfH),
  };
}

export const SIZE_CHIPS_IN = [43, 50, 55, 65, 75, 85] as const;
