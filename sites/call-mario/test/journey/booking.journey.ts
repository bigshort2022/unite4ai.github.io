// Mobile journey for the booking pages: Mario's setup, then a customer picks, holds and books, is declined, books again, hits
// "payment needed" and pays again. Fake payments, synthetic media; no real card, key or address.
// Source: the review's booking-page-journey scenario and docs/requests.md R08-R14.
// Run: npm run journey:booking  (starts astro dev on JOURNEY_PORT, default 4399; evidence goes to JOURNEY_OUT).
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, type Browser, type Page } from 'playwright-core';
import { generateWallImage } from '../../src/lib/media/synthetic.ts';
import { BASE, chromiumPath, phoneJpeg, startServer } from './shared.ts';

const ROOT_OUT = process.env.JOURNEY_OUT ?? (await mkdtemp(join(tmpdir(), 'call-mario-booking-journey-')));
const MARIO = 'mario@example.test';

const CHECKLIST = {
  tv: { diagonalIn: 55, weightLb: 40, vesa: { width: 200, height: 200 } },
  mount: { type: 'fixed', ratingLb: 100 },
  cablePlan: 'exposed',
  wallMaterial: 'drywall',
  aboveFireplace: false,
  placement: { centerX: 500, centerY: 400, diagonalIn: 55, aspect: [16, 9] },
  wallScale: 10,
  address: { street: '1 Synthetic Way', zip: '94110' },
  accessNotes: 'Synthetic: side door',
  phone: '415-555-0100',
  consents: { drill: true, estimate: true, policy: true },
};

async function signIn(page: Page, email: string): Promise<string> {
  await page.goto(BASE);
  await page.fill('input[name=email]', email);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/job\/job_/);
  return page.url().split('/job/')[1]!.split('/')[0]!;
}

