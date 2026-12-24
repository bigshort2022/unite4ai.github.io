import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Source: found by the mobile journey: a Buffer call at the top of media-rules.ts broke the photo page in the browser,
// because the phone script imports the size limits from it. Modules the browser scripts import must load without Node globals.

const CLIENT_IMPORTS = ['src/lib/capture/reencode.ts', 'src/lib/capture/geometry.ts', 'src/lib/capture/media-rules.ts'];

for (const file of CLIENT_IMPORTS) {
  test(`${file} loads where Buffer does not exist`, () => {
    const url = pathToFileURL(join(import.meta.dirname, '..', file)).href;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', `delete globalThis.Buffer; await import(${JSON.stringify(url)}); console.log('loaded')`], { encoding: 'utf8', timeout: 120_000 });
    assert.equal(out.trim(), 'loaded');
  });
}
