import { sweepLeases } from './sandbox-recovery.mjs';

// A missing container stays recorded: a delayed Docker create can still arrive.
try {
  await sweepLeases(process.argv[2]);
} catch (error) {
  console.error('Sandbox recovery sweep failed:', error);
  process.exitCode = 1;
}
