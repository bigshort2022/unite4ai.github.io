// Helpers both journeys use: a Chromium to drive, a dev server to drive it against and a phone-style JPEG to upload.
import { spawn, spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';

export const PORT = Number(process.env.JOURNEY_PORT ?? 4399);
export const BASE = `http://localhost:${PORT}`;

/** Playwright pins a browser revision; any installed Chromium of the same family drives the same journey. */
export async function chromiumPath(): Promise<string | undefined> {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  try {
    const dir = (await readdir(cache)).filter((d) => d.startsWith('chromium-')).sort().at(-1);
    if (dir) return join(cache, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
  } catch {}
  return undefined;
}

/** A phone photo: a JPEG from a canvas, with an Exif block holding GPS tags inserted the way a camera app writes it. */
export async function phoneJpeg(page: Page, png: Uint8Array, withGps: boolean): Promise<Buffer> {
  const b64 = await page.evaluate(async (data) => {
    const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' });
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
    const jpeg: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9));
    const buf = new Uint8Array(await jpeg.arrayBuffer());
    let s = '';
    for (const byte of buf) s += String.fromCharCode(byte);
    return btoa(s);
  }, Buffer.from(png).toString('base64'));
  const jpeg = Buffer.from(b64, 'base64');
  if (!withGps) return jpeg;
  const payload = Buffer.concat([Buffer.from('Exif\0\0MM\0*'), Buffer.from('GPSLatitudeRef=N GPSLatitude=37.7749 GPSLongitudeRef=W GPSLongitude=122.4194')]);
  const seg = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload]);
  return Buffer.concat([jpeg.subarray(0, 2), seg, jpeg.subarray(2)]);
}

// astro dev daemonizes and keeps running after its launcher dies, so a stale one would answer with old code.
const stopDaemon = () => spawnSync('npx', ['astro', 'dev', 'stop'], { stdio: 'ignore' });

/** Starts the dev server and returns its stop; waits until /api/health answers. */
export async function startServer(): Promise<() => void> {
  stopDaemon();
  const server = spawn('npx', ['astro', 'dev', '--port', String(PORT), '--host', '127.0.0.1'], { stdio: 'ignore', detached: true, env: { ...process.env, CALL_MARIO_BASE_URL: BASE } }); // the fake onboarding link returns to this origin
  const stop = () => {
    stopDaemon();
    try {
      process.kill(-server.pid!, 'SIGTERM');
    } catch {}
  };
  process.on('exit', stop);
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return stop;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  stop();
  throw new Error('dev server did not start');
}
