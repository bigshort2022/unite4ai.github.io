import type { Checklist, WallMaterial } from './checklist.ts';

/** Items Mario must tick before accepting. Spec: docs/spec.md, "Flags Mario must tick before accepting". */

export const FLAG_IDS = [
  'wall-unknown',
  'wall-hard',
  'wall-disagreement',
  'heavy-load',
  'full-motion-large',
  'mount-underrated',
  'outlet-in-bay',
  'outlet-unsure',
  'wet-or-exterior',
  'fireplace',
  'vesa-mismatch',
] as const;
export type FlagId = (typeof FLAG_IDS)[number];

export interface Flag {
  id: FlagId;
  text: string;
}

/** Heavy wall materials: plaster, masonry and tile. The spec lists these three; metal studs only add difficulty. */
const HARD_WALLS: ReadonlySet<WallMaterial> = new Set(['plaster', 'brick', 'concrete', 'tile']);

export interface ModelWallGuess {
  material: string;
  confidence: number;
}

const FLAG_TEXT: Record<FlagId, string> = {
  'wall-unknown': 'Wall material unknown: confirm on site.',
  'wall-hard': 'Plaster, masonry or tile wall: special bits and anchors.',
  'wall-disagreement': 'The photo summary and the customer disagree on the wall material.',
  'heavy-load': 'TV plus mount weighs over 80 lb.',
  'full-motion-large': 'Full-motion arm with a TV of 65 in or more.',
  'mount-underrated': 'Mount rating is under 1.5 x the TV weight.',
  'outlet-in-bay': 'Outlet or switch in the mounting bay.',
  'outlet-unsure': 'Customer is not sure whether an outlet or switch sits in the mounting spot.',
  'wet-or-exterior': 'Kitchen, bath or exterior wall.',
  fireplace: 'Above a fireplace: heat, gas and masonry.',
  'vesa-mismatch': 'The VESA read from the label differs from the one entered.',
};

function normalizeMaterial(text: string): WallMaterial | null {
  const t = text.toLowerCase();
  if (/plaster/.test(t)) return 'plaster';
  if (/brick|masonry/.test(t)) return 'brick';
  if (/concrete/.test(t)) return 'concrete';
  if (/tile/.test(t)) return 'tile';
  if (/drywall|gypsum|sheetrock/.test(t)) return 'drywall';
  if (/metal/.test(t)) return 'metal-stud';
  return null;
}

/** Customer answers win; a model guess that disagrees only adds a flag. */
export function computeFlags(list: Checklist, input: { wallGuess?: ModelWallGuess; labelVesa?: { width: number; height: number } } = {}): Flag[] {
  const ids = new Set<FlagId>();
  const wall = list.wallMaterial;
  if (wall === 'unsure' || wall === undefined) ids.add('wall-unknown');
  if (wall && HARD_WALLS.has(wall)) ids.add('wall-hard');
  if (wall && wall !== 'unsure' && input.wallGuess) {
    const guessed = normalizeMaterial(input.wallGuess.material);
    // Plaster and drywall differ in drilling; masonry kinds are one family for this check.
    const same = (a: WallMaterial, b: WallMaterial) => a === b || (['brick', 'concrete'] as const).every((m) => [a, b].includes(m));
    if (guessed && !same(guessed, wall)) ids.add('wall-disagreement');
  }
  const tvWeight = list.tv?.weightLb ?? 0;
  const mount = list.mount;
  if (tvWeight + (mount?.weightLb ?? 0) > 80) ids.add('heavy-load');
  if (mount?.type === 'full-motion' && (list.tv?.diagonalIn ?? 0) >= 65) ids.add('full-motion-large');
  if (mount?.marioBrings !== true && mount?.ratingLb !== undefined && tvWeight > 0 && mount.ratingLb < 1.5 * tvWeight) ids.add('mount-underrated');
  if (list.outletOrSwitchInBay === true) ids.add('outlet-in-bay');
  if (list.outletOrSwitchInBay === 'unsure') ids.add('outlet-unsure');
  if (list.roomKind === 'kitchen' || list.roomKind === 'bath' || list.roomKind === 'exterior') ids.add('wet-or-exterior');
  if (list.aboveFireplace === true) ids.add('fireplace');
  const entered = list.tv?.vesa;
  const label = input.labelVesa;
  if (entered && label && (entered.width !== label.width || entered.height !== label.height)) ids.add('vesa-mismatch');
  return FLAG_IDS.filter((id) => ids.has(id)).map((id) => ({ id, text: FLAG_TEXT[id] }));
}
