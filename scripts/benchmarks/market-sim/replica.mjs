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
  let loss;

  function settle(timeoutMs = replyMs) {
    const start = performance.now();
    const deadline = start + timeoutMs;
    for (;;) {
      const seen = Atomics.load(shared, CHANGES);
      const status = Atomics.load(shared, STATUS);
      if (status === REFUSED) throw new Error('Follower refused the journal: fenced or inconsistent');
      const confirmed = Atomics.load(shared, CONFIRMED);
      if (confirmed >= expected) return true;
      const left = deadline - performance.now();
      if (status === LOST || left <= 0) {
        // Exclude the ready handshake. Report the first missing line even
        // when resume sent an entire prefix before calling settle().
        loss = { reason: status === LOST ? 'disconnected' : 'timeout',
          line: confirmed, waitMs: Math.round(performance.now() - start) };
        // Keep the worker alive until it has terminated a silent follower.
        worker.ref();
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
    loss: () => loss,
  };
}
