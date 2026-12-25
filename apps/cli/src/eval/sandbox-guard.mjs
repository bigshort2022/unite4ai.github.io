import { access } from 'node:fs/promises';
import { dirname } from 'node:path';
import { sweepLeases } from './sandbox-recovery.mjs';

// The parent arms this guard before create. An unacknowledged EOF means the
// supervisor died or cleanup was not confirmed. Durable leases remain for the
// scheduled reaper if Docker or this short-lived guard is unavailable.
const [leasePath] = process.argv.slice(2);
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; if (input === 'done\n') process.exit(0); });
process.stdin.on('end', async () => {
  const deadline = Date.now() + 35_000;
  do {
    try {
      await sweepLeases(dirname(leasePath));
      try { await access(leasePath); } catch (error) { if (error.code === 'ENOENT') return; }
    } catch { /* A durable lease permits a later recovery attempt. */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  } while (Date.now() < deadline);
});
process.stdout.write('ready\n');
