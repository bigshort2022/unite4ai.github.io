import { z } from 'zod';

/** SPDX open license allowlist — shared by schema, validate, and API. */
export const OPEN_LICENSES = [
  'apache-2.0', 'mit', 'bsd-3-clause', 'cc-by-4.0', 'cc-by-sa-4.0',
  'cc0-1.0', 'gpl-3.0', 'agpl-3.0', 'lgpl-3.0', 'odc-by-1.0', 'mpl-2.0',
] as const;

export type OpenLicense = (typeof OPEN_LICENSES)[number];

export const OPEN_WASHED: Record<string, string> = {
  'llama-2': 'Restricts use above a monthly-active-user threshold.',
  'llama-3': 'Restricts use above a monthly-active-user threshold.',
  openrail: 'Contains downstream use restrictions; not an OSI-approved open license.',
  'creativeml-openrail-m': 'Contains downstream use restrictions.',
  'cc-by-nc-4.0': 'Non-commercial clause — not an open license under the OSD.',
  'cc-by-nd-4.0': 'No-derivatives clause — blocks fine-tuning and adaptation.',
  proprietary: 'Not open by any definition.',
};

export const OPEN_LICENSE_SET = new Set<string>(OPEN_LICENSES);

const openLicenseEnum = z.enum(OPEN_LICENSES);

export const OPENNESS = z.enum(['open', 'documented', 'partial', 'closed']);
export type OpennessLevel = z.infer<typeof OPENNESS>;

export const PERSONAS = z.enum([
  'model-app-contributor',
  'dataset-code-contributor',
  'model-app-user',
  'ai-learner',
]);

export const COURSE_TRACKS = z.enum(['open-stack', 'general']).default('general');

