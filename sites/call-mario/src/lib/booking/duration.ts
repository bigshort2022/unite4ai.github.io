import { centerHeightIn } from '../capture/geometry.ts';
import type { Checklist } from '../capture/checklist.ts';

/** Difficulty (1-5) and duration. Spec: docs/spec.md, "Difficulty (1-5) and duration". Mario can tune these numbers later. */

const HARD_MASONRY = new Set(['brick', 'concrete', 'tile']);

export interface Difficulty {
  score: number;
  durationMinutes: number;
}

export function estimateDifficulty(list: Checklist): Difficulty {
  let score = 1;
  const tv = list.tv;
  const wall = list.wallMaterial;
  const inWallPower = list.cablePlan === 'in-wall-kit';
  if ((tv?.diagonalIn ?? 0) >= 75 || (tv?.weightLb ?? 0) >= 80) score += 1;
  if (list.mount?.type === 'full-motion') score += 1;
  if (wall === 'plaster' || wall === 'metal-stud') score += 1;
  if (wall && HARD_MASONRY.has(wall)) score += 2;
  if (list.aboveFireplace === true) score += 2;
  if (inWallPower) score += 1;
  if (list.placement && list.wallScale && list.floorY !== undefined && centerHeightIn(list.placement, list.wallScale, list.floorY) > 96) score += 1;
  if (wall === 'unsure' || wall === undefined) score += 1;
  score = Math.min(5, score);
  return { score, durationMinutes: 60 + 30 * score + (inWallPower ? 45 : 0) };
}
