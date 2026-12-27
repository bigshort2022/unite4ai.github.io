import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { parentPort, workerData } from 'node:worker_threads';
import { CHANGES, CONFIRMED, LOST, OK, REFUSED, STATUS } from './replica.mjs';

const { command, shared } = workerData;
const pending = ['ready'];

function changed() {
  Atomics.add(shared, CHANGES, 1);
  Atomics.notify(shared, CHANGES);
}

function stop(status) {
  Atomics.compareExchange(shared, STATUS, OK, status);
  changed();
}

// Its own process group, so giving up on it also ends anything the command started.
const child = spawn('sh', ['-c', command], { stdio: ['pipe', 'pipe', 'inherit'], detached: true });
child.on('error', () => stop(LOST));
child.stdin.on('error', () => stop(LOST));
child.on('close', () => stop(LOST));
createInterface({ input: child.stdout }).on('line', (reply) => {
  // Anything but the exact next confirmation means the two histories differ.
  if (reply !== pending.shift()) return stop(REFUSED);
  Atomics.add(shared, CONFIRMED, 1);
  changed();
});

parentPort.on('message', (line) => {
  if (line === null) {
    parentPort.close();
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    return;
  }
  pending.push(`ok ${createHash('sha256').update(line).digest('hex')}`);
  child.stdin.write(`${line}\n`);
});
