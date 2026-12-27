import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { registrySql } from '../scripts/registry-sql';
import type { RegistryDatasetRow, RegistryModelRow } from '../src/registry';

const model = (id: string, name: string): RegistryModelRow => ({
  id,
  name,
  summary: 'A model',
  license: 'mit',
  maintainers: ['alice'],
  openness: { weights: 'open', training_data: 'documented', training_code: 'open', evaluation: 'open' },
  openness_score: 90,
  artifacts: [],
  tasks: [],
  domains: ['healthcare'],
  sdg_alignment: [3],
  community_led: true,
  featured: false,
  updated: '2026-11-01',
});

const dataset: RegistryDatasetRow = {
  id: 'scans',
  name: 'Scans',
  summary: 'A dataset',
  license: 'cc-by-4.0',
  maintainers: ['bob'],
  artifacts: [],
  domains: [],
  sdg_alignment: [],
  community_led: false,
  featured: true,
  updated: '2026-11-02',
};

test('the D1 sync SQL loads both tables, keeps quoted text intact, and drops rows whose card is gone', () => {
  const db = new Database(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  const hostile = `O'Brien's "model"; DROP TABLE models; --`;

  db.exec(registrySql([model('quoted', hostile), model('plain', 'Plain')], [dataset]));
  const quoted = db.query('SELECT * FROM models WHERE id = ?').get('quoted') as Record<string, unknown>;
  expect(quoted.name).toBe(hostile);
  expect(quoted.inference).toBeNull();
  expect(quoted.community_led).toBe(1);
  expect(JSON.parse(quoted.domains as string)).toEqual(['healthcare']);
  expect(db.query('SELECT id FROM models ORDER BY id').all()).toEqual([{ id: 'plain' }, { id: 'quoted' }]);
  expect(db.query('SELECT id, featured FROM datasets').all()).toEqual([{ id: 'scans', featured: 1 }]);

  db.exec(registrySql([model('quoted', 'Renamed')], []));
  expect(db.query('SELECT id, name FROM models').all()).toEqual([{ id: 'quoted', name: 'Renamed' }]);
  expect(db.query('SELECT id FROM datasets').all()).toEqual([]);
});
