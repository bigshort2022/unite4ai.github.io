type Point = { x: number; y: number };
type Coordinate = { lat: number; lon: number };
type Cluster = Point & { count: number };
type Tile = { image: HTMLImageElement; failed: boolean };

const maxZoom = 8;
const tileHost = 'https://tile.openstreetmap.org';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

function project({ lat, lon }: Coordinate): Point {
  const rad = clamp(lat, -85.05112878, 85.05112878) * Math.PI / 180;
  return { x: (lon + 180) / 360, y: clamp((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2, 0, 1) };
}

function isCoordinate(value: unknown): value is Coordinate {
  if (!value || typeof value !== 'object' || !('lat' in value) || !('lon' in value)) return false;
  const { lat, lon } = value;
  return typeof lat === 'number' && typeof lon === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

function initializeViewport(panel: HTMLElement, points: Point[]) {
  const viewport = panel.querySelector<HTMLElement>('[data-map-viewport]');
  const tileLayer = panel.querySelector<HTMLElement>('[data-map-tiles]');
  const canvas = panel.querySelector<HTMLCanvasElement>('[data-map-markers]');
  const view = panel.querySelector<HTMLElement>('[data-map-view]');
  const tileStatus = panel.querySelector<HTMLElement>('[data-map-tile-status]');
  const zoomIn = panel.querySelector<HTMLButtonElement>('[data-map-action="in"]');
  const zoomOut = panel.querySelector<HTMLButtonElement>('[data-map-action="out"]');
  const reset = panel.querySelector<HTMLButtonElement>('[data-map-action="reset"]');
  const context = canvas?.getContext('2d');
  if (!viewport || !tileLayer || !canvas || !view || !tileStatus || !zoomIn || !zoomOut || !reset || !context) {
    throw new Error('Interactive map is not supported');
  }

  const tiles = new Map<string, Tile>();
  const center = { x: 0.5, y: 0.5 };
  let zoom = 0;
  let frame = 0;
  let viewWidth = 1;
  let viewHeight = 1;
  let worldSize = 1;
  const pointers = new Map<number, Point>();
  let pinch = 0;
  let wheel = 0;
  let lastWheel = 0;

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function draw() {
    frame = 0;
    if (!viewport || !tileLayer || !canvas || !context || !view || !tileStatus || !zoomOut || !zoomIn) return;
    viewWidth = viewport.clientWidth;
    viewHeight = viewport.clientHeight;
    if (!viewWidth || !viewHeight) return;
    const side = 2 ** zoom;
    const tileSize = Math.min(viewWidth, viewHeight);
    worldSize = tileSize * side;
    const halfWidth = viewWidth / 2 / worldSize;
    const halfHeight = viewHeight / 2 / worldSize;
    center.x = halfWidth >= 0.5 ? 0.5 : clamp(center.x, halfWidth, 1 - halfWidth);
    center.y = halfHeight >= 0.5 ? 0.5 : clamp(center.y, halfHeight, 1 - halfHeight);
    const left = center.x * worldSize - viewWidth / 2;
    const top = center.y * worldSize - viewHeight / 2;
    const visible = new Set<string>();
    for (let y = Math.max(0, Math.floor(top / tileSize)); y < Math.min(side, Math.ceil((top + viewHeight) / tileSize)); y++) {
      for (let x = Math.max(0, Math.floor(left / tileSize)); x < Math.min(side, Math.ceil((left + viewWidth) / tileSize)); x++) {
        const key = `${zoom}/${x}/${y}`;
        visible.add(key);
        let tile = tiles.get(key);
        if (!tile) {
          const image = new Image();
          const created = { image, failed: false };
          tile = created;
          tiles.set(key, tile);
          image.alt = '';
          image.referrerPolicy = 'strict-origin-when-cross-origin';
          image.addEventListener('error', () => {
            created.failed = true;
            image.hidden = true;
            schedule();
          }, { once: true });
          image.src = `${tileHost}/${key}.png`;
          tileLayer.append(image);
        }
        const xPixel = Math.round(x * tileSize - left);
        const yPixel = Math.round(y * tileSize - top);
        tile.image.style.left = `${xPixel}px`;
        tile.image.style.top = `${yPixel}px`;
        tile.image.style.width = `${tileSize}px`;
        tile.image.style.height = `${tileSize}px`;
      }
    }
    let failed = false;
    for (const [key, tile] of tiles) {
      if (visible.has(key)) failed ||= tile.failed;
      else {
        tile.image.remove();
        tiles.delete(key);
      }
    }
    const tileMessage = failed ? 'Some OpenStreetMap tiles are unavailable. Coverage markers can still be viewed.' : '';
    if (tileStatus.textContent !== tileMessage) tileStatus.textContent = tileMessage;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(viewWidth * ratio);
    const pixelHeight = Math.round(viewHeight * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(pixelWidth / viewWidth, 0, 0, pixelHeight / viewHeight, 0, 0);
    context.clearRect(0, 0, viewWidth, viewHeight);
    const clusters = new Map<string, Cluster>();
    const gridSize = 44;
    let inView = 0;
    for (const point of points) {
      const worldX = point.x * worldSize;
      const worldY = point.y * worldSize;
      const x = worldX - left;
      const y = worldY - top;
      if (x < 0 || x >= viewWidth || y < 0 || y >= viewHeight) continue;
      inView++;
      const key = `${Math.floor(worldX / gridSize)},${Math.floor(worldY / gridSize)}`;
      const cluster = clusters.get(key);
      if (cluster) {
        cluster.x += x;
        cluster.y += y;
        cluster.count++;
      } else clusters.set(key, { x, y, count: 1 });
    }
    context.font = 'bold 11px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 2;
    context.strokeStyle = '#fff';
    for (const cluster of clusters.values()) {
      const size = cluster.count > 1 ? (cluster.count >= 100 ? 16 : 13) : 5;
      const x = clamp(cluster.x / cluster.count, size + 1, viewWidth - size - 1);
      const y = clamp(cluster.y / cluster.count, size + 1, viewHeight - size - 1);
      context.beginPath();
      context.arc(x, y, size, 0, 2 * Math.PI);
      context.fillStyle = '#124d75';
      context.fill();
      context.stroke();
      if (cluster.count > 1) {
        context.fillStyle = '#fff';
        context.fillText(String(cluster.count), x, y);
      }
    }
    const message = `${inView.toLocaleString()} of ${points.length.toLocaleString()} approximate mapped areas in view · zoom ${zoom}/${maxZoom}`;
    if (view.textContent !== message) view.textContent = message;
    zoomOut.disabled = zoom === 0;
    zoomIn.disabled = zoom === maxZoom;
  }

  function zoomBy(delta: number, x = viewWidth / 2, y = viewHeight / 2) {
    const next = clamp(zoom + delta, 0, maxZoom);
    if (next === zoom) return;
    const factor = 2 ** (next - zoom);
    const anchor = (1 - 1 / factor) / worldSize;
    center.x += (x - viewWidth / 2) * anchor;
    center.y += (y - viewHeight / 2) * anchor;
    worldSize *= factor;
    zoom = next;
    schedule();
  }

  function pan(x: number, y: number) {
    center.x += x / worldSize;
    center.y += y / worldSize;
    schedule();
  }

  function resetView() {
    zoom = 0;
    center.x = center.y = 0.5;
    schedule();
  }

  zoomIn.addEventListener('click', () => zoomBy(1));
  zoomOut.addEventListener('click', () => zoomBy(-1));
  reset.addEventListener('click', resetView);
  viewport.addEventListener('keydown', (event) => {
    if (event.target !== viewport || event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case '+': case '=': zoomBy(1); break;
      case '-': case '−': zoomBy(-1); break;
      case 'ArrowLeft': pan(-80, 0); break;
      case 'ArrowRight': pan(80, 0); break;
      case 'ArrowUp': pan(0, -80); break;
      case 'ArrowDown': pan(0, 80); break;
      case 'Home': resetView(); break;
      default: return;
    }
    event.preventDefault();
  });
  viewport.addEventListener('wheel', (event) => {
    if (document.activeElement !== viewport || event.ctrlKey || event.metaKey || !event.deltaY) return;
    event.preventDefault();
    if (event.timeStamp - lastWheel > 200 || Math.sign(wheel) !== Math.sign(event.deltaY)) wheel = 0;
    lastWheel = event.timeStamp;
    wheel += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 80 : 1);
    if (Math.abs(wheel) < 70) return;
    const rect = viewport.getBoundingClientRect();
    zoomBy(-Math.sign(wheel), event.clientX - rect.left, event.clientY - rect.top);
    wheel = 0;
  }, { passive: false });

  function midpoint(a: Point, b: Point): Point {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  viewport.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointers.size >= 2 || (event.target instanceof Element && event.target.closest('a'))) return;
    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  viewport.addEventListener('pointermove', (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const after = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, after);
    if (pointers.size === 1) {
      pan(before.x - after.x, before.y - after.y);
      return;
    }
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
    if (!other) return;
    const previousMidpoint = midpoint(before, other);
    const nextMidpoint = midpoint(after, other);
    pan(previousMidpoint.x - nextMidpoint.x, previousMidpoint.y - nextMidpoint.y);
    const distance = Math.hypot(after.x - other.x, after.y - other.y);
    const delta = distance > pinch * 1.4 ? 1 : distance < pinch / 1.4 ? -1 : 0;
    if (delta) {
      const rect = viewport.getBoundingClientRect();
      zoomBy(delta, nextMidpoint.x - rect.left, nextMidpoint.y - rect.top);
      pinch = distance;
    }
  });
  const endPointer = (event: PointerEvent) => { pointers.delete(event.pointerId); };
  viewport.addEventListener('pointerup', endPointer);
  viewport.addEventListener('pointercancel', endPointer);
  viewport.addEventListener('lostpointercapture', endPointer);
  const observer = new ResizeObserver(schedule);
  observer.observe(viewport);
  schedule();
  return viewport;
}

export function connectDataCentersMap(root: HTMLElement) {
  const url = root.dataset.snapshot;
  const load = root.querySelector<HTMLButtonElement>('[data-load-map]');
  const consent = root.querySelector<HTMLElement>('[data-map-consent]');
  const status = root.querySelector<HTMLElement>('[data-map-status]');
  const panel = root.querySelector<HTMLElement>('[data-map-panel]');
  if (!url || !load || !consent || !status || !panel) return;
  if (!('ResizeObserver' in window)) {
    status.textContent = 'Interactive map unavailable in this browser. The coverage snapshot is still available above.';
    return;
  }
  load.hidden = false;
  consent.hidden = false;
  load.addEventListener('click', async () => {
    load.disabled = true;
    status.textContent = 'Loading map coverage…';
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error('Coverage snapshot unavailable');
      const { version, source, points } = await response.json();
      if (version !== 1 || typeof source?.timestamp !== 'string' || !Number.isFinite(Date.parse(source.timestamp)) ||
          !Array.isArray(points) || !points.length || !points.every(isCoordinate)) throw new Error('Invalid coverage snapshot');
      const viewport = initializeViewport(panel, points.map(project));
      panel.hidden = false;
      load.hidden = true;
      consent.hidden = true;
      status.textContent = `Coverage snapshot fetched ${new Date(source.timestamp).toISOString().slice(0, 10)} (UTC).`;
      viewport.focus({ preventScroll: true });
    } catch {
      status.textContent = 'Interactive map unavailable. Try loading it again or use the coverage snapshot link above.';
      load.disabled = false;
    }
  });
}