const httpsUrl = z.string().url().refine((value) => value.startsWith('https://'), { message: 'must be an https URL' });
/** For URLs a page renders as a link: `.url()` alone also accepts `javascript:` and `data:`. */
const webUrl = z.string().regex(/^(?![\s\S]*[\u0000-\u001f\u007f])/, 'must not contain control characters')
  .url().refine((value) => /^https?:\/\//i.test(value), { message: 'must be an http(s) URL' });

export const artifactSchema = z.object({
  kind: z.enum(['weights', 'dataset', 'code', 'paper', 'demo']),
  url: webUrl,
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  size_bytes: z.number().int().positive().optional(),
});
export type Artifact = z.infer<typeof artifactSchema>;

export const inferenceSchema = z.object({
  protocol: z.enum(['http', 'ollama', 'llama-server', 'vllm', 'federated']).optional(),
  endpoint_url: webUrl.optional(),
  content_address: z.string().optional(),
  run_local_guide: z.string().regex(/^\/(?![\/\\])(?![\s\S]*[\\\u0000-\u001f\u007f])/, 'must be a site path like /school/run-open-weights or an http(s) URL').or(webUrl).optional(),
}).optional();
export type Inference = z.infer<typeof inferenceSchema>;

export const evalBundleSchema = z.object({
  url: webUrl,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  reproducible: z.boolean().default(false),
}).optional();
export type EvalBundle = z.infer<typeof evalBundleSchema>;

export const storageSchema = z.object({
  protocol: z.enum(['https', 'ipfs', 'huggingface', 'git']).optional(),
  content_address: z.string().optional(),
  mirror_urls: z.array(webUrl).default([]),
}).optional();
export type Storage = z.infer<typeof storageSchema>;

export const modelSchema = z.object({
  name: z.string(),
  summary: z.string().max(300),
  maintainers: z.array(z.string()).min(1),
  license: openLicenseEnum,
  openness: z.object({
    weights: OPENNESS,
    training_data: OPENNESS,
    training_code: OPENNESS,
    evaluation: OPENNESS,
  }),
  artifacts: z.array(artifactSchema).default([]),
  inference: inferenceSchema,
  eval_bundle: evalBundleSchema,
  tasks: z.array(z.string()).default([]),
  domains: z.array(z.string()).default([]),
  sdg_alignment: z.array(z.number().int().min(1).max(17)).default([]),
  community_led: z.boolean().default(false),
  featured: z.boolean().default(false),
  updated: z.coerce.date(),
});
export type ModelData = z.infer<typeof modelSchema>;

export const datasetSchema = z.object({
  name: z.string(),
  summary: z.string().max(300),
  maintainers: z.array(z.string()).min(1),
  license: openLicenseEnum,
  collection_method: z.string().min(10),
  consent: z.string().min(3),
  pii_review: z.boolean(),
  bias_notes: z.string().min(10),
  artifacts: z.array(artifactSchema).default([]),
  storage: storageSchema,
  domains: z.array(z.string()).default([]),
  sdg_alignment: z.array(z.number().int().min(1).max(17)).default([]),
  community_led: z.boolean().default(false),
  featured: z.boolean().default(false),
  updated: z.coerce.date(),
});
export type DatasetData = z.infer<typeof datasetSchema>;

export const computeSchema = z.object({
  name: z.string(),
  summary: z.string().max(300),
  maintainers: z.array(z.string()).min(1),
  protocol: z.enum(['self-hosted', 'community-gpu', 'federated', 'inference-server', 'cloud-open']),
  open_source_url: webUrl,
  pricing_model: z.enum(['free', 'pay-per-use', 'donation', 'self-funded']),
  coverage: z.string().default('Global'),
  last_verified: z.coerce.date().optional(),
  sdg_alignment: z.array(z.number().int().min(1).max(17)).default([]),
  updated: z.coerce.date(),
});
export type ComputeData = z.infer<typeof computeSchema>;

export const courseSchema = z.object({
  title: z.string(),
  summary: z.string().max(300),
  level: z.enum(['beginner', 'intermediate', 'advanced']),
  persona: z.array(PERSONAS).min(1),
  track: COURSE_TRACKS.optional(),
  track_order: z.number().int().positive().optional(),
  duration_minutes: z.number().int().positive(),
  prerequisites: z.array(z.string()).default([]),
  outcomes: z.array(z.string()).min(1),
  author: z.string(),
  updated: z.coerce.date(),
});
export type CourseData = z.infer<typeof courseSchema>;

export const eventSchema = z.object({
  title: z.string(),
  summary: z.string().max(300),
  starts: z.coerce.date(),
  ends: z.coerce.date().optional(),
  kind: z.enum(['workshop', 'webinar', 'hackathon', 'meetup', 'office-hours']),
  location: z.string().default('Online'),
  register_url: webUrl.optional(),
});
export type EventData = z.infer<typeof eventSchema>;

export const postSchema = z.object({
  title: z.string(),
  summary: z.string().max(300),
  author: z.string(),
  published: z.coerce.date(),
  tags: z.array(z.string()).default([]),
});
export type PostData = z.infer<typeof postSchema>;

// ─── Evaluations ─────────────────────────────────────────────────────────────

const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/, 'must be a 64-character lowercase hex sha256');

/**
 * The id grammar for content that evaluation results reference. It is a fixed point of
 * Astro's slugger, so a filename stem that matches it is exactly the collection id.
 */
export const CONTENT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const contentId = z.string().regex(CONTENT_ID, 'must be a lowercase id like my-model-7b');

/**
 * Free text that readers see or paste: one bounded line, no control or invisible formatting
 * characters. `wrongType` replaces the message for a value that is not a string at all.
 */
const line = (max: number, wrongType?: string) => z.string(wrongType ? { error: wrongType } : undefined).min(1).max(max).regex(
  /^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u,
  'must be a single line without control or invisible formatting characters',
);

/** A contributor's link, printed as an href. */
const evidenceUrl = line(500).url().refine((value) => value.startsWith('https://'), { message: 'must be an https URL' });

export const EVAL_CATEGORIES = ['quality', 'security', 'efficiency'] as const;
/** Deterministic scoring only: a hosted LLM judge would be a per-run API bill. */
export const EVAL_SCORING = ['exact-match', 'multiple-choice', 'canary', 'measured'] as const;
export const EVAL_RUNTIMES = ['mlx-lm', 'mlx-lm-go', 'ollama', 'llama.cpp', 'vllm', 'transformers', 'api', 'other'] as const;
export const EVAL_FORMATS = ['mlx', 'gguf', 'safetensors', 'other'] as const;
export const EVAL_ACCELERATORS = ['apple-silicon', 'nvidia', 'amd', 'cpu', 'other'] as const;

