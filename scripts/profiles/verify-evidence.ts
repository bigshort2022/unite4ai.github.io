// scripts/profiles/verify-evidence.ts — usage: bun run profile:verify <directory-id>
// Refetches every page evidence URL and confirms its quote is on the page. Network, on demand only.
// PDFs are read with pdftotext and script-built pages with a local Chrome or Chromium, when installed.
// Certificate evidence is not page text: it is listed as MANUAL and re-confirmed with profile:passive.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkQuote, type PageLook } from '../../packages/core/src/profile-checks.ts';

const id = process.argv[2];
if (!id) { console.error('usage: bun run profile:verify <directory-id>'); process.exit(2); }
const profile = JSON.parse(readFileSync(`apps/web/src/content/exchange-profiles/${id}.json`, 'utf8'));
// Some publishers (e.g. SEC EDGAR) refuse requests without a declared User-Agent.
const userAgent = 'unite4ai-profile-verifier/1 (+https://github.com/bigshort2022/unite4ai.github.io)';
const pdftotext = Bun.which('pdftotext');
const chrome = [
  process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  Bun.which('google-chrome'), Bun.which('chromium'), Bun.which('chromium-browser'),
].find((path) => path && existsSync(path));

/** Runs `load` once per key, so pages cited many times are requested once. */
const looks = new Map<string, Promise<PageLook | string>>();
function once(key: string, load: () => Promise<PageLook | string>) {
  if (!looks.has(key)) looks.set(key, load().catch((error: Error) => `unreachable (${error.message})`));
  return looks.get(key)!;
}

const fetched = (url: string, accept: string) => once(`${accept} ${url}`, async () => {
  let res!: Response;
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch(url, { headers: { accept, 'user-agent': userAgent }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
    await Bun.sleep(500 + attempt * 2_000); // be polite to public endpoints
    if (res.status !== 429 && res.status < 500) break;
  }
  if (!res.ok) return `http ${res.status}`;
  const type = res.headers.get('content-type') ?? '';
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (/pdf/i.test(type) || new TextDecoder('latin1').decode(bytes.subarray(0, 5)) === '%PDF-') {
    if (!pdftotext) return 'PDF; install pdftotext to read it';
    const text = Bun.spawnSync([pdftotext, '-', '-'], { stdin: bytes });
    return text.success ? { body: text.stdout.toString(), type: 'text/plain', complete: true } : 'PDF could not be read';
  }
  // HTML may be filled in by scripts, and a negotiated Markdown copy may leave parts out.
  return { body: new TextDecoder().decode(bytes), type, complete: accept === 'text/html' && !/html/i.test(type) };
});

const rendered = (url: string) => once(`rendered ${url}`, async () => {
  const plain = await fetched(url, 'text/html');
  if (typeof plain !== 'string' && plain.complete) return plain;
  if (!chrome) return typeof plain === 'string' ? plain : 'not in the page source; set CHROME_PATH to check the rendered page';
  const data = mkdtempSync(join(tmpdir(), 'u4ai-verify-'));
  try {
    const run = Bun.spawnSync([
      chrome, '--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${data}`,
      '--virtual-time-budget=15000', '--dump-dom', url,
    ], { timeout: 60_000, stderr: 'ignore' });
    const body = run.stdout.toString();
    if (!body.trim()) return 'the browser returned no page';
    // A page that refused the plain request may show the browser a block notice, so absence proves nothing there.
    return { body, type: 'text/html', complete: typeof plain !== 'string' };
  } finally {
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

const counts = { missing: 0, unread: 0 };
const manual: { id: string; url: string }[] = [];
for (const e of profile.evidence) {
  if (e.kind === 'certificate') { manual.push({ id: e.id, url: e.url }); continue; }
  if (!URL.canParse(e.url) || new URL(e.url).protocol !== 'https:') {
    counts.unread++;
    console.log(`UNREAD  ${e.id} ${e.url} not an https URL (not fetched)`);
    continue;
  }
  // Prefer Markdown, then HTML (Markdown copies can drop footers and legal text), then the rendered page.
  const { status, reason } = await checkQuote(e.quote, [
    () => fetched(e.url, 'text/markdown, text/html;q=0.9'),
    () => fetched(e.url, 'text/html'),
    () => rendered(e.url),
  ]);
  if (status !== 'found') counts[status]++;
  console.log(`${status === 'found' ? 'ok     ' : status.toUpperCase().padEnd(7)} ${e.id} ${e.url} ${reason ?? ''}`.trimEnd());
}
if (manual.length) {
  console.log('Not refetched — re-confirm with bun run profile:passive <official-url>:');
  for (const m of manual) console.log(`MANUAL ${m.id} certificate ${m.url}`);
}
console.log(JSON.stringify({ id, evidence: profile.evidence.length, ...counts, manual: manual.length }));
process.exit(counts.missing + counts.unread ? 1 : 0);