const api = (page: Page, path: string, method: string, body?: unknown) =>
  page.evaluate(
    async ([p, m, b]) => {
      const res = await fetch(p as string, { method: m as string, headers: { 'content-type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) });
      return { status: res.status, data: await res.json() };
    },
    [path, method, body] as const,
  );

async function journey(browser: Browser, profile: string): Promise<void> {
  const OUT = join(ROOT_OUT, profile.replace(/\W+/g, '-').toLowerCase());
  await mkdir(OUT, { recursive: true });
  const { defaultBrowserType: _engine, ...phone } = devices[profile]!;
  // The dev server's toolbar would cover parts of the kept screenshots.
  const hideToolbar = () => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'astro-dev-toolbar { display: none !important; }';
      document.head.append(style);
    });
  };
  const errors: string[] = [];

  // 1. Mario's setup: windows, ZIPs and payouts. Reopening the page shows what he saved.
  const marioContext = await browser.newContext(phone);
  await marioContext.addInitScript(hideToolbar);
  const mario = await marioContext.newPage();
  mario.on('pageerror', (e) => errors.push(e.message));
  await signIn(mario, MARIO);
  // The dev server keeps its data between profiles, so start each from an empty week.
  assert.equal((await api(mario, '/api/mario/availability', 'PUT', { windows: [], blockedDates: [], serviceZips: [] })).status, 200);
  await mario.goto(`${BASE}/mario/setup`);
  await mario.waitForFunction(() => document.querySelector('#account-status')?.textContent);
  await mario.screenshot({ path: join(OUT, '01-mario-setup-empty.png'), fullPage: true });
  for (const day of [1, 2]) await mario.check(`[data-day="${day}"]`);
  await mario.fill('[data-start="2"]', '10:00');
  await mario.fill('[data-end="2"]', '14:00');
  await mario.fill('[name=zips]', '94110, 94103');
  await mario.fill('[name=blocked]', '2031-01-01');
  await mario.click('#availability button[type=submit]');
  await mario.getByText('Saved.').waitFor();
  await mario.click('#onboard');
  await mario.waitForURL(/fake_onboarding/);
  await mario.goto(`${BASE}/mario/setup`);
  await mario.waitForFunction(() => document.querySelector('#account-status')?.textContent); // the button shows only once the status is known
  if (await mario.locator('#sandbox-complete').isVisible()) await mario.click('#sandbox-complete'); // already finished on the second profile
  await mario.waitForFunction(() => document.querySelector('#account-status')?.textContent?.includes('Customers can book you'));
  await mario.reload();
  await mario.waitForFunction(() => document.querySelector<HTMLInputElement>('[name=zips]')?.value.includes('94103'));
  assert.equal(await mario.isChecked('[data-day="1"]'), true, 'Monday stays checked after reopening');
  assert.equal(await mario.isChecked('[data-day="0"]'), false);
  assert.equal(await mario.inputValue('[data-start="2"]'), '10:00');
  assert.equal(await mario.inputValue('[data-end="2"]'), '14:00');
  assert.equal(await mario.inputValue('[name=blocked]'), '2031-01-01');
  await mario.screenshot({ path: join(OUT, '02-mario-setup-saved.png'), fullPage: true });
  // Saving again without touching anything keeps everything.
  await mario.click('#availability button[type=submit]');
  await mario.getByText('Saved.').waitFor();
  const kept = await api(mario, '/api/mario/availability', 'GET');
  assert.equal(kept.data.windows.length, 2);
  assert.deepEqual(kept.data.serviceZips, ['94110', '94103']);
  // Open all week so a slot exists whatever day the journey runs.
  const allWeek = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '08:00', end: '20:00' }));
  assert.equal((await api(mario, '/api/mario/availability', 'PUT', { windows: allWeek, blockedDates: [], serviceZips: ['94110'] })).status, 200);

  // 2. A customer with a ready job: three photos and a complete checklist.
  const customerContext = await browser.newContext(phone);
  await customerContext.addInitScript(hideToolbar);
  const page = await customerContext.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  const jobId = await signIn(page, 'journey@example.test');
  const dir = await mkdtemp(join(tmpdir(), 'call-mario-booking-media-'));
  const photo = join(dir, 'photo.jpg');
  await writeFile(photo, await phoneJpeg(page, generateWallImage(800, 600).png, false));
  for (const kind of ['wall', 'room', 'outlet']) {
    await page.setInputFiles(`input[name=photo-${kind}]`, photo);
    await page.locator(`[data-slot=${kind}][data-done=true]`).waitFor();
  }
  assert.equal((await api(page, `/api/jobs/${jobId}`, 'PUT', CHECKLIST)).status, 200);

  // 3. Pick a time, hold it, fail a card, then book with a good one (a double tap sends one request).
  await page.goto(`${BASE}/job/${jobId}/book`);
  await page.locator('#slots button').first().waitFor();
  await page.screenshot({ path: join(OUT, '03-pick-a-time.png'), fullPage: true });
  await page.locator('#slots button').first().click();
  await page.locator('#checkout:not([hidden])').waitFor();
  await page.screenshot({ path: join(OUT, '04-held.png'), fullPage: true });
  await page.selectOption('#card', 'pm_card_chargeDeclined');
  await page.click('#confirm');
  await page.waitForFunction(() => document.querySelector('#checkout-error')?.textContent?.includes('declined'));
  assert.equal(await page.locator('#confirm').isDisabled(), false, 'a declined card can be tried again');
  await page.selectOption('#card', 'pm_card_visa');
  // The book response is held for 2.5 s, longer than two countdown ticks; a second tap in that time must send nothing.
  let bookRequests = 0;
  await page.route('**/api/jobs/*/book', async (route) => {
    bookRequests++;
    await new Promise((r) => setTimeout(r, 2500));
    await route.continue();
  });
  await page.locator('#confirm').click();
  await page.waitForTimeout(1600);
  assert.equal(await page.locator('#confirm').isDisabled(), true, 'Book stays disabled while the request runs, across countdown ticks');
  await page.locator('#confirm').click({ force: true });
  await page.getByRole('heading', { name: 'Waiting for Mario to accept' }).waitFor();
  assert.equal(bookRequests, 1, 'two taps sent one book request');
  await page.unroute('**/api/jobs/*/book');
  await page.screenshot({ path: join(OUT, '05-waiting-for-mario.png'), fullPage: true });

  // 4. Mario declines: the page offers new times and a new booking goes through on the same job.
  assert.equal((await api(mario, `/api/mario/jobs/${jobId}/decline`, 'POST')).status, 200);
  await page.reload();
  await page.getByRole('heading', { name: 'Mario could not take this job' }).waitFor();
  assert.equal(await page.locator('#cancel').isVisible(), false, 'a declined job has nothing to cancel');
  await page.locator('#slots button').first().click();
  await page.locator('#checkout:not([hidden])').waitFor();
  await page.selectOption('#card', 'pm_fake_captureFails');
  await page.click('#confirm');
  await page.getByRole('heading', { name: 'Waiting for Mario to accept' }).waitFor();
  await page.screenshot({ path: join(OUT, '06-booked-again.png'), fullPage: true });

  // 5. The card fails when Mario accepts: the page takes a new card and finishes the booking.
  assert.equal((await api(mario, `/api/mario/jobs/${jobId}/accept`, 'POST')).data.state, 'payment_needed');
  await page.reload();
  await page.getByRole('heading', { name: 'Payment needed' }).waitFor();
  await page.locator('#pay:not([hidden])').waitFor();
  assert.equal(await page.locator('#reschedule').isVisible(), false, 'no reschedule while payment is needed');
  await page.screenshot({ path: join(OUT, '07-payment-needed.png'), fullPage: true });
  await page.click('#pay-now');
  await page.getByRole('heading', { name: 'Mario accepted' }).waitFor();
  assert.equal(await page.locator('#pay').isHidden(), true);
  await page.screenshot({ path: join(OUT, '08-accepted.png'), fullPage: true });

  assert.equal(errors.length, 0, errors.join('; '));
  await marioContext.close();
  await customerContext.close();
  console.log(`booking journey passed on ${profile}; evidence in ${OUT}`);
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
