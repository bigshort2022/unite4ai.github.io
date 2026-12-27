import type { Checklist } from '../capture/checklist.ts';
import { PRICE_LIST } from './config.ts';

export interface QuoteLine {
  label: string;
  cents: number;
}

export interface Quote {
  lines: QuoteLine[];
  totalCents: number;
  /** True while the prices are sandbox numbers. */
  placeholder: boolean;
}

/** Fixed price by TV size plus add-ons. Spec: docs/spec.md, "Prices". Returns null until the TV size is known. */
export function quoteFor(list: Checklist): Quote | null {
  const diagonal = list.tv?.diagonalIn;
  if (typeof diagonal !== 'number' || !(diagonal > 0)) return null;
  const band = PRICE_LIST.bySize.find((b) => diagonal <= b.maxInches)!;
  const lines: QuoteLine[] = [{ label: band.label, cents: band.cents }];
  const add = (on: boolean, key: keyof typeof PRICE_LIST.addOns) => {
    if (on) lines.push({ label: PRICE_LIST.addOns[key].label, cents: PRICE_LIST.addOns[key].cents });
  };
  const wall = list.wallMaterial;
  add(wall === 'brick' || wall === 'concrete' || wall === 'tile', 'masonry');
  add(list.aboveFireplace === true, 'fireplace');
  add(list.cablePlan === 'in-wall-kit', 'inWallPower');
  add(list.mount?.marioBrings === true, 'marioMount');
  return { lines, totalCents: lines.reduce((sum, l) => sum + l.cents, 0), placeholder: PRICE_LIST.placeholder };
}
