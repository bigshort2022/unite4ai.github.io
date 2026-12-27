// Mobile journey for Mario's side and the full flow: a customer photographs and books, Mario signs in with an emailed code,
// reads the brief, ticks the flags, accepts, adds a completion photo and completes, and the payment reaches paid_out.
// Fake payments and fake email, synthetic media; no real card, key, address or message.
// Source: the task's acceptance ("the full Playwright journey on iPhone and Pixel viewports with synthetic media") and docs/requests.md R15, R20, R22.
// Run: npm run journey:mario  (starts astro dev on JOURNEY_PORT, default 4399; evidence goes to JOURNEY_OUT).
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { generateWallImage } from '../../src/lib/media/synthetic.ts';
import { BASE, chromiumPath, phoneJpeg, startServer } from './shared.ts';

const ROOT_OUT = process.env.JOURNEY_OUT ?? (await mkdtemp(join(tmpdir(), 'call-mario-mario-journey-')));
const MARIO = 'mario@example.test';
const CRON = 'journey-cron-secret';
process.env.CRON_SECRET = CRON;
process.env.MARIO_PHONE = '+15005550006'; // Twilio's magic sender: a text to it is never delivered

// The wall is "not sure" and the VESA differs from the recorded label reading, so Mario has two items to tick.
const CHECKLIST = {
  tv: { diagonalIn: 55, weightLb: 40, vesa: { width: 200, height: 200 } },
  mount: { type: 'fixed', ratingLb: 100 },
  cablePlan: 'exposed',
  wallMaterial: 'unsure',
  aboveFireplace: false,
  placement: { centerX: 500, centerY: 400, diagonalIn: 55, aspect: [16, 9] },
  wallScale: 10,
  address: { street: '1 Synthetic Way', zip: '94110' },
  accessNotes: 'Synthetic: side door',
  phone: '415-555-0100',
  consents: { drill: true, estimate: true, policy: true },
};

