export interface JobView {
  id: string;
  checklist: Record<string, any>;
  media: Array<{ id: string; kind: string; label: string | null; url: string }>;
  gate: { locked: boolean; missing: Array<{ id: string; label: string }> };
  flags: Array<{ id: string; text: string }>;
  advisory: { wallGuess: { material: string; confidence: number }; note: string } | null;
}

export async function loadJob(jobId: string): Promise<JobView> {
  const res = await fetch(`/api/jobs/${jobId}`);
  if (!res.ok) throw new Error(res.status === 401 ? 'Sign in first.' : 'Job not found.');
  return res.json();
}

export async function saveChecklist(jobId: string, checklist: unknown): Promise<JobView> {
  const res = await fetch(`/api/jobs/${jobId}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(checklist) });
  if (!res.ok) throw new Error('Could not save.');
  return res.json();
}

/** Renders the gate and flags beside every page, so booking state is visible wherever the person is. */
export function renderStatus(root: HTMLElement, job: JobView): void {
  const missing = job.gate.missing.map((m) => `<li>${escapeHtml(m.label)}</li>`).join('');
  const flags = job.flags.map((f) => `<li>${escapeHtml(f.text)}</li>`).join('');
  root.innerHTML = `
    <p data-testid="gate" data-locked="${job.gate.locked}">${job.gate.locked ? `Booking locked: ${job.gate.missing.length} item(s) left.` : 'All required items done. Booking can open.'}</p>
    ${missing ? `<ul data-testid="missing">${missing}</ul>` : ''}
    ${flags ? `<p>Flagged for Mario to confirm:</p><ul data-testid="flags">${flags}</ul>` : ''}`;
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