const evalIdentity = z.string().regex(/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/, 'must be a lowercase GitHub handle');
const evalHardware = z.strictObject({
  device: line(200),
  accelerator: z.enum(EVAL_ACCELERATORS),
  memory_gb: z.number().positive(),
});
const evalPublicUrl = evidenceUrl.refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password && !url.search && !url.hash;
}, 'must not carry credentials, a query, or a fragment');

const preferenceCountsSchema = z.strictObject({
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  ties: z.number().int().nonnegative(),
  neither: z.number().int().nonnegative(),
  skips: z.number().int().nonnegative(),
});
const preferenceSetupSchema = z.strictObject({
  model: contentId,
  run_sha256: sha256Hex,
  runtime: z.enum(EVAL_RUNTIMES),
  format: z.enum(EVAL_FORMATS),
  quantization: line(100),
});
/** Public, subjective evidence; excludes prompts, replies, per-item identifiers and raw votes. */
export const preferenceResultSchema = z.strictObject({
  schema_version: z.literal(1),
  benchmark: contentId,
  benchmark_version: line(50),
  prompt_version: line(50),
  split: line(50),
  cohort_sha256: sha256Hex,
  setup_a: preferenceSetupSchema,
  setup_b: preferenceSetupSchema,
  reviewer: evalIdentity,
  date: z.iso.date(),
  protocol: z.strictObject({
    version: line(50),
    seed: z.number().int().nonnegative().max(0xffffffff),
    /** Items voted on, changed or cleared after the reviewer saw the model identities; 0 means fully blind. */
    changed_after_reveal: z.number().int().nonnegative(),
  }),
  counts: preferenceCountsSchema,
  item_counts: z.array(preferenceCountsSchema).min(1).max(10000),
  evidence_sha256: sha256Hex,
}).superRefine((record, context) => {
  if (record.setup_a.run_sha256 === record.setup_b.run_sha256) {
    context.addIssue({ code: 'custom', path: ['setup_b', 'run_sha256'], message: 'must differ from setup A' });
  }
  const keys = ['wins', 'losses', 'ties', 'neither', 'skips'] as const;
  for (let i = 0; i < record.item_counts.length; i++) {
    const item = record.item_counts[i];
    if (keys.every((key) => item[key] === 0)) {
      context.addIssue({ code: 'custom', path: ['item_counts', i], message: 'must contain at least one outcome' });
    }
    if (i > 0) {
      const previous = record.item_counts[i - 1];
      const firstDifference = keys.find((key) => previous[key] !== item[key]);
      if (firstDifference && previous[firstDifference] > item[firstDifference]) {
        context.addIssue({ code: 'custom', path: ['item_counts', i], message: 'anonymous item counts must be sorted' });
      }
    }
  }
  for (const key of keys) {
    if (record.item_counts.reduce((sum, item) => sum + item[key], 0) !== record.counts[key]) {
      context.addIssue({ code: 'custom', path: ['counts', key], message: 'must equal anonymous item totals' });
    }
  }
});
export type PreferenceResult = z.infer<typeof preferenceResultSchema>;

export const baselineSchema = z.strictObject({
  benchmark: contentId,
  benchmark_version: line(50, 'must be a quoted version string'),
  entries: z.array(z.strictObject({
    id: contentId,
    model: contentId,
    model_card: evalPublicUrl.optional(),
    served_model: line(300),
    submitter: evalIdentity,
    runtime: z.enum(EVAL_RUNTIMES),
    provider: contentId.max(100).optional(),
    format: z.enum(EVAL_FORMATS),
    quantization: line(100),
    hardware: evalHardware,
    registered_on: z.iso.date(),
    withdrawal: z.strictObject({ date: z.iso.date(), reason: line(500).refine((s) => s.trim().length > 0) }).optional(),
  }).refine((entry) => (entry.runtime === 'api') === (entry.provider !== undefined), {
    path: ['provider'], message: 'is required for API baselines and forbidden on local baselines',
  }).refine((entry) => entry.runtime !== 'api' || (entry.format === 'other' && entry.quantization === 'undisclosed'), {
    path: ['format'], message: 'API baselines require format other and quantization undisclosed',
  })).min(1).max(100),
});
export type BaselineData = z.infer<typeof baselineSchema>;

