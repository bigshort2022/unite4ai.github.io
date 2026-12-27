import { centerHeightIn } from '../capture/geometry.ts';
import type { Checklist } from '../capture/checklist.ts';

/** Difficulty (1-5) and duration. Spec: docs/spec.md, "Difficulty (1-5) and duration". Mario can tune these numbers later. */

const HARD_MASONRY = new Set(['brick', 'concrete', 'tile']);

export interface Difficulty {
  score: number;
  durationMinutes: number;
}

export interface DifficultyRule {
  id: string;
  points: number;
  reason: string;
  applies(list: Checklist): boolean;
}

export const inWallPower = (list: Checklist) => list.cablePlan === 'in-wall-kit';

/** One row per spec rule. The score starts at 1, adds the points of every rule that applies and is capped at 5. */
export const DIFFICULTY_RULES: readonly DifficultyRule[] = [
  { id: 'big-or-heavy', points: 1, reason: 'TV of 75 in or more, or 80 lb or more', applies: (l) => (l.tv?.diagonalIn ?? 0) >= 75 || (l.tv?.weightLb ?? 0) >= 80 },
  { id: 'full-motion', points: 1, reason: 'Full-motion arm', applies: (l) => l.mount?.type === 'full-motion' },
  { id: 'plaster-or-metal', points: 1, reason: 'Plaster or metal studs', applies: (l) => l.wallMaterial === 'plaster' || l.wallMaterial === 'metal-stud' },
  { id: 'masonry-or-tile', points: 2, reason: 'Masonry or tile', applies: (l) => l.wallMaterial !== undefined && HARD_MASONRY.has(l.wallMaterial) },
  { id: 'above-fireplace', points: 2, reason: 'Above a fireplace', applies: (l) => l.aboveFireplace === true },
  { id: 'in-wall-power', points: 1, reason: 'In-wall power kit', applies: inWallPower },
  {
    id: 'high-work',
    points: 1,
    reason: 'Work above 8 ft',
    applies: (l) => Boolean(l.placement && l.wallScale && l.floorY !== undefined && centerHeightIn(l.placement, l.wallScale, l.floorY) > 96),
  },
  { id: 'wall-unknown', points: 1, reason: 'Wall material not known', applies: (l) => l.wallMaterial === 'unsure' || l.wallMaterial === undefined },
];

export const IN_WALL_POWER_MINUTES = 45;

export interface DifficultyBreakdown extends Difficulty {
  reasons: Array<{ id: string; points: number; reason: string }>;
}

export function explainDifficulty(list: Checklist): DifficultyBreakdown {
  const reasons = DIFFICULTY_RULES.filter((r) => r.applies(list)).map(({ id, points, reason }) => ({ id, points, reason }));
  const score = Math.min(5, 1 + reasons.reduce((sum, r) => sum + r.points, 0));
  return { score, durationMinutes: 60 + 30 * score + (inWallPower(list) ? IN_WALL_POWER_MINUTES : 0), reasons };
}

export function estimateDifficulty(list: Checklist): Difficulty {
  const { score, durationMinutes } = explainDifficulty(list);
  return { score, durationMinutes };
}
