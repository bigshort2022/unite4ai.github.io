import type { RegistryDatasetRow, RegistryModelRow } from '../src/registry';

// D1's `execute --file` takes no bound parameters, so values are written as SQLite literals.
const text = (value: string) => `'${value.replace(/'/g, "''")}'`;
const json = (value: unknown) => (value === undefined || value === null ? 'NULL' : text(JSON.stringify(value)));
const flag = (value: boolean) => (value ? '1' : '0');
const searchText = (row: { name: string; summary: string; domains: string[] }) =>
  text([row.name, row.summary, ...row.domains].join(' ').toLowerCase());

function upsert(table: string, columns: Record<string, string>): string {
  const names = Object.keys(columns);
  const updates = names.filter((name) => name !== 'id').map((name) => `${name}=excluded.${name}`);
  return `INSERT INTO ${table} (${names.join(', ')}) VALUES (${Object.values(columns).join(', ')}) `
    + `ON CONFLICT(id) DO UPDATE SET ${updates.join(', ')};`;
}

/** Runs after the upserts, so a reader never sees an emptied table. */
function prune(table: string, ids: string[]): string {
  return ids.length ? `DELETE FROM ${table} WHERE id NOT IN (${ids.map(text).join(', ')});` : `DELETE FROM ${table};`;
}

/** SQL that makes the D1 tables of migrations/0001_init.sql hold exactly these rows. */
export function registrySql(models: RegistryModelRow[], datasets: RegistryDatasetRow[]): string {
  return [
    ...models.map((model) => upsert('models', {
      id: text(model.id),
      name: text(model.name),
      summary: text(model.summary),
      license: text(model.license),
      maintainers: json(model.maintainers),
      openness: json(model.openness),
      openness_score: String(model.openness_score),
      artifacts: json(model.artifacts),
      inference: json(model.inference),
      eval_bundle: json(model.eval_bundle),
      tasks: json(model.tasks),
      domains: json(model.domains),
      sdg_alignment: json(model.sdg_alignment),
      community_led: flag(model.community_led),
      featured: flag(model.featured),
      updated: text(model.updated),
      search_text: searchText(model),
    })),
    ...datasets.map((dataset) => upsert('datasets', {
      id: text(dataset.id),
      name: text(dataset.name),
      summary: text(dataset.summary),
      license: text(dataset.license),
      maintainers: json(dataset.maintainers),
      artifacts: json(dataset.artifacts),
      storage: json(dataset.storage),
      domains: json(dataset.domains),
      sdg_alignment: json(dataset.sdg_alignment),
      community_led: flag(dataset.community_led),
      featured: flag(dataset.featured),
      updated: text(dataset.updated),
      search_text: searchText(dataset),
    })),
    prune('models', models.map((model) => model.id)),
    prune('datasets', datasets.map((dataset) => dataset.id)),
    '',
  ].join('\n');
}
