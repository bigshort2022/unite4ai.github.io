import { getCollection } from 'astro:content';
import { summarizePreference } from '@unite4ai/core/preferences';
import { validatePreferences } from '@unite4ai/core/validate-preferences';

/** Load subjective public records; reject dangling setup references before rendering. */
export async function loadPreferences() {
  const [preferences, models, benchmarks, runs] = await Promise.all([
    getCollection('preferences'), getCollection('models'), getCollection('benchmarks'), getCollection('evals'),
  ]);
  const records = preferences.map(({ id, data }) => ({ id, data }));
  const problems = validatePreferences(records, {
    models: new Set(models.map(({ id }) => id)),
    benchmarks: new Map(benchmarks.map(({ id, data }) => [id, data])),
    results: new Map(runs.map(({ id, data }) => [id, data])),
  }, new Date().toISOString().slice(0, 10));
  if (problems.length) throw new Error(`Invalid preference evidence:\n${problems.join('\n')}`);
  return records.sort((a, b) => a.id.localeCompare(b.id, 'en')).map((entry) => ({
    ...entry,
    summary: summarizePreference(entry.data.item_counts),
  }));
}
