import type { BenchmarkData, EvalResult, PreferenceResult } from '@unite4ai/schema';

export interface PreferenceEntry { id: string; data: PreferenceResult }
export interface PreferenceCatalog {
  models: Set<string>;
  benchmarks: Map<string, Pick<BenchmarkData, 'version' | 'previous_versions'>>;
  results: Map<string, EvalResult>;
}

/** Verify only claims observable from public records; private prompt and reviewer identity stay unverified. */
export function validatePreferences(records: readonly PreferenceEntry[], catalog: PreferenceCatalog, today: string): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  const evidence = new Set<string>();
  for (const { id, data } of records) {
    const rel = `preferences/${id}.json`;
    const benchmark = catalog.benchmarks.get(data.benchmark);
    if (!benchmark) errors.push(`${rel}: unknown benchmark`);
    else if (data.benchmark_version !== benchmark.version && !benchmark.previous_versions.includes(data.benchmark_version)) {
      errors.push(`${rel}: unknown benchmark version`);
    }
    if (data.date > today) errors.push(`${rel}: date is in the future`);
    for (const setup of [data.setup_a, data.setup_b]) {
      if (!catalog.models.has(setup.model)) errors.push(`${rel}: unknown model ${setup.model}`);
      const result = [...catalog.results.values()].find((run) => run.evidence.sha256 === setup.run_sha256
        && run.benchmark === data.benchmark && run.benchmark_version === data.benchmark_version
        && run.model === setup.model && run.setup.runtime === setup.runtime
        && run.setup.format === setup.format && run.setup.quantization === setup.quantization);
      if (!result) errors.push(`${rel}: setup is not bound to a matching published evaluation run`);
    }
    const pair = [data.setup_a.run_sha256, data.setup_b.run_sha256].sort();
    const identity = JSON.stringify([data.benchmark, data.benchmark_version, data.prompt_version, data.split, data.cohort_sha256, pair, data.reviewer]);
    if (seen.has(identity)) errors.push(`${rel}: duplicate reviewer for cohort and model pair`);
    seen.add(identity);
    if (evidence.has(data.evidence_sha256)) errors.push(`${rel}: duplicate preference evidence hash`);
    evidence.add(data.evidence_sha256);
  }
  return errors;
}
