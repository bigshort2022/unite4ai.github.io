import { CABLE_PLANS, MOUNT_TYPES, WALL_MATERIALS, type Checklist } from './checklist.ts';

/** Keeps only known checklist fields with the right types; anything else a client sends is dropped. */

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown, max = 500): string | undefined => (typeof v === 'string' ? v.slice(0, max) : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : undefined);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const pair = (v: unknown): { width: number; height: number } | undefined => {
  const o = obj(v);
  const width = num(o.width);
  const height = num(o.height);
  return width !== undefined && height !== undefined ? { width, height } : undefined;
};
const drop = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export function sanitizeChecklist(input: unknown): Checklist {
  const i = obj(input);
  const tv = obj(i.tv);
  const mount = obj(i.mount);
  const address = obj(i.address);
  const consents = obj(i.consents);
  const placement = obj(i.placement);
  const aspect = Array.isArray(tv.aspect) && tv.aspect.length === 2 && tv.aspect.every((n) => typeof n === 'number' && n > 0) ? ([tv.aspect[0], tv.aspect[1]] as const) : undefined;
  const hasPlacement = [placement.centerX, placement.centerY, placement.diagonalIn].every((n) => num(n) !== undefined);
  return drop({
    tv: drop({ diagonalIn: num(tv.diagonalIn), weightLb: num(tv.weightLb), vesa: pair(tv.vesa), aspect }),
    mount: drop({ type: oneOf(mount.type, MOUNT_TYPES), ratingLb: num(mount.ratingLb), marioBrings: bool(mount.marioBrings), weightLb: num(mount.weightLb) }),
    cablePlan: oneOf(i.cablePlan, CABLE_PLANS),
    wallMaterial: oneOf(i.wallMaterial, WALL_MATERIALS),
    aboveFireplace: bool(i.aboveFireplace),
    placement: hasPlacement
      ? { centerX: placement.centerX as number, centerY: placement.centerY as number, diagonalIn: placement.diagonalIn as number, aspect: aspect ?? ([16, 9] as const) }
      : undefined,
    wallScale: num(i.wallScale),
    floorY: num(i.floorY),
    address: drop({ street: str(address.street, 200), zip: str(address.zip, 10) }),
    accessNotes: str(i.accessNotes, 1000),
    phone: str(i.phone, 30),
    consents: drop({ drill: bool(consents.drill), estimate: bool(consents.estimate), policy: bool(consents.policy) }),
    outletOrSwitchInBay: i.outletOrSwitchInBay === 'unsure' ? ('unsure' as const) : bool(i.outletOrSwitchInBay),
    roomKind: oneOf(i.roomKind, ['living', 'kitchen', 'bath', 'exterior'] as const),
  });
}
