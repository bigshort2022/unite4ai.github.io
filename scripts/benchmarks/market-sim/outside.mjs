import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * Stand-in for the supplier and the chain: effects that survive losing our own process.
 * One operation ID per line. `ensure` looks an operation up before performing it, which is
 * the only safe retry after a lost response.
 */
export function openOutside(path, resuming) {
  // A fresh run creates its record even before any effect. When resuming, a missing file
  // means lost evidence, not "nothing happened": treating it as empty would repeat effects.
  if (!resuming) writeFileSync(path, '', { flag: 'wx', mode: 0o600 });
  const text = readFileSync(path, 'utf8');
  if (text && !text.endsWith('\n')) throw new Error('Truncated outside record');
  const done = new Set(text.split('\n').slice(0, -1));
  return {
    ensure(id) {
      if (done.has(id)) return;
      appendFileSync(path, `${id}\n`, { flush: true });
      done.add(id);
    },
    count: kind => [...done].filter(id => id.startsWith(`${kind}:`)).length,
  };
}
