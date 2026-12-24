import { loadJob, renderStatus, type JobView } from './api.ts';
import { reencode } from './reencode.ts';

const root = document.querySelector<HTMLElement>('[data-job]')!;
const jobId = root.dataset.job!;
const status = document.querySelector<HTMLElement>('#status')!;
const MAX_VIDEO_SECONDS = 30;

async function upload(blob: Blob, label: string | null): Promise<void> {
  const tokenRes = await fetch(`/api/jobs/${jobId}/upload-token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contentType: blob.type, bytes: blob.size, label }),
  });
  if (!tokenRes.ok) throw new Error((await tokenRes.json()).error);
  const { token, uploadUrl } = await tokenRes.json();
  const res = await fetch(`${uploadUrl}?token=${encodeURIComponent(token)}`, { method: 'PUT', headers: { 'content-type': blob.type }, body: blob });
  if (!res.ok) throw new Error((await res.json()).error);
}

function videoSeconds(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('video');
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      URL.revokeObjectURL(el.src);
      resolve(el.duration);
    };
    el.onerror = () => reject(new Error('Could not read the video.'));
    el.src = URL.createObjectURL(file);
  });
}

function paint(job: JobView): void {
  renderStatus(status, job);
  for (const slot of document.querySelectorAll<HTMLElement>('[data-slot]')) {
    const kind = slot.dataset.slot!;
    const media = job.media.find((m) => (kind === 'video' ? m.kind === 'video' : m.label === kind));
    const state = slot.querySelector<HTMLElement>('[data-state]')!;
    const thumb = slot.querySelector<HTMLImageElement>('img')!;
    state.textContent = media ? 'Done' : 'Not yet';
    slot.dataset.done = String(Boolean(media));
    if (media && media.kind === 'photo') {
      thumb.src = media.url;
      thumb.hidden = false;
    }
  }
}

async function refresh(): Promise<void> {
  try {
    paint(await loadJob(jobId));
  } catch (e) {
    status.textContent = (e as Error).message;
  }
}

for (const input of document.querySelectorAll<HTMLInputElement>('input[type=file]')) {
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    const slot = input.closest<HTMLElement>('[data-slot]')!;
    const message = slot.querySelector<HTMLElement>('[data-message]')!;
    message.textContent = 'Uploading…';
    try {
      if (slot.dataset.slot === 'video') {
        if ((await videoSeconds(file)) > MAX_VIDEO_SECONDS + 1) throw new Error('Keep the video to 30 seconds.');
        await upload(file, null);
      } else {
        await upload(await reencode(file), slot.dataset.slot!);
      }
      message.textContent = '';
    } catch (e) {
      message.textContent = (e as Error).message;
    }
    input.value = '';
    await refresh();
  });
}

await refresh();
