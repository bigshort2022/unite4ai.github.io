import { escapeHtml } from './api.ts';

const status = document.querySelector<HTMLElement>('#inbox-status')!;
const list = document.querySelector<HTMLElement>('#jobs')!;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'no time yet');
const LABELS: Record<string, string> = { held: 'Waiting for your answer', accepted: 'Accepted', payment_needed: 'Customer payment needed', completed: 'Completed', declined: 'Declined', expired: 'Expired', cancelled: 'Cancelled' };

const res = await fetch('/api/mario/jobs');
if (!res.ok) {
  status.innerHTML = 'Sign in as Mario first: <a href="/signin?role=mario&next=/mario/inbox">sign in</a>.';
} else {
  const { jobs } = (await res.json()) as { jobs: Array<{ id: string; state: string; windowStart: string | null; zip: string | null; difficulty: number | null; needsAnswer: boolean }> };
  status.textContent = jobs.length === 0 ? 'No jobs yet.' : `${jobs.filter((j) => j.needsAnswer).length} waiting for your answer.`;
  list.innerHTML = jobs
    .map((j) => `<li data-job="${escapeHtml(j.id)}" data-state="${escapeHtml(j.state)}"><a href="/mario/job/${encodeURIComponent(j.id)}"><strong>${escapeHtml(when(j.windowStart))}</strong></a><br />ZIP ${escapeHtml(j.zip ?? '')} · difficulty ${j.difficulty ?? '?'} of 5 (estimate) · ${escapeHtml(LABELS[j.state] ?? j.state)}</li>`)
    .join('');
}