/** Compact independent-checker report; index is the zero-based answer position in the transcript. */
export const bfclCalibrationSchema = z.strictObject({
  transcript_sha256: sha256Hex,
  agreement: z.array(z.boolean()).length(250),
  disagreement_notes: z.record(z.string(), line(500).refine((s) => s.trim().length > 0)).optional(),
});

export const evalApiSchema = z.strictObject({
  provider: contentId.max(100),
  model_card: evalPublicUrl.optional(),
  terms_url: evalPublicUrl,
  terms_checked_on: z.iso.date(),
  expected_usd: z.number().nonnegative(),
  approved_usd: z.number().positive(),
}).refine(({ expected_usd, approved_usd }) => expected_usd <= approved_usd, {
  path: ['expected_usd'],
  message: 'must not exceed approved_usd',
});

const costTotals = { total_usd: z.number().nonnegative(), usd_per_success: z.number().nonnegative().optional() };
const evalCost = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('models-dev'),
    snapshot_date: z.iso.date(),
    snapshot_sha256: sha256Hex,
    input_usd_per_million: z.number().nonnegative(),
    output_usd_per_million: z.number().nonnegative(),
    ...costTotals,
  }),
  z.strictObject({ kind: z.literal('invoice'), invoice_sha256: sha256Hex, ...costTotals }),
]);
/** Result files above this size are rejected: raw output is referenced by hash, never stored in git. */
export const EVAL_RESULT_MAX_BYTES = 16 * 1024;
/** Most runs per item a repeat-run benchmark may ask for; each run is one full pass over the items. */
export const REPEAT_MAX_RUNS = 20;
const percentage = z.number().min(0).max(100);
const repeatMethodShape = {
  runs: z.number().int().min(2).max(REPEAT_MAX_RUNS),
  temperature: z.number().min(0).max(2),
  top_p: z.number().gt(0).max(1),
};
/** How a repeat-run benchmark samples. Part of the method, so changing it is a new benchmark version. */
export const repeatMethodSchema = z.strictObject(repeatMethodShape);
export type RepeatMethod = z.infer<typeof repeatMethodSchema>;

/**
 * What a repeat-run result adds. The counts are the evidence; every rate and interval is
 * derived from them by `repeatSummary` in @unite4ai/core, and the content gate recomputes them.
 */
export const repeatResultSchema = z.strictObject({
  ...repeatMethodShape,
  /** Entry j is the number of items answered correctly in exactly j of the runs. */
  item_pass_histogram: z.array(z.number().int().nonnegative()).max(REPEAT_MAX_RUNS + 1),
  /** Items answered correctly in each run, in run order. */
  run_correct: z.array(z.number().int().nonnegative()).max(REPEAT_MAX_RUNS),
  pass_1: percentage,
  pass_1_ci: z.tuple([percentage, percentage]),
  pass_k: percentage,
  pass_k_ci: z.tuple([percentage, percentage]),
  run_score_sd: z.number().nonnegative(),
  seconds_total: z.number().nonnegative(),
  seconds_per_success: z.number().nonnegative().optional(),
  prompt_tokens_total: z.number().int().nonnegative().optional(),
  completion_tokens_total: z.number().int().nonnegative().optional(),
  prompt_tokens_per_success: z.number().nonnegative().optional(),
  completion_tokens_per_success: z.number().nonnegative().optional(),
  /** Measured total for all responses; omit when no energy meter was used. */
  energy_wh_total: z.number().positive().optional(),
});
export type RepeatResult = z.infer<typeof repeatResultSchema>;

