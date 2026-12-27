import type { Placement } from './geometry.ts';

/** Required-before-booking checklist. Spec: docs/spec.md, "Required before booking". */

export const WALL_MATERIALS = ['drywall', 'plaster', 'brick', 'concrete', 'tile', 'metal-stud', 'unsure'] as const;
export type WallMaterial = (typeof WALL_MATERIALS)[number];
export const MOUNT_TYPES = ['fixed', 'tilt', 'full-motion'] as const;
export type MountType = (typeof MOUNT_TYPES)[number];
export const CABLE_PLANS = ['exposed', 'raceway', 'in-wall-kit'] as const;
export type CablePlan = (typeof CABLE_PLANS)[number];
export const PHOTO_KINDS = ['wall', 'room', 'outlet', 'tv-label', 'mount-box'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

/** Sandbox service area (placeholder ZIPs); the real list is Mario's, set at go-live. */
export const SANDBOX_SERVICE_ZIPS: readonly string[] = ['94110', '94103', '94107', '94114'];

export interface Checklist {
  tv?: { diagonalIn?: number; weightLb?: number; vesa?: { width: number; height: number }; aspect?: readonly [number, number] };
  mount?: { type?: MountType; ratingLb?: number; marioBrings?: boolean; weightLb?: number };
  cablePlan?: CablePlan;
  wallMaterial?: WallMaterial;
  aboveFireplace?: boolean;
  placement?: Placement;
  wallScale?: number;
  /** Pixel row of the floor line in the wall photo; unset means the bottom edge of the photo. */
  floorY?: number;
  address?: { street?: string; zip?: string };
  accessNotes?: string;
  phone?: string;
  consents?: { drill?: boolean; estimate?: boolean; policy?: boolean };
  outletOrSwitchInBay?: boolean | 'unsure';
  roomKind?: 'living' | 'kitchen' | 'bath' | 'exterior';
}

export type RequiredId =
  | 'tv-specs'
  | 'mount'
  | 'wall-photo'
  | 'room-photo'
  | 'outlet-photo'
  | 'cable-plan'
  | 'wall-material'
  | 'fireplace'
  | 'placement'
  | 'address'
  | 'access-notes'
  | 'phone'
  | 'consents';

export interface RequiredItem {
  id: RequiredId;
  label: string;
  done: boolean;
}

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const filled = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0;

/** `photos` is the set of kinds uploaded so far. */
export function requiredItems(list: Checklist, photos: ReadonlySet<PhotoKind>, serviceZips: readonly string[] = SANDBOX_SERVICE_ZIPS): RequiredItem[] {
  const tv = list.tv;
  const vesaKnown = Boolean(tv?.vesa && positive(tv.vesa.width) && positive(tv.vesa.height));
  const tvSpecs = positive(tv?.diagonalIn) && positive(tv?.weightLb) && (vesaKnown || photos.has('tv-label'));
  const mount = list.mount;
  const mountDone = mount?.marioBrings === true || (mount?.type !== undefined && (MOUNT_TYPES as readonly string[]).includes(mount.type) && positive(mount.ratingLb));
  const consents = list.consents;
  const items: Array<[RequiredId, string, boolean]> = [
    ['tv-specs', 'TV size, weight and VESA (or a readable label photo)', tvSpecs],
    ['mount', 'Mount type and rating, or "Mario brings one"', mountDone],
    ['wall-photo', 'Straight-on wall photo with a letter sheet', photos.has('wall')],
    ['room-photo', 'Wide room photo', photos.has('room')],
    ['outlet-photo', 'Outlet photo', photos.has('outlet')],
    ['cable-plan', 'Cable plan (exposed, raceway or in-wall kit)', list.cablePlan !== undefined && (CABLE_PLANS as readonly string[]).includes(list.cablePlan)],
    ['wall-material', 'Wall material ("not sure" is allowed)', list.wallMaterial !== undefined && (WALL_MATERIALS as readonly string[]).includes(list.wallMaterial)],
    ['fireplace', 'Above a fireplace: yes or no', typeof list.aboveFireplace === 'boolean'],
    // A placement drawn for another TV size no longer describes the job.
    ['placement', 'TV placed in the preview', list.placement !== undefined && positive(list.wallScale) && list.placement.diagonalIn === tv?.diagonalIn],
    ['address', 'Address inside the service area', filled(list.address?.street) && serviceZips.includes(list.address?.zip ?? '')],
    ['access-notes', 'Access notes', filled(list.accessNotes)],
    ['phone', 'Phone number', /^\+?[\d\s().-]{10,}$/.test(list.phone ?? '') && (list.phone ?? '').replace(/\D/g, '').length >= 10],
    ['consents', 'Consents: may drill, estimate, policy', consents?.drill === true && consents?.estimate === true && consents?.policy === true],
  ];
  return items.map(([id, label, done]) => ({ id, label, done }));
}

export interface Gate {
  locked: boolean;
  missing: RequiredItem[];
}

/** Booking stays locked until every required item is done. */
export function bookingGate(list: Checklist, photos: ReadonlySet<PhotoKind>, serviceZips?: readonly string[]): Gate {
  const missing = requiredItems(list, photos, serviceZips).filter((i) => !i.done);
  return { locked: missing.length > 0, missing };
}