const api = (page: Page, path: string, method: string, body?: unknown) =>
  page.evaluate(
    async ([p, m, b]) => {
      const res = await fetch(p as string, { method: m as string, headers: { 'content-type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) });
      return { status: res.status, data: await res.json() };
    },
    [path, method, body] as const,
  );

async function signInCustomer(page: Page, email: string): Promise<string> {
  await page.goto(BASE);
  await page.fill('input[name=email]', email);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/job\/job_/);
  return page.url().split('/job/')[1]!.split('/')[0]!;
}

// The server allows one sign-in code a minute per email, so a profile waits out the minute after the last request.
let lastCodeAt = 0;
async function waitForCodeWindow(): Promise<void> {
  const wait = lastCodeAt + 61_000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCodeAt = Date.now();
}

async function journey(browser: Browser, profile: string): Promise<void> {
  const OUT = join(ROOT_OUT, profile.replace(/\W+/g, '-').toLowerCase());
  await mkdir(OUT, { recursive: true });
  const { defaultBrowserType: _engine, ...phone } = devices[profile]!;
  const hideToolbar = () => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'astro-dev-toolbar { display: none !important; }';
      document.head.append(style);
    });
  };
  const errors: string[] = [];

  // 1. Mario signs in by emailed code; a wrong code is refused; setup opens booking.
  const marioContext = await browser.newContext(phone);
  await marioContext.addInitScript(hideToolbar);
  const mario = await marioContext.newPage();
  mario.on('pageerror', (e) => errors.push(e.message));
  await mario.goto(`${BASE}/signin?role=mario&next=/mario/inbox`);
  await waitForCodeWindow();
  await mario.fill('#request input[name=email]', MARIO);
  await mario.click('#request button[type=submit]');
  await mario.locator('#verify:not([hidden])').waitFor();
  await mario.fill('#verify input[name=code]', '000000');
  await mario.click('#verify button[type=submit]');
  await mario.getByText('That code did not work').waitFor();
  assert.equal(new URL(mario.url()).pathname, '/signin', 'a wrong code does not sign in');
  const refusedBrief = await marioContext.request.get(`${BASE}/api/mario/jobs`);
  assert.equal(refusedBrief.status(), 401, 'no session yet');
  // Sandbox rate limit: one code a minute, so this profile's real sign-in reuses the code just requested.
  const sent = await marioContext.request.get(`${BASE}/api/auth/sandbox-code?email=${encodeURIComponent(MARIO)}`);
  await mario.fill('#verify input[name=code]', ((await sent.json()) as { code: string }).code);
  await mario.click('#verify button[type=submit]');
  await mario.waitForURL(`${BASE}/mario/inbox`);
  assert.equal((await api(mario, '/api/mario/onboarding', 'POST')).status, 200);
  assert.equal((await api(mario, '/api/mario/sandbox-complete', 'POST')).status, 200);
  const allWeek = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '08:00', end: '20:00' }));
  assert.equal((await api(mario, '/api/mario/availability', 'PUT', { windows: allWeek, blockedDates: [], serviceZips: ['94110'] })).status, 200);
  await mario.reload();
  // The dev server keeps jobs between profiles, so the second profile's inbox is not empty.
  await mario.waitForFunction(() => document.querySelector('#inbox-status')?.textContent !== 'Loading.');
  await mario.screenshot({ path: join(OUT, '01-mario-inbox-before.png'), fullPage: true });

  // 2. A customer photographs the wall, fills the checklist and books with a good card.
  const customerContext = await browser.newContext(phone);
  await customerContext.addInitScript(hideToolbar);
  const page = await customerContext.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const jobId = await signInCustomer(page, `journey-${Date.now()}@example.test`);
  const dir = await mkdtemp(join(tmpdir(), 'call-mario-mario-media-'));
  const photo = join(dir, 'photo.jpg');
  await writeFile(photo, await phoneJpeg(page, generateWallImage(800, 600).png, false));
  for (const kind of ['wall', 'room', 'outlet']) {
    await page.setInputFiles(`input[name=photo-${kind}]`, photo);
    await page.locator(`[data-slot=${kind}][data-done=true]`).waitFor();
  }
  assert.equal((await api(page, `/api/jobs/${jobId}`, 'PUT', CHECKLIST)).status, 200);
  await page.goto(`${BASE}/job/${jobId}/book`);
  await page.locator('#slots button').first().click();
  await page.locator('#checkout:not([hidden])').waitFor();
  await page.click('#confirm');
  await page.getByRole('heading', { name: 'Waiting for Mario to accept' }).waitFor();

  // 3. The scheduled alert run is closed without the cron secret and sends with it.
  assert.equal((await customerContext.request.get(`${BASE}/api/schedules/alerts`)).status(), 401);
  const alerts = await customerContext.request.get(`${BASE}/api/schedules/alerts`, { headers: { authorization: `Bearer ${CRON}` } });
  assert.equal(alerts.status(), 200);
  assert.ok(((await alerts.json()) as { sent: number }).sent >= 4, 'Mario and the customer were alerted by text and email');

  // 4. Mario's inbox lists the job with its ZIP; the brief shows everything and Accept starts locked.
  await mario.goto(`${BASE}/mario/inbox`);
  await mario.locator(`[data-job="${jobId}"]`).waitFor();
  assert.match((await mario.locator(`[data-job="${jobId}"]`).innerText()), /ZIP 94110/);
  assert.ok(!(await mario.locator('#jobs').innerText()).includes('Synthetic Way'), 'the inbox never shows the address');
  await mario.screenshot({ path: join(OUT, '02-mario-inbox.png'), fullPage: true });
  await mario.locator(`[data-job="${jobId}"] a`).click();
  await mario.locator('#brief:not([hidden])').waitFor();
  await mario.locator('[data-testid=summary]').waitFor();
  assert.match(await mario.locator('[data-testid=address]').innerText(), /1 Synthetic Way, ZIP 94110/);
  assert.equal(await mario.locator('[data-testid=payment]').getAttribute('data-state'), 'held');
  assert.match(await mario.locator('[data-testid=wall]').innerText(), /Likely plaster, confidence 60%/);
  assert.match(await mario.locator('[data-testid=difficulty]').innerText(), /\d of 5/);
  assert.equal(await mario.locator('#roadmap li').count(), 8);
  assert.ok((await mario.locator('#tools li').count()) >= 5);
  await mario.locator('#gallery img').first().waitFor();
  const loaded = await mario.locator('#gallery img').evaluateAll((imgs) => (imgs as HTMLImageElement[]).map((i) => i.complete && i.naturalWidth > 0));
  assert.ok(loaded.length >= 3 && loaded.every(Boolean), 'the gallery shows the customer photos');
  assert.equal(await mario.locator('#accept').isDisabled(), true, 'Accept is locked while flags are unticked');
  assert.equal(await mario.locator('[data-flag]').count(), 2);
  await mario.screenshot({ path: join(OUT, '03-mario-brief-locked.png'), fullPage: true });
  assert.equal((await api(mario, `/api/mario/jobs/${jobId}/accept`, 'POST')).status, 409, 'the server refuses too');

  // 5. Media is private: no session or the wrong person gets nothing.
  const mediaUrl = await mario.locator('#gallery img').first().getAttribute('src');
  const anonymous = await browser.newContext(phone);
  assert.equal((await anonymous.request.get(`${BASE}${mediaUrl}`)).status(), 401);
  assert.equal((await customerContext.request.get(`${BASE}${mediaUrl}`)).status(), 404);
  const own = await marioContext.request.get(`${BASE}${mediaUrl}`);
  assert.equal(own.headers()['cache-control'], 'private, no-store');
  await anonymous.close();

  // 6. Mario ticks both items, accepts, and the customer's page shows it.
  for (const box of await mario.locator('[data-flag]').all()) {
    await box.check();
    await mario.waitForFunction(() => document.querySelector('#action-note') !== null);
  }
  await mario.waitForFunction(() => !document.querySelector<HTMLButtonElement>('#accept')!.disabled);
  await mario.screenshot({ path: join(OUT, '04-mario-brief-ticked.png'), fullPage: true });
  await mario.click('#accept');
  await mario.locator('#finish:not([hidden])').waitFor();
  assert.equal(await mario.locator('[data-testid=payment]').getAttribute('data-state'), 'captured');
  await page.reload();
  await page.getByRole('heading', { name: 'Mario accepted' }).waitFor();

  // 7. Completion: a photo with GPS in it is re-encoded on the phone and accepted; Complete pays Mario.
  assert.equal(await mario.locator('#complete').isDisabled(), true, 'Complete waits for a completion photo');
  const withGps = join(dir, 'done-gps.jpg');
  await writeFile(withGps, await phoneJpeg(mario, generateWallImage(800, 600).png, true));
  await mario.setInputFiles('#completion-file', withGps);
  await mario.waitForFunction(() => document.querySelector('#completion-count')?.textContent?.startsWith('1 '));
  assert.equal(await mario.locator('#finish-note').innerText(), '');
  await mario.screenshot({ path: join(OUT, '05-mario-complete.png'), fullPage: true });
  await mario.click('#complete');
  await mario.waitForFunction(() => document.querySelector('[data-testid=payment]')?.getAttribute('data-state') === 'paid_out');
  await mario.screenshot({ path: join(OUT, '06-mario-paid.png'), fullPage: true });
  assert.match(await mario.locator('#finish-note').innerText(), /is on its way/);

  assert.equal(errors.length, 0, errors.join('; '));
  await marioContext.close();
  await customerContext.close();
  console.log(`mario journey passed on ${profile}; evidence in ${OUT}`);
}

let stop = () => {};
try {
  stop = await startServer();
  const browser = await chromium.launch({ executablePath: await chromiumPath() });
  for (const profile of ['iPhone 13', 'Pixel 7']) await journey(browser, profile);
  await browser.close();
} finally {
  stop();
}
