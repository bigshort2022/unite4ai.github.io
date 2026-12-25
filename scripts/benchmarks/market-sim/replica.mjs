import { Worker } from 'node:worker_threads';

// Shared slots. CHANGES moves on every update, so a wait can never miss one.
export const [CHANGES, CONFIRMED, STATUS] = [0, 1, 2];
export const [OK, LOST, REFUSED] = [0, 1, 2];

/**
 * Start a follower command (see `follow` in market-sim.mjs) and return a blocking link to it.
 * The journal is synchronous, so a worker thread runs the command while the writer waits.
 * Throws if the follower does not report ready.
 */
export function connectReplica(command, { startMs = 15_000, replyMs = 2_000 } = {}) {
  const shared = new Int32Array(new SharedArrayBuffer(12));
  const worker = new Worker(new URL('./replica-worker.mjs', import.meta.url), { workerData: { command, shared } });
  worker.unref();
  let expected = 1; // The first confirmation is the follower's "ready".

  function settle(timeoutMs = replyMs) {
    const deadline = performance.now() + timeoutMs;
    for (;;) {
      const seen = Atomics.load(shared, CHANGES);
      const status = Atomics.load(shared, STATUS);
      if (status === REFUSED) throw new Error('Follower refused the journal: fenced or inconsistent');
      if (Atomics.load(shared, CONFIRMED) >= expected) return true;
      const left = deadline - performance.now();
      if (status === LOST || left <= 0) {
        worker.postMessage(null);
        return false;
      }
      Atomics.wait(shared, CHANGES, seen, left);
    }
  }

  if (!settle(startMs)) throw new Error('Follower did not start');
  return {
    send(line) {
      expected++;
      worker.postMessage(line);
    },
    settle,
  };
}
