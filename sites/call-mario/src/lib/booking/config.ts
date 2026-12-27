/** Booking and price configuration. Every number here is a sandbox placeholder; real prices and the late fee are set at go-live. */

export const HOLD_MINUTES = 15;
/** Mario has this long to accept a held booking before it auto-declines. */
export const ACCEPT_HOURS = 24;
/** Customer cancellation is free, and one reschedule is free, until this long before the window. */
export const FREE_CANCEL_HOURS = 48;
export const MAX_FREE_RESCHEDULES = 1;
/** A window must start after the accept deadline plus a margin, so Mario always decides before it begins. */
export const MIN_LEAD_HOURS = 26;
export const HORIZON_DAYS = 28;
export const SLOT_STEP_MINUTES = 30;

export const PRICE_LIST = {
  placeholder: true,
  currency: 'usd',
  /** Fixed price by TV size: the first band whose `maxInches` covers the diagonal. */
  bySize: [
    { maxInches: 43, cents: 9900, label: 'TV up to 43 in' },
    { maxInches: 55, cents: 11900, label: 'TV 44-55 in' },
    { maxInches: 65, cents: 13900, label: 'TV 56-65 in' },
    { maxInches: 75, cents: 16900, label: 'TV 66-75 in' },
    { maxInches: Infinity, cents: 19900, label: 'TV over 75 in' },
  ],
  addOns: {
    masonry: { cents: 5000, label: 'Masonry, brick or tile wall' },
    fireplace: { cents: 7500, label: 'Above a fireplace' },
    inWallPower: { cents: 12500, label: 'In-wall power kit' },
    marioMount: { cents: 4000, label: 'Mount supplied by Mario' },
  },
  /** Kept when a customer cancels inside FREE_CANCEL_HOURS of the window. */
  lateFeeCents: 0,
  /** Share of each job the platform keeps when paying Mario, in basis points. */
  platformFeeBps: 0,
} as const;
