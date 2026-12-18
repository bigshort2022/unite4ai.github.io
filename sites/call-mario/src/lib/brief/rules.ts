import type { Checklist, WallMaterial } from '../capture/checklist.ts';
import type { MediaSummary } from '../adapters/media-summary.ts';
import { inWallPower } from '../booking/duration.ts';

/** Mario's rule-based tools, wall guess and roadmap. Spec: docs/spec.md, "Tools" and "Roadmap". All of it is advisory. */

export interface ToolRule {
  id: string;
  tool: string;
  because: string;
  always?: true;
  applies?(list: Checklist): boolean;
}

const MASONRY: ReadonlySet<WallMaterial> = new Set(['brick', 'concrete']);
const wall = (l: Checklist) => l.wallMaterial;
const bigJob = (l: Checklist) => (l.tv?.diagonalIn ?? 0) >= 75 || l.mount?.type === 'full-motion';

/** Where a wall is "unsure", Mario brings both the wood-stud and the toggle kit: the tools list never assumes a wall. */
export const TOOL_RULES: readonly ToolRule[] = [
  { id: 'scanner', tool: 'Multi-scanner', because: 'Every job', always: true },
  { id: 'drill', tool: 'Drill/driver, bits and sockets', because: 'Every job', always: true },
  { id: 'level', tool: '4 ft level and tape', because: 'Every job', always: true },
  { id: 'cleanup', tool: 'Drop cloth and vacuum', because: 'Every job', always: true },
  { id: 'lag-bolts', tool: 'Lag bolts', because: 'Wood studs hold the mount', applies: (l) => wall(l) === 'drywall' || wall(l) === 'plaster' || wall(l) === 'unsure' || wall(l) === undefined },
  { id: 'toggles', tool: 'Rated toggle anchors', because: 'Where no stud lines up with the bracket', applies: (l) => wall(l) === 'drywall' || wall(l) === 'plaster' || wall(l) === 'metal-stud' || wall(l) === 'unsure' || wall(l) === undefined },
  { id: 'carbide', tool: 'Carbide bits', because: 'Plaster dulls ordinary bits', applies: (l) => wall(l) === 'plaster' },
  { id: 'hammer-drill', tool: 'Hammer drill', because: 'Brick or concrete', applies: (l) => wall(l) !== undefined && MASONRY.has(wall(l)!) },
  { id: 'masonry-bits', tool: 'Masonry bits', because: 'Brick or concrete', applies: (l) => wall(l) !== undefined && MASONRY.has(wall(l)!) },
  { id: 'sleeve-anchors', tool: 'Sleeve anchors', because: 'Brick or concrete', applies: (l) => wall(l) !== undefined && MASONRY.has(wall(l)!) },
  { id: 'tile-bit', tool: 'Tile bit', because: 'Tile wall', applies: (l) => wall(l) === 'tile' },
  { id: 'power-kit', tool: 'Listed in-wall power kit', because: 'Customer chose in-wall cables', applies: inWallPower },
  { id: 'drywall-saw', tool: 'Drywall saw', because: 'Cutting the in-wall opening', applies: inWallPower },
  { id: 'fish-rods', tool: 'Fish rods', because: 'Pulling cables inside the wall', applies: inWallPower },
  { id: 'helper', tool: 'A second person', because: 'TV of 75 in or more, or a full-motion arm', applies: bigJob },
];

export interface ToolItem {
  id: string;
  tool: string;
  because: string;
}

export function toolsFor(list: Checklist): ToolItem[] {
  return TOOL_RULES.filter((r) => r.always || r.applies?.(list)).map(({ id, tool, because }) => ({ id, tool, because }));
}

export interface RoadmapStep {
  n: number;
  title: string;
  /** False when the step does not apply to this job; it stays in the list so the order is always the same eight steps. */
  applies: boolean;
}

const ROADMAP: ReadonlyArray<{ title: string; applies?(list: Checklist): boolean }> = [
  { title: 'Confirm the spot and height with the customer' },
  { title: 'Scan for studs, wires and pipes' },
  { title: 'Mark the bracket and check level' },
  { title: 'Cut and fit the in-wall power kit', applies: inWallPower },
  { title: 'Drill pilot holes and set anchors' },
  { title: 'Mount the bracket and test the load' },
  { title: 'Hang the TV and route the cables' },
  { title: 'Test inputs, clean up and take completion photos' },
];

export function roadmapFor(list: Checklist): RoadmapStep[] {
  return ROADMAP.map((step, i) => ({ n: i + 1, title: step.title, applies: step.applies ? step.applies(list) : true }));
}

export type WallSource = 'customer' | 'model' | 'none';

export interface WallLikely {
  material: WallMaterial | 'unknown';
  /** 0 to 1. A customer's answer counts as 0.9; "not sure" falls back to the model's own confidence, capped at 0.7. */
  confidence: number;
  source: WallSource;
  evidence: string[];
  advisory: true;
}

export const CUSTOMER_WALL_CONFIDENCE = 0.9;
export const MODEL_WALL_CONFIDENCE_CAP = 0.7;

export function normalizeMaterial(text: string): WallMaterial | null {
  const t = text.toLowerCase();
  if (/plaster/.test(t)) return 'plaster';
  if (/brick|masonry/.test(t)) return 'brick';
  if (/concrete/.test(t)) return 'concrete';
  if (/tile/.test(t)) return 'tile';
  if (/drywall|gypsum|sheetrock/.test(t)) return 'drywall';
  if (/metal/.test(t)) return 'metal-stud';
  return null;
}

/** Customer answers win. When the customer is unsure, the model's guess is shown with its confidence capped. */
export function likelyWall(list: Checklist, summary: MediaSummary | null): WallLikely {
  const guess = summary ? { material: normalizeMaterial(summary.wallGuess.material), confidence: summary.wallGuess.confidence, evidence: summary.wallGuess.evidence } : null;
  const answered = list.wallMaterial && list.wallMaterial !== 'unsure' ? list.wallMaterial : null;
  if (answered) {
    const evidence = ['Customer answered the wall question.'];
    if (guess?.material && guess.material !== answered) evidence.push(`The photo summary guessed ${guess.material} instead: ${guess.evidence}`);
    else if (guess?.material) evidence.push(`The photo summary agrees: ${guess.evidence}`);
    return { material: answered, confidence: CUSTOMER_WALL_CONFIDENCE, source: 'customer', evidence, advisory: true };
  }
  if (guess?.material) {
    return { material: guess.material, confidence: Math.min(MODEL_WALL_CONFIDENCE_CAP, Math.max(0, guess.confidence)), source: 'model', evidence: ['Customer was not sure.', guess.evidence], advisory: true };
  }
  return { material: 'unknown', confidence: 0, source: 'none', evidence: ['Customer was not sure and the photos did not settle it.'], advisory: true };
}

/** The VESA pattern the summary read from a label photo, such as "VESA 400x300". */
export function labelVesaFrom(summary: MediaSummary | null): { width: number; height: number } | undefined {
  for (const reading of summary?.labelReadings ?? []) {
    const m = /vesa\D{0,3}(\d{2,3})\s*[x×]\s*(\d{2,3})/i.exec(reading);
    if (m) return { width: Number(m[1]), height: Number(m[2]) };
  }
  return undefined;
}
