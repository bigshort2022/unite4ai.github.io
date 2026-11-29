import { constants } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { CONTENT_ID, EVAL_RESULT_MAX_BYTES, preferenceResultSchema } from '@unite4ai/schema';
import type { PreferenceEntry } from './validate-preferences.ts';

/** Read only flat, bounded public summaries; raw prompts and votes are never accepted. */
export async function readPreferenceRecords(root: string): Promise<{ records: PreferenceEntry[]; errors: string[] }> {
  const records: PreferenceEntry[] = [];
  const errors: string[] = [];
  const directory = join(root, 'preferences');
  try {
    if (!(await lstat(directory)).isDirectory()) return { records, errors: ['preferences: must be a real directory'] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') errors.push('preferences: cannot read directory');
    return { records, errors };
  }
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch { return { records, errors: ['preferences: cannot read directory'] }; }
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const entry of entries) {
    if (entry.isFile() && ['.gitkeep', '.DS_Store'].includes(entry.name)) continue;
    const id = entry.name.endsWith('.json') ? entry.name.slice(0, -5) : '';
    if (!entry.isFile() || !CONTENT_ID.test(id)) {
      errors.push('preferences: only flat JSON records with lowercase IDs are allowed');
      continue;
    }
    let file;
    try {
      file = await open(join(directory, entry.name), constants.O_RDONLY | constants.O_NOFOLLOW);
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > EVAL_RESULT_MAX_BYTES) {
        errors.push(`preferences/${entry.name}: invalid size or type`);
        continue;
      }
      const raw = await file.readFile();
      if (raw.length > EVAL_RESULT_MAX_BYTES) {
        errors.push(`preferences/${entry.name}: exceeds record size limit`);
        continue;
      }
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
      const parsed = preferenceResultSchema.safeParse(data);
      if (!parsed.success) errors.push(`preferences/${entry.name}: invalid preference record`);
      else records.push({ id, data: parsed.data });
    } catch {
      errors.push(`preferences/${entry.name}: cannot read or parse record`);
    } finally {
      await file?.close();
    }
  }
  return { records, errors };
}
