// Mobile-viewport journey for the customer capture slice. Synthetic media only; no real photos, keys or addresses.
// Source: the captain's acceptance list (browser journey with synthetic media) and docs/security.md "Uploads".
// Run: FFMPEG_PATH=<ffmpeg> npm run journey  (starts astro dev on JOURNEY_PORT, default 4399; evidence goes to JOURNEY_OUT).
// ffmpeg only makes the synthetic MP4 from the test-pattern video; it is not a dependency of the app.
// Runs the whole flow on an iPhone and a Pixel profile (R06 names both widths).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, type Browser, type Page } from 'playwright-core';
import { carriesLocationMetadata } from '../../src/lib/capture/media-rules.ts';
import { generateTestPatternVideo, generateWallImage } from '../../src/lib/media/synthetic.ts';

const PORT = Number(process.env.JOURNEY_PORT ?? 4399);
const BASE = `http://localhost:${PORT}`;
const ROOT_OUT = process.env.JOURNEY_OUT ?? (await mkdtemp(join(tmpdir(), 'call-mario-journey-')));
const SCALE = 2048 / 2400; // the 2400 px wall is downscaled to 2048 px on the phone

/** Playwright pins a browser revision; any installed Chromium of the same family drives the same journey. */
async function chromiumPath(): Promise<string | undefined> {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  try {
    const dir = (await readdir(cache)).filter((d) => d.startsWith('chromium-')).sort().at(-1);
    if (dir) return join(cache, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
  } catch {}
  return undefined;
}

/** A 1 s synthetic clip: the repo's test-pattern frames encoded to H.264 MP4 with the moov box first, as a phone writes it. */
async function makeMp4(): Promise<string> {
  const ffmpeg = process.env.FFMPEG_PATH;
  assert.ok(ffmpeg, 'set FFMPEG_PATH to an ffmpeg binary to build the synthetic MP4');
  const dir = await mkdtemp(join(tmpdir(), 'call-mario-video-'));
  await writeFile(join(dir, 'pattern.y4m'), generateTestPatternVideo().y4m);
  const run = spawnSync(ffmpeg, ['-v', 'error', '-y', '-i', join(dir, 'pattern.y4m'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(dir, 'pattern.mp4')]);
  assert.equal(run.status, 0, String(run.stderr));
  return join(dir, 'pattern.mp4');
}
const MP4 = await makeMp4();

// astro dev daemonizes and keeps running after its launcher dies, so a stale one would answer with old code.
const stopDaemon = () => spawnSync('npx', ['astro', 'dev', 'stop'], { stdio: 'ignore' });
stopDaemon();
const server = spawn('npx', ['astro', 'dev', '--port', String(PORT), '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
const stop = () => {
  stopDaemon();
  try {
    process.kill(-server.pid!, 'SIGTERM');
  } catch {}
};
process.on('exit', stop);

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('dev server did not start');
}

/** A phone photo: a JPEG from a canvas, with an Exif block holding GPS tags inserted the way a camera app writes it. */
async function phoneJpeg(page: Page, png: Uint8Array, withGps: boolean): Promise<Buffer> {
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

/** The id of the live file in a slot ('video' or a photo label), so a retake is seen when the id changes. */
async function mediaId(page: Page, jobId: string, slot: string): Promise<string | undefined> {
  return page.evaluate(async ([id, which]) => {
    const job = await (await fetch(`/api/jobs/${id}`)).json();
    return job.media.find((m: { kind: string; label: string | null }) => (which === 'video' ? m.kind === 'video' : m.label === which))?.id;
  }, [jobId, slot] as const);
}

async function until(check: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out waiting for the upload to land');
}

async function journey(browser: Browser, profile: string): Promise<void> {
  const OUT = join(ROOT_OUT, profile.replace(/\W+/g, '-').toLowerCase());
  await mkdir(OUT, { recursive: true });
  const { defaultBrowserType: _engine, ...phone } = devices[profile]!;
  const context = await browser.newContext(phone);
  // The dev server's toolbar would cover parts of the kept screenshots.
  await context.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'astro-dev-toolbar { display: none !important; }';
      document.head.append(style);
    });
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 1. Start a job.
  await page.goto(BASE);
  await page.fill('input[name=email]', 'journey@example.test');
  await page.click('button[type=submit]');
  await page.waitForURL(/\/job\/job_/);
  const jobUrl = page.url();
  const jobId = jobUrl.split('/job/')[1]!;
  await page.getByTestId('gate').waitFor();
  assert.equal(await page.getByTestId('gate').getAttribute('data-locked'), 'true');

  // 2. Capture. The wall photo is 2400 px wide and carries GPS; the others are smaller.
  const wall = generateWallImage(2400, 1800);
  const small = generateWallImage(800, 600);
  const dir = await mkdtemp(join(tmpdir(), 'call-mario-media-'));
  const wallFile = join(dir, 'wall.jpg');
  const wallBytes = await phoneJpeg(page, wall.png, true);
  assert.ok(wallBytes.includes('GPSLatitude'), 'the synthetic phone photo starts with GPS tags');
  await writeFile(wallFile, wallBytes);
  const smallFile = join(dir, 'small.jpg');
  await writeFile(smallFile, await phoneJpeg(page, small.png, true));
  await page.screenshot({ path: join(OUT, '01-photos-empty.png'), fullPage: true });
  await page.setInputFiles('input[name=photo-wall]', wallFile);
  await page.locator('[data-slot=wall][data-done=true]').waitFor();
  for (const kind of ['room', 'outlet', 'tv-label', 'mount-box']) {
    await page.setInputFiles(`input[name=photo-${kind}]`, smallFile);
    await page.locator(`[data-slot=${kind}][data-done=true]`).waitFor();
  }
  await page.screenshot({ path: join(OUT, '02-photos-done.png'), fullPage: true });

  // 3. What the server stored: no location data, at most 2048 px, served privately.
  const stored = await page.evaluate(async (id) => {
    const job = await (await fetch(`/api/jobs/${id}`)).json();
    const out: Array<{ label: string; cache: string | null; type: string | null; b64: string }> = [];
    for (const m of job.media) {
      const res = await fetch(m.url);
      const buf = new Uint8Array(await res.arrayBuffer());
      let s = '';
      for (const b of buf) s += String.fromCharCode(b);
      out.push({ label: m.label, cache: res.headers.get('cache-control'), type: res.headers.get('content-type'), b64: btoa(s) });
    }
    return out;
  }, jobId);
  assert.equal(stored.length, 5);
  for (const m of stored) {
    const bytes = Buffer.from(m.b64, 'base64');
    assert.equal(m.cache, 'private, no-store');
    assert.equal(m.type, 'image/jpeg');
    assert.equal(carriesLocationMetadata(bytes, 'image/jpeg'), false, `${m.label} still has location metadata`);
    assert.equal(bytes.includes('GPSLatitude'), false, `${m.label} still has GPS text`);
  }
  const wallStored = Buffer.from(stored.find((m) => m.label === 'wall')!.b64, 'base64');
  const sof = wallStored.indexOf(Buffer.from([0xff, 0xc0])) >= 0 ? wallStored.indexOf(Buffer.from([0xff, 0xc0])) : wallStored.indexOf(Buffer.from([0xff, 0xc2]));
  const stWidth = wallStored.readUInt16BE(sof + 7);
  assert.equal(stWidth, 2048, 'the 2400 px wall photo was resized to 2048 px');

  // 3b. The optional video goes through the same tokens; a retake replaces it rather than adding a sixth file.
  await page.setInputFiles('input[name=video]', MP4);
  await page.locator('[data-slot=video][data-done=true]').waitFor();
  const firstVideo = await mediaId(page, jobId, 'video');
  await page.setInputFiles('input[name=video]', MP4);
  await until(async () => (await mediaId(page, jobId, 'video')) !== firstVideo);
  const afterVideo = await page.evaluate(async (id) => {
    const job = await (await fetch(`/api/jobs/${id}`)).json();
    const v = job.media.filter((m: { kind: string }) => m.kind === 'video');
    const res = await fetch(v[0].url);
    return { count: job.media.length, videos: v.length, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), size: (await res.arrayBuffer()).byteLength };
  }, jobId);
  assert.deepEqual({ count: afterVideo.count, videos: afterVideo.videos, type: afterVideo.type, cache: afterVideo.cache }, { count: 6, videos: 1, type: 'video/mp4', cache: 'private, no-store' });
  assert.ok(afterVideo.size > 1000, 'the whole clip is stored');
  await page.screenshot({ path: join(OUT, '02b-video-done.png'), fullPage: true });

  // 4. Booking is still locked: the preview, the rest of the checklist and the consents are missing.
  await page.goto(`${jobUrl}/checklist`);
  await page.getByTestId('gate').waitFor();
  assert.equal(await page.getByTestId('gate').getAttribute('data-locked'), 'true');
  assert.equal(await page.locator('#book').isDisabled(), true);
  await page.screenshot({ path: join(OUT, '03-checklist-locked.png'), fullPage: true });

  // 5. Virtual mount: four taps on the sheet corners, in photo pixels scaled to the 2048 px copy.
  await page.goto(`${jobUrl}/preview`);
  await page.locator('#stage:not([hidden])').waitFor();
  const box = (await page.locator('#wall').boundingBox())!;
  const natural = { width: 2048, height: 1536 };
  const toScreen = ([x, y]: readonly [number, number]) => ({ x: box.x + (x * SCALE / natural.width) * box.width, y: box.y + (y * SCALE / natural.height) * box.height });
  for (const corner of wall.truth.sheetCorners) {
    const p = toScreen(corner);
    await page.touchscreen.tap(p.x, p.y);
  }
  await page.locator('#controls:not([hidden])').waitFor();
  const dims = await page.getByTestId('dims').textContent();
  const [w, h] = dims!.match(/([\d.]+) x ([\d.]+) in$/)!.slice(1).map(Number) as [number, number];
  assert.ok(Math.abs(w - 56.7) / 56.7 < 0.01 && Math.abs(h - 31.9) / 31.9 < 0.01, dims!);
  const rectBox = (await page.getByTestId('tv-rect').boundingBox())!;
  // The drawn rectangle's width in true inches, using the wall's known pixels per inch on screen.
  const screenPpi = (box.width / natural.width) * SCALE * wall.truth.pixelsPerInch;
  assert.ok(Math.abs(rectBox.width / screenPpi - 56.7) / 56.7 < 0.02, `drawn ${rectBox.width / screenPpi} in`);
  assert.match((await page.getByTestId('estimate').textContent())!, /estimate ±2 in, Mario confirms on site/);
  assert.match((await page.getByTestId('bracket').textContent())!, /Bracket footprint: 18\.\d x 14\.\d in/);
  await page.screenshot({ path: join(OUT, '04-preview-65.png'), fullPage: true });
  const heightBefore = await page.getByTestId('height').textContent();
  const start = { x: rectBox.x + rectBox.width / 2, y: rectBox.y + rectBox.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - 40, { steps: 5 });
  await page.mouse.up();
  assert.notEqual(await page.getByTestId('height').textContent(), heightBefore, 'dragging changes the center-height readout');
  await page.click('[data-size="55"]');
  assert.match((await page.getByTestId('dims').textContent())!, /^55 in TV: 47\.9 x 27\.0 in$/);
  await page.click('[data-size="65"]');
  await page.click('#save');
  await page.getByText('Placement saved.').waitFor();
  await page.screenshot({ path: join(OUT, '05-preview-saved.png'), fullPage: true });

  // 6. Checklist: everything except consents, then the gate flips with a flag for Mario.
  await page.goto(`${jobUrl}/checklist`);
  await page.getByTestId('gate').waitFor();
  const fill = (name: string, value: string) => page.fill(`[name="${name}"]`, value);
  await fill('tv.diagonalIn', '65');
  await fill('tv.weightLb', '55');
  await fill('tv.vesa.width', '400');
  await fill('tv.vesa.height', '300');
  await page.selectOption('[name="mount.type"]', 'tilt');
  await fill('mount.ratingLb', '100');
  await page.selectOption('[name=cablePlan]', 'raceway');
  await page.selectOption('[name=wallMaterial]', 'unsure');
  await page.selectOption('[name=aboveFireplace]', 'false');
  await fill('address.street', '1 Synthetic Way');
  await fill('address.zip', '94110');
  await fill('accessNotes', 'Synthetic: side door');
  await fill('phone', '(415) 555-0100');
  await page.waitForFunction(() => document.querySelector('[data-testid=missing]')?.textContent?.includes('Consents') === true && document.querySelectorAll('[data-testid=missing] li').length === 1);
  assert.equal(await page.getByTestId('gate').getAttribute('data-locked'), 'true');
  assert.equal(await page.locator('#book').isDisabled(), true);
  await page.screenshot({ path: join(OUT, '06-checklist-one-left.png'), fullPage: true });
  for (const name of ['consents.drill', 'consents.estimate', 'consents.policy']) await page.check(`[name="${name}"]`);
  await page.waitForFunction(() => document.querySelector('[data-testid=gate]')?.getAttribute('data-locked') === 'false');
  assert.equal(await page.locator('#book').isDisabled(), false);
  const flags = await page.getByTestId('flags').textContent();
  assert.match(flags!, /Wall material unknown/);
  await page.screenshot({ path: join(OUT, '07-checklist-unlocked.png'), fullPage: true });

  // 6b. Retaking the wall photo clears the placement measured on the old one, so booking locks again.
  await page.goto(jobUrl);
  const firstWall = await mediaId(page, jobId, 'wall');
  await page.setInputFiles('input[name=photo-wall]', wallFile);
  await until(async () => (await mediaId(page, jobId, 'wall')) !== firstWall);
  await page.goto(`${jobUrl}/checklist`);
  await page.waitForFunction(() => document.querySelector('[data-testid=gate]')?.getAttribute('data-locked') === 'true');
  assert.match((await page.getByTestId('missing').textContent())!, /TV placed in the preview/);
  await page.screenshot({ path: join(OUT, '08-after-wall-retake.png'), fullPage: true });

  // 7. A signed-out browser cannot read the photo.
  const anon = await browser.newContext();
  const media = (await (await context.request.get(`${BASE}/api/jobs/${jobId}`)).json()).media[0].url as string;
  const denied = await anon.request.get(`${BASE}${media}`);
  assert.equal(denied.status(), 401);
  assert.equal(errors.length, 0, errors.join('; '));

  await context.close();
  await anon.close();
  console.log(`journey passed on ${profile}; evidence in ${OUT}`);
}

try {
  await waitForServer();
  const browser = await chromium.launch({ executablePath: await chromiumPath() });
  for (const profile of ['iPhone 13', 'Pixel 7']) await journey(browser, profile);
  await browser.close();
} finally {
  stop();
}
