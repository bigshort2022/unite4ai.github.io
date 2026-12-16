export {}; // makes this file a module so top-level await type-checks
const el = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const days = el('#days');
DAYS.forEach((name, weekday) => {
  const row = document.createElement('label');
  row.className = 'inline';
  row.innerHTML = `<input type="checkbox" data-day="${weekday}" /> ${name} <input type="time" data-start="${weekday}" value="09:00" /> to <input type="time" data-end="${weekday}" value="17:00" />`;
  days.append(row);
});

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<{ ok: boolean; data: T & { error?: string } }> {
  const res = await fetch(`/api/mario/${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { ok: res.ok, data: await res.json() };
}

async function showStatus(): Promise<void> {
  const res = await api<{ connected: boolean; detailsSubmitted: boolean; payoutsEnabled: boolean; bookingOpen: boolean }>('account');
  if (!res.ok) {
    el('#account-status').textContent = res.data.error ?? 'Sign in as Mario first.';
    return;
  }
  const s = res.data;
  el('#account-status').textContent = s.bookingOpen ? 'Payouts are on. Customers can book you.' : s.connected ? (s.detailsSubmitted ? 'Stripe is reviewing your details. Booking stays hidden.' : 'Finish the Stripe pages. Booking stays hidden.') : 'No payout account yet. Booking stays hidden.';
  el('#sandbox-complete').hidden = !s.connected || s.bookingOpen;
}

el('#onboard').addEventListener('click', async () => {
  const res = await api<{ url: string }>('onboarding', 'POST');
  if (res.ok) location.href = res.data.url;
  else el('#account-status').textContent = res.data.error ?? 'Could not start onboarding.';
});

el('#sandbox-complete').addEventListener('click', async () => {
  await api('sandbox-complete', 'POST');
  await showStatus();
});

el<HTMLFormElement>('#availability').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = el<HTMLFormElement>('#availability');
  const windows = DAYS.flatMap((_, weekday) =>
    form.querySelector<HTMLInputElement>(`[data-day="${weekday}"]`)!.checked
      ? [{ weekday, start: form.querySelector<HTMLInputElement>(`[data-start="${weekday}"]`)!.value, end: form.querySelector<HTMLInputElement>(`[data-end="${weekday}"]`)!.value }]
      : [],
  );
  const blockedDates = (form.elements.namedItem('blocked') as HTMLTextAreaElement).value.split('\n').map((d) => d.trim()).filter(Boolean);
  const serviceZips = (form.elements.namedItem('zips') as HTMLInputElement).value.split(',').map((z) => z.trim()).filter(Boolean);
  const res = await api('availability', 'PUT', { windows, blockedDates, serviceZips });
  el('#availability-note').textContent = res.ok ? 'Saved.' : (res.data.error ?? 'Could not save.');
});

/** Show what is saved so one more save changes one thing instead of erasing the rest. */
async function prefill(): Promise<void> {
  const res = await api<{ windows: { weekday: number; start: string; end: string }[]; blockedDates: string[]; serviceZips: string[] }>('availability');
  if (!res.ok) return;
  const form = el<HTMLFormElement>('#availability');
  for (const w of res.data.windows) {
    form.querySelector<HTMLInputElement>(`[data-day="${w.weekday}"]`)!.checked = true;
    form.querySelector<HTMLInputElement>(`[data-start="${w.weekday}"]`)!.value = w.start;
    form.querySelector<HTMLInputElement>(`[data-end="${w.weekday}"]`)!.value = w.end;
  }
  (form.elements.namedItem('blocked') as HTMLTextAreaElement).value = res.data.blockedDates.join('\n');
  (form.elements.namedItem('zips') as HTMLInputElement).value = res.data.serviceZips.join(', ');
}

await prefill();
await showStatus();
