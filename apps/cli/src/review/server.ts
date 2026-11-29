import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportReview, type ExportRequest } from './export.ts';
import { ReviewStore } from './store.ts';
import { validatePack } from './validation.ts';

export type ReviewServerOptions = { packPath: string; reviewer: string; root?: string; splitManifestPath?: string; splitManifestSha256?: string };
export type ReviewServer = { url: string; stop(): void };
const ui = join(dirname(fileURLToPath(import.meta.url)), 'ui');
const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/** Starts a single-user local server. The caller owns its lifetime. */
export async function startReviewServer(options: ReviewServerOptions): Promise<ReviewServer> {
  const packPath = resolve(options.packPath);
  const pack = validatePack(JSON.parse(await readFile(packPath, 'utf8')));
  if (typeof options.reviewer !== 'string' || !options.reviewer.trim() || options.reviewer.length > 100) throw new Error('A reviewer pseudonym is required');
  if (Boolean(options.splitManifestPath) !== Boolean(options.splitManifestSha256)) throw new Error('Split manifest path and SHA-256 pin must be supplied together');
  if (options.splitManifestSha256 && !/^[a-f0-9]{64}$/.test(options.splitManifestSha256)) throw new Error('Invalid split manifest SHA-256 pin');
  const lineage = options.splitManifestPath && options.splitManifestSha256
    ? { bytes: await readFile(resolve(options.splitManifestPath)), expectedSha256: options.splitManifestSha256 }
    : undefined;
  const directory = join(resolve(options.root ?? process.cwd()), '.agent', 'evals');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const directoryStat = await lstat(directory);
  const uid = process.getuid?.();
  if (uid === undefined || !directoryStat.isDirectory() || directoryStat.isSymbolicLink() || directoryStat.uid !== uid || (directoryStat.mode & 0o022) !== 0) throw new Error('Unsafe review directory');
  const directoryHandle = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const opened = await directoryHandle.stat();
    if (!opened.isDirectory() || opened.uid !== uid || opened.dev !== directoryStat.dev || opened.ino !== directoryStat.ino || (opened.mode & 0o022) !== 0) throw new Error('Unsafe review directory');
    await directoryHandle.chmod(0o700);
  } finally {
    await directoryHandle.close();
  }
  const name = createHash('sha256').update(JSON.stringify([packPath, options.reviewer])).digest('hex');
  const token = randomBytes(32).toString('hex');
  const tokenBytes = Buffer.from(token);
  const assets = new Map(await Promise.all([
    ['/', 'index.html', 'text/html; charset=utf-8'],
    ['/style.css', 'style.css', 'text/css; charset=utf-8'],
    ['/app.js', 'app.js', 'text/javascript; charset=utf-8'],
  ].map(async ([path, file, type]) => [path, { content: await readFile(join(ui, file)), type }] as const)));
  const store = new ReviewStore(join(directory, `review-${name}.sqlite`), pack, options.reviewer);
  let deleted = false;
  let port = 0;
  const response = (body: BodyInit | null, status = 200, extra: Record<string, string> = {}) => new Response(body, { status, headers: { ...headers, ...extra } });
  const json = (value: unknown, status = 200) => response(JSON.stringify(value), status, { 'Content-Type': 'application/json; charset=utf-8' });
  const server = Bun.serve({
    hostname: '127.0.0.1', port: 0, maxRequestBodySize: 65536, idleTimeout: 10,
    async fetch(request) {
      const host = `127.0.0.1:${port}`;
      const origin = `http://${host}`;
      if (request.headers.get('host') !== host || (request.headers.has('origin') && request.headers.get('origin') !== origin) || request.headers.get('sec-fetch-site') === 'cross-site') return response('Forbidden', 403);
      const path = new URL(request.url).pathname;
      const asset = assets.get(path);
      if (request.method === 'GET' && asset) return response(asset.content, 200, { 'Content-Type': asset.type });
      if (!path.startsWith('/api/')) return response('Not found', 404);
      const supplied = Buffer.from(request.headers.get('x-review-token') ?? '');
      if (supplied.length !== tokenBytes.length || !timingSafeEqual(supplied, tokenBytes)) return response('Forbidden', 403);
      if (deleted) return json({ error: 'This local review has been deleted.' }, 410);
      if (request.method === 'GET' && path === '/api/state') return json(store.state());
      if (request.method !== 'POST') return response('Not found', 404);
      if (request.headers.get('origin') !== origin || !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return response('Forbidden', 403);
      try {
        const length = Number(request.headers.get('content-length') ?? '0');
        if (!Number.isFinite(length) || length > 65536) return response('Request too large', 413);
        const text = await request.text();
        if (Buffer.byteLength(text) > 65536) return response('Request too large', 413);
        const body: unknown = JSON.parse(text);
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Invalid request' }, 400);
        const data = body as Record<string, unknown>;
        if (path === '/api/vote') {
          if (typeof data.itemId !== 'string' || ![null, 'A', 'B', 'tie', 'neither', 'skip'].includes(data.choice as string | null)) return json({ error: 'Invalid choice' }, 400);
          store.vote(data.itemId, data.choice as 'A' | 'B' | 'tie' | 'neither' | 'skip' | null);
          return json({ ok: true });
        }
        if (path === '/api/reveal') return json({ runs: pack.runs.map(({ id, model }) => ({ id, model })), items: store.privateData().items.map(({ id, swap }) => ({ id, swap })) });
        if (path === '/api/export') {
          if ((data.kind !== 'aggregate' && data.kind !== 'training') || typeof data.consent !== 'boolean' || typeof data.rights !== 'string') return json({ error: 'Invalid export request' }, 400);
          const result = exportReview(store.privateData(), data as ExportRequest, lineage);
          return response(JSON.stringify(result, null, 2), 200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="review-${data.kind}.json"` });
        }
        if (path === '/api/delete') { store.delete(); deleted = true; return json({ ok: true }); }
        return response('Not found', 404);
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Request failed' }, 400);
      }
    },
  });
  if (server.port === undefined) {
    server.stop(true);
    store.close();
    throw new Error('Local review server did not bind a TCP port');
  }
  port = server.port;
  return { url: `http://127.0.0.1:${port}/#token=${token}`, stop() { server.stop(true); if (!deleted) { store.close(); deleted = true; } } };
}

export const REVIEW_USAGE = 'usage: unite4ai review --pack <private-pack.json> --reviewer <pseudonym> [--split-manifest <path> --split-manifest-sha256 <sha256>]\nStarts a local-only review server. Training export requires the separately pinned split manifest. Stop with Ctrl-C.';

/** CLI entrypoint: starts the server and keeps the Bun process alive until interrupted. */
export async function runReviewCommand(args: string[]): Promise<ReviewServer | undefined> {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) { console.log(REVIEW_USAGE); return; }
  let packPath = '';
  let reviewer = '';
  let splitManifestPath = '';
  let splitManifestSha256 = '';
  for (let i = 0; i < args.length; i += 2) {
    const value = args[i + 1];
    if (!value || value.startsWith('--')) throw new Error(REVIEW_USAGE);
    if (args[i] === '--pack' && !packPath) packPath = value;
    else if (args[i] === '--reviewer' && !reviewer) reviewer = value;
    else if (args[i] === '--split-manifest' && !splitManifestPath) splitManifestPath = value;
    else if (args[i] === '--split-manifest-sha256' && !splitManifestSha256) splitManifestSha256 = value;
    else throw new Error(REVIEW_USAGE);
  }
  if (!packPath || !reviewer) throw new Error(REVIEW_USAGE);
  const server = await startReviewServer({ packPath, reviewer, splitManifestPath: splitManifestPath || undefined, splitManifestSha256: splitManifestSha256 || undefined });
  console.log(`Local review — not published: ${server.url}\nStop with Ctrl-C. Local data is not encrypted.`);
  return server;
}
