export {}; // makes this file a module so its top-level names stay local
const params = new URLSearchParams(location.search);
const role = params.get('role') === 'mario' ? 'mario' : 'customer';
// Only a path on this site: a link in a text must never send someone to another origin after sign-in.
const next = (() => {
  const raw = params.get('next') ?? '';
  return raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : role === 'mario' ? '/mario/inbox' : '/';
})();

const request = document.querySelector<HTMLFormElement>('#request')!;
const verify = document.querySelector<HTMLFormElement>('#verify')!;
const error = document.querySelector<HTMLElement>('#signin-error')!;
document.querySelector<HTMLElement>('#title')!.textContent = role === 'mario' ? 'Mario sign in' : 'Sign in';
let email = '';

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { ok: res.ok, data: (await res.json()) as { error?: string } };
}

request.addEventListener('submit', async (event) => {
  event.preventDefault();
  error.textContent = '';
  email = String(new FormData(request).get('email') ?? '');
  const res = await post('/api/auth/request-code', { email, role });
  if (!res.ok) {
    error.textContent = res.data.error ?? 'Could not send a code.';
    return;
  }
  request.hidden = true;
  verify.hidden = false;
  verify.querySelector('input')!.focus();
});

verify.addEventListener('submit', async (event) => {
  event.preventDefault();
  error.textContent = '';
  const res = await post('/api/auth/verify-code', { email, role, code: String(new FormData(verify).get('code') ?? '') });
  if (!res.ok) {
    error.textContent = res.data.error ?? 'That code did not work.';
    return;
  }
  location.href = next;
});
