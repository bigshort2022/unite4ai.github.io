#!/usr/bin/env bun
import { open, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
let port;
let staticDir;
for (let i = 0; i < args.length; i += 2) {
  const flag = args[i];
  const value = args[i + 1];
  if (flag === '--port' && port === undefined && value !== undefined && /^\d+$/.test(value)) {
    port = Number(value);
  } else if (flag === '--static-dir' && staticDir === undefined && value && !value.startsWith('--')) {
    staticDir = resolve(value);
  } else {
    console.error('Usage: bun scripts/agent/candidate-server.mjs --port PORT --static-dir DIR');
    process.exit(2);
  }
}
if (!Number.isInteger(port) || port < 0 || port > 65535 || staticDir === undefined) {
  console.error('Usage: bun scripts/agent/candidate-server.mjs --port PORT --static-dir DIR');
  process.exit(2);
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

async function readStatic(pathname, allowDirectory = true) {
  try {
    const decoded = decodeURIComponent(pathname);
    if (!decoded.startsWith('/') || decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').includes('..')) return null;
    const root = await realpath(staticDir);
    let file = await realpath(resolve(root, `.${decoded}`));
    const contained = (path) => {
      const fromRoot = relative(root, path);
      return fromRoot && fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot);
    };
    if (!contained(file)) return null;
    let typePath = pathname;
    if ((await stat(file)).isDirectory()) {
      if (!allowDirectory) return null;
      file = await realpath(resolve(file, 'index.html'));
      if (!contained(file)) return null;
      typePath = 'index.html';
    }
    const handle = await open(file, 'r');
    try {
      if (!(await handle.stat()).isFile()) return null;
      return { content: await handle.readFile(), typePath };
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

const server = Bun.serve({
  hostname: '127.0.0.1',
  port,
  async fetch(request) {
    const head = request.method === 'HEAD';
    if (request.method !== 'GET' && !head) {
      return new Response('Method Not Allowed\n', { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    const url = new URL(request.url);
    if (url.pathname === '/healthz' && !url.search) {
      const healthy = await readStatic('/index.html', false) !== null;
      return new Response(head ? null : healthy ? 'ok\n' : 'unavailable\n', {
        status: healthy ? 200 : 503,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const result = await readStatic(pathname);
    if (result === null) return new Response(head ? null : 'Not Found\n', { status: 404 });
    return new Response(head ? null : result.content, {
      headers: {
        'content-type': mimeTypes[extname(result.typePath).toLowerCase()] || 'application/octet-stream',
        'content-length': String(result.content.length),
        'x-content-type-options': 'nosniff',
      },
    });
  },
});
console.log(JSON.stringify({ host: '127.0.0.1', port: server.port }));
