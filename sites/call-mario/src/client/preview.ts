import {
  bracketFootprint,
  centerHeightIn,
  clampPlacement,
  ESTIMATE_LABEL,
  GeometryError,
  tvRect,
  tvSize,
  wallScale,
  type Corners,
  type Placement,
  type Point,
} from '../lib/capture/geometry.ts';
import { loadJob, renderStatus, saveChecklist, type JobView } from './api.ts';

const root = document.querySelector<HTMLElement>('[data-job]')!;
const jobId = root.dataset.job!;
const svg = document.querySelector<SVGSVGElement>('#wall')!;
const $ = (sel: string) => document.querySelector<HTMLElement>(sel)!;
const NS = 'http://www.w3.org/2000/svg';

let job: JobView;
let size = { width: 0, height: 0 };
let taps: Point[] = [];
let ppi = 0;
let placement: Placement;
let floorY: number | null = null;
let markingFloor = false;

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** Converts a pointer event to photo pixels: the SVG's viewBox is the photo's own pixel grid. */
function toPhoto(event: PointerEvent | MouseEvent): Point {
  const r = svg.getBoundingClientRect();
  return [((event.clientX - r.left) / r.width) * size.width, ((event.clientY - r.top) / r.height) * size.height];
}

function draw(): void {
  svg.replaceChildren();
  svg.append(el('image', { href: wallUrl, x: 0, y: 0, width: size.width, height: size.height }));
  const stroke = Math.max(2, size.width / 300);
  for (const [i, [x, y]] of taps.entries()) {
    svg.append(el('circle', { cx: x, cy: y, r: stroke * 3, fill: 'none', stroke: '#e11', 'stroke-width': stroke, 'data-testid': `tap-${i}` }));
  }
  if (floorY !== null) svg.append(el('line', { x1: 0, x2: size.width, y1: floorY, y2: floorY, stroke: '#06c', 'stroke-width': stroke, 'stroke-dasharray': `${stroke * 4} ${stroke * 3}` }));
  if (ppi > 0) {
    const r = tvRect(placement, ppi);
    const vesa = job.checklist.tv?.vesa;
    const b = bracketFootprint(vesa);
    svg.append(el('rect', { x: r.x, y: r.y, width: r.width, height: r.height, fill: 'rgba(20,20,20,0.82)', stroke: '#fff', 'stroke-width': stroke, id: 'tv', 'data-testid': 'tv-rect', style: 'cursor:grab' }));
    svg.append(
      el('rect', { x: placement.centerX - (b.width * ppi) / 2, y: placement.centerY - (b.height * ppi) / 2, width: b.width * ppi, height: b.height * ppi, fill: 'none', stroke: '#fa0', 'stroke-width': stroke, 'pointer-events': 'none', 'data-testid': 'bracket-rect' }),
    );
  }
}

function readouts(): void {
  const { width, height } = tvSize(placement.diagonalIn, placement.aspect);
  const b = bracketFootprint(job.checklist.tv?.vesa);
  $('#dims').textContent = `${placement.diagonalIn} in TV: ${width.toFixed(1)} x ${height.toFixed(1)} in`;
  const from = floorY ?? size.height;
  $('#height').textContent = `Center height: ${centerHeightIn(placement, ppi, from).toFixed(1)} in above ${floorY === null ? 'the bottom of the photo' : 'the floor line'}`;
  $('#bracket').textContent = `Bracket footprint: ${b.width.toFixed(1)} x ${b.height.toFixed(1)} in`;
  $('#estimate').textContent = `Estimate: ${ESTIMATE_LABEL}.`;
  for (const chip of document.querySelectorAll<HTMLElement>('[data-size]')) chip.setAttribute('aria-pressed', String(Number(chip.dataset.size) === placement.diagonalIn));
}

function setStep(text: string): void {
  $('#step').textContent = text;
}

function startTapping(): void {
  taps = [];
  ppi = 0;
  $('#controls').hidden = true;
  setStep('Tap the four corners of the letter sheet, going around it. 0 of 4 tapped.');
  draw();
}

function onTap(event: PointerEvent): void {
  if (ppi > 0 && !markingFloor) return;
  const p = toPhoto(event);
  if (markingFloor) {
    floorY = p[1];
    markingFloor = false;
    draw();
    readouts();
    return;
  }
  taps.push(p);
  if (taps.length < 4) {
    setStep(`Tap the four corners of the letter sheet, going around it. ${taps.length} of 4 tapped.`);
    draw();
    return;
  }
  try {
    ppi = wallScale(taps as unknown as Corners);
  } catch (e) {
    if (!(e instanceof GeometryError)) throw e;
    $('#error').textContent = e.message;
    startTapping();
    return;
  }
  $('#error').textContent = '';
  setStep('Drag the TV where you want it. Pick a size below.');
  $('#controls').hidden = false;
  placement ??= { centerX: size.width / 2, centerY: size.height / 2, diagonalIn: job.checklist.tv?.diagonalIn ?? 65, aspect: [16, 9] };
  draw();
  readouts();
}

let wallUrl = '';

svg.addEventListener('pointerdown', (event) => {
  if (ppi > 0 && !markingFloor && (event.target as Element).id === 'tv') {
    const start = toPhoto(event);
    const origin = { x: placement.centerX, y: placement.centerY };
    svg.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      const p = toPhoto(e);
      placement = clampPlacement({ ...placement, centerX: origin.x + p[0] - start[0], centerY: origin.y + p[1] - start[1] }, ppi, size);
      draw();
      readouts();
    };
    const up = () => {
      svg.removeEventListener('pointermove', move);
      svg.removeEventListener('pointerup', up);
    };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', up);
    return;
  }
  onTap(event);
});

for (const chip of document.querySelectorAll<HTMLElement>('[data-size]')) {
  chip.addEventListener('click', () => {
    placement = clampPlacement({ ...placement, diagonalIn: Number(chip.dataset.size) }, ppi, size);
    draw();
    readouts();
  });
}
$('#floor').addEventListener('click', () => {
  markingFloor = true;
  setStep('Tap where the wall meets the floor.');
});
$('#retap').addEventListener('click', startTapping);
$('#save').addEventListener('click', async () => {
  try {
    job = await saveChecklist(jobId, { ...job.checklist, tv: { ...job.checklist.tv, diagonalIn: placement.diagonalIn }, placement, wallScale: ppi, floorY: floorY ?? undefined });
    renderStatus($('#status'), job);
    setStep('Placement saved.');
  } catch (e) {
    $('#error').textContent = (e as Error).message;
  }
});

try {
  job = await loadJob(jobId);
  floorY = job.checklist.floorY ?? null;
  const wall = job.media.find((m) => m.label === 'wall');
  if (!wall) {
    setStep('Take the wall photo first, on the Photos step.');
  } else {
    wallUrl = wall.url;
    const probe = new Image();
    probe.src = wall.url;
    await probe.decode();
    size = { width: probe.naturalWidth, height: probe.naturalHeight };
    svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
    $('#stage').hidden = false;
    renderStatus($('#status'), job);
    startTapping();
  }
} catch (e) {
  $('#error').textContent = (e as Error).message;
}
