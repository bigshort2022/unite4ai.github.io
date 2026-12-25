'use strict';

const $ = (id) => document.getElementById(id);
const fragment = new URLSearchParams(location.hash.slice(1));
let token = fragment.get('token');
if (token) {
  sessionStorage.setItem('review-token', token);
  history.replaceState(null, '', location.pathname + location.search);
} else {
  token = sessionStorage.getItem('review-token');
}

let state = null;
let index = 0;
let busy = false;
let revealed = null;
let deleted = false;
const choiceButtons = [...document.querySelectorAll('[data-choice]')];
const controls = [...document.querySelectorAll('button, input, textarea')];

function message(text, isError = false) {
  $('error').hidden = !isError;
  $('error').textContent = isError ? text : '';
  $('notice').textContent = isError ? '' : text;
}

function setBusy(value) {
  busy = value;
  for (const control of controls) control.disabled = value || deleted || !state;
  if (!value && !deleted && state) render();
}

async function request(path, body) {
  if (!token) throw new Error('Missing review token. Open the complete session URL from the CLI.');
  const options = { headers: { 'X-Review-Token': token }, cache: 'no-store' };
  if (body !== undefined) {
    options.method = 'POST';
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  if (!response.ok) {
    let detail = '';
    try {
      const result = await response.json();
      detail = typeof result.error === 'string' ? result.error : '';
    } catch { /* An HTTP status is still useful if the response is not JSON. */ }
    throw new Error(detail || `Request failed (${response.status}).`);
  }
  return response;
}

function render() {
  const items = state.items;
  const item = items[index];
  $('review').hidden = items.length === 0;
  const completed = items.filter((entry) => entry.choice != null).length;
  $('benchmark').textContent = `Benchmark: ${state.benchmark.id} · ${state.benchmark.version}`;
  $('reviewer').textContent = `Reviewer: ${state.reviewer}`;
  if (!item) {
    message('There are no items to review.');
    return;
  }
  $('progress').textContent = `${completed} of ${items.length} reviewed`;
  $('progress-bar').max = items.length;
  $('progress-bar').value = completed;
  $('position').textContent = `Item ${index + 1} of ${items.length}`;
  $('prompt').replaceChildren();
  for (const part of item.prompt) {
    const role = document.createElement('h4');
    role.textContent = part.role;
    const content = document.createElement('div');
    content.className = 'content';
    content.textContent = part.content;
    $('prompt').append(role, content);
  }
  $('reply-a').textContent = item.replies[0];
  $('reply-b').textContent = item.replies[1];
  for (const button of choiceButtons) button.setAttribute('aria-pressed', String(item.choice === button.dataset.choice));
  $('current-choice').textContent = item.choice == null ? 'Not yet reviewed.' : `Current choice: ${item.choice}`;
  $('previous').disabled = busy || index === 0;
  $('next').disabled = busy || index === items.length - 1;
  $('undo').disabled = busy || item.choice == null;
  if (revealed) {
    const mapping = revealed.items.find((entry) => entry.id === item.id);
    if (mapping) {
      const [a, b] = mapping.swap ? [revealed.runs[1], revealed.runs[0]] : revealed.runs;
      $('identities').textContent = `This item — A: ${a.model} (${a.id}) · B: ${b.model} (${b.id})`;
    } else {
      $('identities').textContent = 'Model mapping is unavailable for this item.';
    }
  }
}

async function run(action) {
  if (busy || deleted) return;
  message('');
  setBusy(true);
  try { await action(); } catch (error) { message(error instanceof Error ? error.message : 'The request failed.', true); }
  finally { setBusy(false); }
}

async function vote(choice) {
  const item = state?.items[index];
  if (!item) return;
  await run(async () => {
    const saved = await (await request('/api/vote', { itemId: item.id, choice })).json();
    item.choice = saved.choice;
    if (choice !== null) message('Vote saved.');
    else message(saved.choice === null ? 'Vote removed.' : `Undone. Your earlier vote counts again: ${saved.choice}.`);
  });
}

for (const button of choiceButtons) button.addEventListener('click', () => vote(button.dataset.choice));
$('undo').addEventListener('click', () => vote(null));
$('previous').addEventListener('click', () => { if (!busy && index > 0) { index--; render(); } });
$('next').addEventListener('click', () => { if (!busy && index < state.items.length - 1) { index++; render(); } });
$('reveal').addEventListener('click', () => run(async () => {
  if (!window.confirm('Reveal model identities? This cannot be undone. Exports will state how many votes you cast, change or undo from now on.')) return;
  revealed = await (await request('/api/reveal', {})).json();
  render();
  message('Model identities revealed.');
}));
$('export-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const kind = event.submitter?.value;
  if (kind !== 'aggregate' && kind !== 'training') return;
  const rights = $('rights').value.trim();
  if (!$(`consent-${kind}`).checked || (kind === 'training' && !rights)) {
    message('Confirm consent for this export; training exports also require a rights and permission statement.', true);
    return;
  }
  run(async () => {
    const response = await request('/api/export', { kind, consent: true, rights });
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = `review-${kind}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    message(`${kind === 'aggregate' ? 'Aggregate' : 'Training'} export downloaded.`);
  });
});
$('delete-session').addEventListener('click', () => run(async () => {
  if (!window.confirm('Permanently delete this session and its saved votes? This cannot be undone.')) return;
  await request('/api/delete', {});
  deleted = true;
  state = null;
  token = null;
  sessionStorage.removeItem('review-token');
  $('review').hidden = true;
  $('prompt').replaceChildren();
  $('reply-a').textContent = '';
  $('reply-b').textContent = '';
  $('identities').textContent = '';
  message('Session deleted.');
}));

run(async () => {
  state = await (await request('/api/state')).json();
  render();
});