/** Unknown keys are rejected throughout, so a misspelt field fails instead of being dropped. */
export const benchmarkSchema = z.strictObject({
  name: z.string().min(1),
  summary: z.string().max(300),
  category: z.enum(EVAL_CATEGORIES),
  version: line(50, 'must be a quoted string, e.g. version: "1"'),
  /** Versions that results may still carry; their runs are kept off the leaderboard and not checked against this definition. */
  previous_versions: z.array(line(50)).default([]),
  metric: z.strictObject({
    name: z.string().min(1),
    unit: z.string(),
    higher_is_better: z.boolean(),
    min: z.number().optional(),
    max: z.number().optional(),
  }).refine((metric) => metric.min === undefined || metric.max === undefined || metric.min <= metric.max, {
    path: ['min'],
    message: 'must not be greater than max',
  }),
  scoring: z.enum(EVAL_SCORING),
  /** The fixed number of items every run answers; 0 only for "measured" benchmarks, which have none. */
  items: z.number().int().nonnegative(),
  /** For a "measured" benchmark: the benchmark whose runs it is measured on. Each of its results sits beside that run's result. */
  measured_on: contentId.optional(),
  /** Set for a repeat-run benchmark: every item is answered `runs` times with this sampling. */
  repeat: repeatMethodSchema.optional(),
  source_url: httpsUrl,
  source_sha256: sha256Hex.optional(),
  license: openLicenseEnum,
  updated: z.coerce.date(),
}).refine((benchmark) => benchmark.scoring === 'measured' || benchmark.items > 0, {
  path: ['items'],
  message: 'must be greater than 0 unless scoring is "measured"',
}).refine((benchmark) => benchmark.scoring !== 'measured' || benchmark.items === 0, {
  path: ['items'],
  message: 'must be 0 when scoring is "measured"',
}).refine((benchmark) => benchmark.scoring !== 'measured' || benchmark.measured_on !== undefined, {
  path: ['measured_on'],
  message: 'is required when scoring is "measured"',
}).refine((benchmark) => benchmark.scoring === 'measured' || benchmark.measured_on === undefined, {
  path: ['measured_on'],
  message: 'is only for benchmarks whose scoring is "measured"',
}).refine((benchmark) => benchmark.scoring !== 'measured' || benchmark.repeat === undefined, {
  path: ['repeat'],
  message: 'is only for benchmarks that score items; a measured benchmark has none',
});
export type BenchmarkData = z.infer<typeof benchmarkSchema>;

export const evalResultSchema = z.strictObject({
  schema_version: z.literal(1),
  model: contentId,
  benchmark: contentId,
  benchmark_version: line(50),
  score: z.number(),
  n: z.number().int().positive(),
  run: z.strictObject({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD'),
    submitter: evalIdentity,
    harness: z.strictObject({ name: line(100), version: line(100) }),
    command: line(2000),
  }),
  setup: z.strictObject({
    runtime: z.enum(EVAL_RUNTIMES),
    runtime_version: line(100),
    served_model: line(300).optional(),
    format: z.enum(EVAL_FORMATS),
    quantization: line(100),
    hardware: evalHardware,
    /** What the other fields cannot say about the run, e.g. whether thinking was enabled. */
    notes: line(200).optional(),
  }),
  perf: z.strictObject({
    tokens_per_second: z.number().positive().optional(),
    time_to_first_token_ms: z.number().positive().optional(),
    peak_memory_gb: z.number().positive().optional(),
    energy_wh_per_1k_tokens: z.number().positive().optional(),
  }).optional(),
  /** Present exactly when the benchmark version is a repeat-run one; see repeatResultSchema. */
  repeat: repeatResultSchema.optional(),
  api: evalApiSchema.optional(),
  cost: evalCost.optional(),
  evidence: z.strictObject({
    sha256: sha256Hex,
    url: evidenceUrl.optional(),
    bytes: z.number().int().positive().optional(),
  }),
});
export type EvalResult = z.infer<typeof evalResultSchema>;

// ─── Exchange records ────────────────────────────────────────────────────────

export const FINDING_VERDICTS = ['supports', 'refutes', 'inconclusive'] as const;
export const REVIEW_VERDICTS = ['accept', 'reject', 'needs-work'] as const;
export const REVIEW_CHECKS = ['reran', 'read-transcript', 'read-results', 'read-page-only'] as const;
export const EXCHANGE_RECORD_MAX_BYTES = 16 * 1024;
export const RESULT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*--\d{4}-\d{2}-\d{2}--[a-f0-9]{8}$/;
const resultId = z.string().regex(RESULT_ID, 'must be a result file id without .json');

