import { spawn } from 'node:child_process';

// The parent waits for readiness before issuing Docker create. EOF without "done"
// means the supervisor died or could not confirm cleanup. Only this unique name is touched.
const [docker, endpoint, name] = process.argv.slice(2);
let done = false;
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; if (input === 'done\n') { done = true; process.exit(0); } });
process.stdin.on('end', async () => {
  if (done) return;
  // A create request can still be in flight after its caller dies. Retry until the
  // named container is removed or the create command's 30-second deadline has elapsed.
  const deadline = Date.now() + 35_000;
  do {
    const removed = await new Promise((resolve) => {
      const child = spawn(docker, ['--host', endpoint, 'rm', '-f', name], { stdio: 'ignore' });
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
      child.once('error', () => { clearTimeout(timer); resolve(false); });
      child.once('close', (code) => { clearTimeout(timer); resolve(code === 0); });
    });
    if (removed) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  } while (Date.now() < deadline);
});
process.stdout.write('ready\n');
