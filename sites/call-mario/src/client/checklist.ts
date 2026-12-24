import { loadJob, renderStatus, saveChecklist, type JobView } from './api.ts';

const root = document.querySelector<HTMLElement>('[data-job]')!;
const jobId = root.dataset.job!;
const form = document.querySelector<HTMLFormElement>('#form')!;
const book = document.querySelector<HTMLButtonElement>('#book')!;
const note = document.querySelector<HTMLElement>('#book-note')!;
const status = document.querySelector<HTMLElement>('#status')!;

type Tree = Record<string, any>;

function get(tree: Tree, path: string): unknown {
  return path.split('.').reduce<any>((o, k) => (o === undefined ? undefined : o[k]), tree);
}

function set(tree: Tree, path: string, value: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  const parent = keys.reduce<Tree>((o, k) => (o[k] ??= {}), tree);
  if (value !== undefined) parent[last] = value;
}

function fields(): HTMLInputElement[] {
  return [...form.elements].filter((e): e is HTMLInputElement => 'name' in e && Boolean((e as HTMLInputElement).name));
}

/** Empty inputs stay unset so "missing" means missing; selects of true/false become booleans. */
function readForm(): Tree {
  const tree: Tree = {};
  for (const f of fields()) {
    let value: unknown;
    if (f.type === 'checkbox') value = f.checked;
    else if (f.value === '') value = undefined;
    else if (f.type === 'number') value = Number(f.value);
    else if (f.value === 'true' || f.value === 'false') value = f.value === 'true';
    else value = f.value;
    set(tree, f.name, value);
  }
  // A VESA entered as one number is no pattern; both sides or neither.
  const vesa = tree.tv?.vesa;
  if (vesa && (vesa.width === undefined || vesa.height === undefined)) delete tree.tv.vesa;
  if (!tree.mount?.marioBrings) delete tree.mount?.marioBrings;
  return tree;
}

function fill(job: JobView): void {
  for (const f of fields()) {
    const value = get(job.checklist, f.name);
    if (f.type === 'checkbox') f.checked = value === true;
    else f.value = value === undefined ? '' : String(value);
  }
}

function paint(job: JobView): void {
  renderStatus(status, job);
  book.disabled = job.gate.locked;
  note.textContent = job.gate.locked ? '' : 'Every required item is done. Pick a time next.';
}

book.addEventListener('click', () => {
  location.href = `/job/${jobId}/book`;
});

let timer: ReturnType<typeof setTimeout> | undefined;
let current: JobView;
form.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    // Placement and scale belong to the preview page; keep them when the form saves.
    const next = { ...readForm(), placement: current.checklist.placement, wallScale: current.checklist.wallScale, floorY: current.checklist.floorY };
    current = await saveChecklist(jobId, next);
    paint(current);
  }, 250);
});

try {
  current = await loadJob(jobId);
  fill(current);
  paint(current);
} catch (e) {
  status.textContent = (e as Error).message;
}
