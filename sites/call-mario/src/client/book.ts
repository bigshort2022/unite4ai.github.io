import { escapeHtml } from './api.ts';

const root = document.querySelector<HTMLElement>('[data-job]')!;
const jobId = root.dataset.job!;
const el = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

interface Slot {
  startsAt: string;
  endsAt: string;
}
interface Listing {
  open: boolean;
  durationMinutes: number;
  quote: { lines: Array<{ label: string; cents: number }>; totalCents: number; placeholder: boolean } | null;
  slots: Slot[];
}
interface Booking {
  state: string;
  windowStart: string | null;
  canReschedule: boolean;
  payment: { state: string } | null;
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<{ ok: boolean; data: T & { error?: string } }> {
  const res = await fetch(`/api/jobs/${jobId}/${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { ok: res.ok, data: await res.json() };
}

let hold: { slotId: string; startsAt: string; expiresAt: string } | undefined;
let rescheduling = false;
let timer: ReturnType<typeof setInterval> | undefined;

function renderQuote(listing: Listing): void {
  const q = listing.quote;
  el('#quote').innerHTML = q
    ? `<ul>${q.lines.map((l) => `<li>${escapeHtml(l.label)}: ${money(l.cents)}</li>`).join('')}</ul><p><strong>Total ${money(q.totalCents)}</strong>${q.placeholder ? ' (sandbox price)' : ''}. Mario needs about ${(listing.durationMinutes / 60).toFixed(1)} hours: an advisory estimate.</p>`
    : '<p>Enter the TV size on the checklist to see the price.</p>';
}

function renderSlots(listing: Listing): void {
  const note = el('#pick-note');
  const box = el('#slots');
  box.textContent = '';
  if (!listing.open) {
    note.textContent = 'Booking is not open yet.';
    return;
  }
  note.textContent = listing.slots.length ? '' : 'No times are open in your area right now.';
  const byDay = new Map<string, Slot[]>();
  for (const slot of listing.slots) {
    const day = new Date(slot.startsAt).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    byDay.set(day, [...(byDay.get(day) ?? []), slot]);
  }
  for (const [day, slots] of byDay) {
    const heading = document.createElement('h3');
    heading.textContent = day;
    box.append(heading);
    for (const slot of slots) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = new Date(slot.startsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      button.addEventListener('click', () => choose(slot));
      box.append(button, ' ');
    }
  }
}

async function choose(slot: Slot): Promise<void> {
  const res = await call<{ slotId: string; startsAt: string; expiresAt: string }>('hold', 'POST', { startsAt: slot.startsAt });
  if (!res.ok) {
    el('#pick-note').textContent = res.data.error ?? 'That time is not available.';
    await refresh();
    return;
  }
  hold = res.data;
  el('#chosen').textContent = `${when(hold.startsAt)}, held for you for 15 minutes.`;
  el('#checkout-error').textContent = '';
  el('#checkout').hidden = false;
  el('#card-label').hidden = rescheduling;
  el('#confirm').textContent = rescheduling ? 'Move my booking here' : 'Hold my card and ask Mario';
  clearInterval(timer);
  timer = setInterval(tick, 1000);
  tick();
}

function tick(): void {
  if (!hold) return;
  const left = Math.max(0, Math.floor((new Date(hold.expiresAt).getTime() - Date.now()) / 1000));
  el('#countdown').textContent = left > 0 ? `Time left on the hold: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'The hold ended. Pick a time again.';
  el<HTMLButtonElement>('#confirm').disabled = confirming || left === 0;
  if (left === 0) clearInterval(timer);
}

// The countdown redraws the button every second, so the guard is a flag it honours, not the button's own disabled state.
let confirming = false;

el('#confirm').addEventListener('click', async () => {
  if (!hold || confirming) return;
  confirming = true;
  el<HTMLButtonElement>('#confirm').disabled = true;
  const error = el('#checkout-error');
  error.textContent = '';
  try {
    const res = rescheduling
      ? await call('reschedule', 'POST', { slotId: hold.slotId })
      : await call('book', 'POST', { slotId: hold.slotId, paymentMethod: el<HTMLSelectElement>('#card').value });
    if (!res.ok) {
      error.textContent = res.data.error ?? 'Could not book.';
      return;
    }
    rescheduling = false;
    hold = undefined;
    clearInterval(timer);
    await refresh();
  } catch {
    error.textContent = 'Could not reach the server. Check your connection and try again.';
  } finally {
    confirming = false;
    tick();
  }
});

el('#pay-now').addEventListener('click', async () => {
  const button = el<HTMLButtonElement>('#pay-now');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const res = await call('pay', 'POST', { paymentMethod: el<HTMLSelectElement>('#pay-card').value });
    el('#pay-error').textContent = res.ok ? '' : (res.data.error ?? 'Could not take payment.');
    if (res.ok) await refresh();
  } catch {
    el('#pay-error').textContent = 'Could not reach the server. Check your connection and try again.';
  } finally {
    button.disabled = false;
  }
});

el('#reschedule').addEventListener('click', async () => {
  rescheduling = true;
  await refresh();
});

el('#cancel').addEventListener('click', async () => {
  const res = await call('cancel', 'POST');
  el('#booked-error').textContent = res.ok ? '' : (res.data.error ?? 'Could not cancel.');
  if (res.ok) await refresh();
});

const TITLES: Record<string, string> = {
  held: 'Waiting for Mario to accept',
  accepted: 'Mario accepted',
  payment_needed: 'Payment needed',
  declined: 'Mario could not take this job',
  expired: 'Mario did not answer in time',
  cancelled: 'Cancelled',
  completed: 'Done',
};

async function refresh(): Promise<void> {
  const [listing, booking] = await Promise.all([call<Listing>('slots'), call<Booking>('booking')]);
  if (!listing.ok || !booking.ok) {
    el('#pick-note').textContent = listing.data.error ?? 'Sign in first.';
    return;
  }
  renderQuote(listing.data);
  const state = booking.data.state;
  const live = ['held', 'accepted', 'payment_needed'].includes(state);
  el('#pick').hidden = live && !rescheduling;
  el('#checkout').hidden = !hold;
  el('#pay').hidden = state !== 'payment_needed';
  el('#booked').hidden = !(live || state in TITLES);
  el('#booked-title').textContent = TITLES[state] ?? '';
  const windowText = booking.data.windowStart ? `Window: ${when(booking.data.windowStart)}. ` : '';
  const paid = booking.data.payment ? `Payment: ${booking.data.payment.state}.` : '';
  el('#booked-detail').textContent = `${windowText}${paid}`;
  el('#reschedule').hidden = !(live && booking.data.canReschedule && state !== 'payment_needed');
  el('#cancel').hidden = !live;
  if (!live || rescheduling) renderSlots(listing.data);
}

await refresh();
