import { constants } from 'node:fs';
import { lstat, mkdir, open } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/**
 * `.agent/evals` under `root`, created or restricted to its owner. Earlier runners created it
 * readable by others, so that is tightened; a link, another owner's directory or one that
 * others could write to is refused.
 */
export async function privateEvalsDirectory(root: string): Promise<string> {
  const directory = join(resolve(root), '.agent', 'evals');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const unsafe = () => new Error(`Unsafe private directory ${directory}: it must be a real directory that you own and only you can write to`);
  const found = await lstat(directory);
  const uid = process.getuid?.();
  if (uid === undefined || !found.isDirectory() || found.uid !== uid || (found.mode & 0o022) !== 0) throw unsafe();
  const handle = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const opened = await handle.stat();
    if (opened.uid !== uid || opened.dev !== found.dev || opened.ino !== found.ino || (opened.mode & 0o022) !== 0) throw unsafe();
    await handle.chmod(0o700);
  } finally {
    await handle.close();
  }
  return directory;
}
