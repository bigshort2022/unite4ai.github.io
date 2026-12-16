import { HORIZON_DAYS, MIN_LEAD_HOURS, SLOT_STEP_MINUTES } from './config.ts';

/** Slot generation from Mario's weekly windows. Pure: the database supplies windows, blocked dates and busy intervals. */

export interface Window {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface Interval {
  start: Date;
  end: Date;
}

export interface SlotRequest {
  windows: readonly Window[];
  /** Local dates (YYYY-MM-DD) Mario is away. */
  blockedDates: readonly string[];
  serviceZips: readonly string[];
  zip: string;
  durationMinutes: number;
  timezone: string;
  now: Date;
  busy: readonly Interval[];
}

function offsetMs(at: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(at));
  const v = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second')) - Math.floor(at / 1000) * 1000;
}

/** The instant a wall clock reads `minute` minutes after midnight on local `day` in `timezone`. */
export function zonedInstant(day: string, minute: number, timezone: string): Date {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const naive = Date.UTC(y, m - 1, d, 0, minute);
  // The offset at the guess can differ from the offset at the answer across a clock change, so settle once more.
  const first = naive - offsetMs(naive, timezone);
  return new Date(naive - offsetMs(first, timezone));
}

export function localDay(at: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();

/** Windows are arrival windows: a slot's start must fall inside one, and the job may run past its end. Slots are `durationMinutes` long, start on a 30-minute grid and never overlap `busy`. Outside the ZIP list there are none. */
export function generateSlots(req: SlotRequest): Interval[] {
  if (!req.serviceZips.includes(req.zip)) return [];
  const length = Math.ceil(req.durationMinutes / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
  const earliest = req.now.getTime() + MIN_LEAD_HOURS * 3_600_000;
  const blocked = new Set(req.blockedDates);
  const out: Interval[] = [];
  let day = localDay(req.now, req.timezone);
  for (let i = 0; i <= HORIZON_DAYS; i++, day = nextDay(day)) {
    if (blocked.has(day)) continue;
    for (const w of req.windows.filter((x) => x.weekday === weekdayOf(day))) {
      for (let start = w.startMinute; start < w.endMinute; start += SLOT_STEP_MINUTES) {
        const startsAt = zonedInstant(day, start, req.timezone);
        const endsAt = new Date(startsAt.getTime() + length * 60_000);
        if (startsAt.getTime() < earliest) continue;
        if (req.busy.some((b) => b.start < endsAt && startsAt < b.end)) continue;
        out.push({ start: startsAt, end: endsAt });
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
