const form = document.querySelector<HTMLFormElement>('#start')!;
const error = document.querySelector<HTMLElement>('#start-error')!;

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  error.textContent = '';
  const email = new FormData(form).get('email');
  const session = await fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
  if (!session.ok) {
    error.textContent = (await session.json()).error;
    return;
  }
  const job = await fetch('/api/jobs', { method: 'POST' });
  const { id } = await job.json();
  location.href = `/job/${id}`;
});
