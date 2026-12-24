import { escapeHtml } from './api.ts';
import { reencode } from './reencode.ts';

const root = document.querySelector<HTMLElement>('[data-job]')!;
const jobId = root.dataset.job!;
const el = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

interface Brief {
  id: string;
  state: string;
  advisory: string;
  window: { start: string | null; end: string | null; timezone: string };
  acceptBy: string | null;
  address: { street: string | null; zip: string | null };
  accessNotes: string;
  customerPhone: string;
  payment: { state: string | null; amountCents: number | null; flags: string[] };
  customerAnswers: Record<string, any>;
  media: Array<{ id: string; kind: string; label: string | null; url: string }>;
  summary: { status: string; summary?: string; outlets?: string[]; obstacles?: string[]; labelReadings?: string[] };
  wall: { material: string; confidence: number; source: string; evidence: string[] };
  tools: Array<{ id: string; tool: string; because: string }>;
  difficulty: { score: number; durationMinutes: number; reasons: Array<{ reason: string; points: number }> };
  flags: Array<{ id: string; text: string; ticked: boolean }>;
  roadmap: Array<{ n: number; title: string; applies: boolean }>;
  canAccept: boolean;
  completionPhotos: number;
}

const money = (cents: number | null) => (cents === null ? 'unknown' : `$${(cents / 100).toFixed(2)}`);
const when = (b: Brief) => {
  if (!b.window.start || !b.window.end) return 'No time set';
  const day = new Intl.DateTimeFormat('en-US', { timeZone: b.window.timezone, weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(b.window.start));
  const time = new Intl.DateTimeFormat('en-US', { timeZone: b.window.timezone, hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time.format(new Date(b.window.start))} to ${time.format(new Date(b.window.end))}`;
};
const PAYMENT: Record<string, string> = {
  held: 'Card held, not charged yet',
  captured: 'Charged; you are paid when you mark the job complete',
  released: 'Released, nothing charged',
  paid_out: 'Paid out to you',
  refunded: 'Refunded to the customer',
  failed: 'Card could not be charged',
};

async function post(path: string, body?: unknown) {
  const res = await fetch(`/api/mario/jobs/${encodeURIComponent(jobId)}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { ok: res.ok, data: (await res.json()) as Record<string, any> };
}

function paint(b: Brief): void {
  el('#advisory em').textContent = b.advisory;
  el('#when').innerHTML = `<p data-testid="window"><strong>${escapeHtml(when(b))}</strong></p>
    <p data-testid="address">${escapeHtml(b.address.street ?? '')}, ZIP ${escapeHtml(b.address.zip ?? '')}</p>
    <p>Access: ${escapeHtml(b.accessNotes || 'none given')}</p><p>Customer phone: ${escapeHtml(b.customerPhone)}</p>
    ${b.state === 'held' && b.acceptBy ? `<p>Answer by ${escapeHtml(new Date(b.acceptBy).toLocaleString())} or the job is released.</p>` : ''}`;
  el('#payment').innerHTML = `<p data-testid="payment" data-state="${escapeHtml(b.payment.state ?? '')}">${escapeHtml(money(b.payment.amountCents))}: ${escapeHtml(PAYMENT[b.payment.state ?? ''] ?? 'No payment yet')}</p>${b.payment.flags.length ? `<p role="alert">Needs attention: ${escapeHtml(b.payment.flags.join(', '))}</p>` : ''}`;
  const a = b.customerAnswers;
  el('#answers').innerHTML = `<ul data-testid="answers">
    <li>TV: ${a.tv?.diagonalIn ?? '?'} in, ${a.tv?.weightLb ?? '?'} lb${a.tv?.vesa ? `, VESA ${a.tv.vesa.width}x${a.tv.vesa.height}` : ''}</li>
    <li>Mount: ${a.mount?.marioBrings ? 'Mario brings one' : `${escapeHtml(String(a.mount?.type ?? '?'))}, rated ${a.mount?.ratingLb ?? '?'} lb`}</li>
    <li>Cables: ${escapeHtml(String(a.cablePlan ?? '?'))}</li><li>Wall (customer): ${escapeHtml(String(a.wallMaterial ?? '?'))}</li>
    <li>Above a fireplace: ${a.aboveFireplace === true ? 'yes' : a.aboveFireplace === false ? 'no' : '?'}</li></ul>`;
  el('#gallery').innerHTML =
    b.media
      .filter((m) => m.kind !== 'video')
      .map((m) => `<figure><img src="${escapeHtml(m.url)}" alt="${escapeHtml(m.kind === 'completion' ? 'Completion photo' : `Customer photo: ${m.label ?? 'photo'}`)}" width="150" loading="lazy" /></figure>`)
      .join('') + b.media.filter((m) => m.kind === 'video').map((m) => `<video controls preload="none" width="300" src="${escapeHtml(m.url)}"></video>`).join('');
  const s = b.summary;
  el('#summary').innerHTML =
    s.status === 'ok'
      ? `<p data-testid="summary"><strong>Photo summary (advisory):</strong> ${escapeHtml(s.summary ?? '')}</p><ul>${(s.outlets ?? []).map((o) => `<li>Outlet: ${escapeHtml(o)}</li>`).join('')}${(s.obstacles ?? []).map((o) => `<li>Obstacle: ${escapeHtml(o)}</li>`).join('')}${(s.labelReadings ?? []).map((o) => `<li>Label: ${escapeHtml(o)}</li>`).join('')}</ul>`
      : `<p data-testid="summary">The photo summary is not available${s.status === 'failed' ? ' (it failed)' : ' yet'}. Booking and your answer do not depend on it. <button type="button" id="retry-summary">Try again</button></p>`;
  el('#wall').innerHTML = `<p data-testid="wall">Likely ${escapeHtml(b.wall.material)}, confidence ${Math.round(b.wall.confidence * 100)}% (${escapeHtml(b.wall.source === 'customer' ? 'customer answer' : b.wall.source === 'model' ? 'photo summary' : 'no evidence')}).</p><ul>${b.wall.evidence.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`;
  el('#difficulty').innerHTML = `<p data-testid="difficulty"><strong>${b.difficulty.score} of 5</strong>, about ${Math.round(b.difficulty.durationMinutes / 6) / 10} h on site.</p><ul>${b.difficulty.reasons.map((r) => `<li>${escapeHtml(r.reason)} (+${r.points})</li>`).join('')}</ul>`;
  el('#tools').innerHTML = b.tools.map((t) => `<li>${escapeHtml(t.tool)} <small>${escapeHtml(t.because)}</small></li>`).join('');
  el('#flags').innerHTML =
    b.flags.length === 0
      ? '<p>Nothing is flagged.</p>'
      : b.flags.map((f) => `<label class="inline"><input type="checkbox" data-flag="${escapeHtml(f.id)}" ${f.ticked ? 'checked' : ''} ${b.state === 'held' ? '' : 'disabled'} /> ${escapeHtml(f.text)}</label>`).join('');
  el('#roadmap').innerHTML = b.roadmap.map((r) => `<li${r.applies ? '' : ' data-skipped'}>${escapeHtml(r.title)}${r.applies ? '' : ' (skip: not needed on this job)'}</li>`).join('');
  el('#actions').hidden = b.state !== 'held';
  el<HTMLButtonElement>('#accept').disabled = !b.canAccept;
  el('#action-note').textContent = b.canAccept ? '' : b.flags.length ? 'Tick every flagged item to unlock Accept.' : '';
  el('#finish').hidden = b.state !== 'accepted';
  el('#completion-count').textContent = `${b.completionPhotos} completion photo(s) added.`;
  el<HTMLButtonElement>('#complete').disabled = b.completionPhotos === 0;
  el('#brief').dataset.state = b.state;
}

async function load(): Promise<void> {
  const res = await fetch(`/api/mario/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    el('#brief-status').innerHTML = res.status === 401 ? `Sign in as Mario first: <a href="/signin?role=mario&next=${encodeURIComponent(location.pathname)}">sign in</a>.` : 'Job not found.';
    return;
  }
  el('#brief-status').textContent = '';
  el('#brief').hidden = false;
  paint((await res.json()) as Brief);
}

document.addEventListener('change', async (event) => {
  const box = event.target as HTMLInputElement;
  if (box.dataset.flag) {
    await post('ticks', { flag: box.dataset.flag, ticked: box.checked });
    await load();
  } else if (box.id === 'completion-file' && box.files?.[0]) {
    const res = await fetch(`/api/mario/jobs/${encodeURIComponent(jobId)}/completion`, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: await reencode(box.files[0]) });
    el('#finish-note').textContent = res.ok ? '' : ((await res.json()) as { error: string }).error;
    await load();
  }
});

document.addEventListener('click', async (event) => {
  const id = (event.target as HTMLElement).id;
  if (id === 'retry-summary') {
    await post('summary');
    await load();
  } else if (id === 'accept' || id === 'decline') {
    const res = await post(id);
    el('#action-note').textContent = res.ok ? (res.data.state === 'payment_needed' ? 'Accepted, but the card could not be charged. The customer was asked to pay.' : '') : String(res.data.error);
    await load();
  } else if (id === 'complete') {
    const res = await post('complete');
    el('#finish-note').textContent = res.ok ? `Done. ${money(res.data.paidOutCents)} is on its way to your account.` : String(res.data.error);
    await load();
  }
});

await load();