/** Text is data, never Markdown or HTML. Newlines are allowed except in explicitly one-line fields. */
const exchangeText = (max: number, oneLine = false) => z.string().min(1).max(max)
  .refine((value) => value.trim().length > 0, 'must not be blank')
  .refine((value) => !/[\p{Cf}\p{Zl}\p{Zp}\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(value)
    && (!oneLine || !value.includes('\n')), 'must not contain control characters or forbidden line breaks')
  .refine((value) => !/<[^>]*>|!?\[[\s\S]*?\]\s*(?:\(|\[|:)/u.test(value), 'must be plain text without HTML or Markdown links');
const exchangeIdentity = z.string().regex(/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/, 'must be a lowercase GitHub handle');
const exchangeDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD').refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}, 'must be a real calendar date');
const exchangeAgent = z.strictObject({ model: exchangeText(100, true), harness: exchangeText(100, true) });
export const graftSchema = z.strictObject({
  finding: contentId,
  sha256: sha256Hex,
  note: exchangeText(200, true),
});
export const hypothesisSchema = z.strictObject({
  title: exchangeText(200, true),
  claim: exchangeText(600),
  benchmark: contentId,
  models: z.array(contentId).min(1),
  prediction: exchangeText(300),
  author: exchangeIdentity,
  agent: exchangeAgent.optional(),
  date: exchangeDate,
  grafts: z.array(graftSchema).optional(),
});
export const findingSchema = z.strictObject({
  hypothesis: contentId,
  results: z.array(resultId).min(1),
  switch: z.strictObject({ incumbent: resultId, candidate: resultId }).optional(),
  verdict: z.enum(FINDING_VERDICTS),
  summary: exchangeText(800),
  limitations: exchangeText(600),
  author: exchangeIdentity,
  agent: exchangeAgent.optional(),
  date: exchangeDate,
  supersedes: contentId.optional(),
  grafts: z.array(graftSchema).optional(),
});
export const reviewSchema = z.strictObject({
  finding: contentId,
  finding_sha256: sha256Hex,
  verdict: z.enum(REVIEW_VERDICTS),
  checks: z.array(z.enum(REVIEW_CHECKS)).min(1),
  notes: exchangeText(600),
  reviewer: exchangeIdentity,
  agent: exchangeAgent.optional(),
  date: exchangeDate,
});
export type GraftData = z.infer<typeof graftSchema>;
export type HypothesisData = z.infer<typeof hypothesisSchema>;
export type FindingData = z.infer<typeof findingSchema>;
export type ReviewData = z.infer<typeof reviewSchema>;

// ── Exchange profiles (docs/superpowers/specs/2026-11-22-exchange-profiles-design.md) ──

export const PROFILE_MAX_BYTES = 32 * 1024;
export const PROFILE_EVIDENCE_KINDS = ['official-docs', 'terms', 'registry', 'regulator', 'aggregator', 'explorer', 'certificate', 'observation'] as const;
export const PROFILE_LEVELS = ['stated', 'reported', 'observed'] as const;
export const PROFILE_CHECK_OUTCOMES = ['pass', 'fail', 'not-applicable', 'unknown'] as const;
export const PROFILE_COST_KINDS = ['platform-fee', 'take-rate', 'payment-processor', 'facilitator', 'network-gas', 'withdrawal', 'minimum-charge'] as const;

const profileEvidenceId = z.string().regex(/^e\d{1,3}$/, 'must be an evidence id like e7');
const profileDecimal = z.string().regex(/^\d+(?:\.\d+)?$/, 'must be a non-negative decimal string');
const profileCurrency = z.string().regex(/^[A-Za-z][A-Za-z0-9]{1,11}$/, 'must be a currency or asset denomination as the source writes it (letters and digits, e.g. USD, USDC, uakt)');
const profileNotPublished = z.strictObject({ value: z.null(), level: z.literal('not-published'), searched: z.array(httpsUrl).min(1) });

export const profileFactSchema = z.union([
  z.strictObject({
    value: z.union([exchangeText(300, true), z.number().finite()]),
    level: z.enum(PROFILE_LEVELS),
    evidence: z.array(profileEvidenceId).min(1),
  }),
  profileNotPublished,
]);

export const profileMetricSchema = z.union([
  z.strictObject({
    value: z.number().finite().nonnegative(),
    unit: exchangeText(60, true),
    window: z.strictObject({ start: exchangeDate, end: exchangeDate })
      .refine((w) => w.start <= w.end, 'window must not end before it starts'),
    level: z.enum(PROFILE_LEVELS),
    evidence: z.array(profileEvidenceId).min(1),
  }),
  profileNotPublished,
]);

export const profileQuoteSchema = z.strictObject({
  workload: z.string().regex(CONTENT_ID, 'must be a workload id like gpu-hour-h100-80gb'),
  statistic: z.enum(['list', 'min', 'median', 'p90']),
  amount: profileDecimal,
  currency: profileCurrency,
  per: exchangeText(60, true),
  sampleSize: z.number().int().positive().optional(),
  sampledAt: exchangeDate,
  level: z.enum(PROFILE_LEVELS),
  evidence: z.array(profileEvidenceId).min(1),
});

/** Names the alternative (such as one facilitator of several) a fee belongs to; omitted when every buyer or seller pays it. */
const profileCostOption = exchangeText(60, true).optional();

export const profileCostSchema = z.union([
  z.strictObject({
    kind: z.enum(PROFILE_COST_KINDS),
    basis: z.enum(['percent', 'fixed', 'per-unit']),
    amount: profileDecimal,
    currency: profileCurrency.optional(),
    appliesTo: z.enum(['buyer', 'seller']),
    option: profileCostOption,
    scope: exchangeText(200, true),
    evidence: z.array(profileEvidenceId).min(1),
  }).refine((c) => c.basis === 'percent' || c.currency !== undefined, 'fixed and per-unit costs need a currency'),
  z.strictObject({
    kind: z.enum(PROFILE_COST_KINDS),
    amount: z.null(),
    appliesTo: z.enum(['buyer', 'seller']),
    option: profileCostOption,
    scope: exchangeText(200, true),
    searched: z.array(httpsUrl).min(1),
    // Evidence that the fee exists; `searched` lists where its amount was looked for.
    evidence: z.array(profileEvidenceId).min(1),
  }),
]);

export const profileCheckSchema = z.strictObject({
  criterion: contentId,
  outcome: z.enum(PROFILE_CHECK_OUTCOMES),
  evidence: z.array(profileEvidenceId),
}).refine((c) => c.outcome === 'unknown' || c.evidence.length > 0, 'a known outcome must cite evidence');

export const profileEvidenceSchema = z.strictObject({
  id: profileEvidenceId,
  url: httpsUrl,
  retrievedAt: exchangeDate,
  quote: exchangeText(500),
  kind: z.enum(PROFILE_EVIDENCE_KINDS),
});

export const exchangeProfileSchema = z.strictObject({
  meta: z.strictObject({
    schemaVersion: z.literal(1),
    directoryId: contentId,
    researchedAt: exchangeDate,
    author: exchangeIdentity,
    agent: exchangeAgent.optional(),
    status: z.enum(['draft', 'published']),
    reviewedBy: exchangeIdentity.optional(),
    reviewedAt: exchangeDate.optional(),
  }).refine((m) => m.status === 'draft' || (m.reviewedBy !== undefined && m.reviewedAt !== undefined),
    'a published profile needs reviewedBy and reviewedAt')
    .refine((m) => m.status === 'draft' || m.reviewedAt === undefined || m.reviewedAt >= m.researchedAt,
      'a published profile must be reviewed on or after researchedAt'),
  identity: z.strictObject({
    officialUrl: profileFactSchema, operatingEntity: profileFactSchema, headquarters: profileFactSchema, formedOn: profileFactSchema,
  }),
  legal: z.strictObject({
    registeredJurisdiction: profileFactSchema, governingLaw: profileFactSchema, licenses: profileFactSchema,
    restrictedJurisdictions: profileFactSchema, sanctionsScreening: profileFactSchema, kycRequired: profileFactSchema,
  }),
  marketData: z.strictObject({ tokenSymbol: profileFactSchema, marketCapUsd: profileFactSchema, tokenPriceUsd: profileFactSchema }),
  usage: z.strictObject({ weeklyActiveUsers: profileMetricSchema, volume: profileMetricSchema, traders: profileMetricSchema }),
  priceQuotes: z.array(profileQuoteSchema),
  costComponents: z.array(profileCostSchema),
  securityChecks: z.array(profileCheckSchema),
  riskChecks: z.array(profileCheckSchema),
  evidence: z.array(profileEvidenceSchema),
});
export type ExchangeProfile = z.infer<typeof exchangeProfileSchema>;
