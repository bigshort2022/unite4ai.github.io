// Compares saved Jev pilot results with the blind LLM comparator labels and writes a
// disagreement worklist for human adjudication. Neither source is ground truth.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const RELATIONS = ['supports', 'contradicts', 'mixed', 'not-addressed', 'insufficient-context'];
// Binarizing the qualification probability at 0.5 is for agreement counting only, not an action threshold.
const QUAL_SPLIT = 0.5;

const resultFile = process.argv[2] ?? readdirSync(join(here, 'results')).filter((f) => /^jev-.*\.json$/.test(f)).sort().at(-1);
if (!resultFile) throw new Error('No results/jev-*.json found; run run-pilot.mjs first.');
const jev = JSON.parse(readFileSync(join(here, 'results', resultFile), 'utf8'));
const labels = new Map(JSON.parse(readFileSync(join(here, 'labels', 'llm-comparator.json'), 'utf8')).map((l) => [l.inputId, l]));
const manifest = new Map(readdirSync(join(here, 'manifest')).filter((f) => f.endsWith('.json'))
  .flatMap((f) => JSON.parse(readFileSync(join(here, 'manifest', f), 'utf8'))).map((m) => [m.inputId, m]));

const confusion = Object.fromEntries(RELATIONS.map((a) => [a, Object.fromEntries(RELATIONS.map((b) => [b, 0]))]));
const rows = [];
let compared = 0, relationAgree = 0, qualAgree = 0, unavailable = 0, unlabeled = 0;
for (const r of jev.results) {
  const label = labels.get(r.inputId);
  if (r.status !== 'advisory_received') { unavailable++; continue; }
  if (!label) { unlabeled++; continue; }
  compared++;
  const relation = r.provider.answers.relation;
  const qualP = r.provider.answers.qualification.noul;
  confusion[relation.choice][label.relation]++;
  const relOk = relation.choice === label.relation;
  const qualOk = (qualP >= QUAL_SPLIT) === label.qualification;
  relationAgree += relOk; qualAgree += qualOk;
  if (!relOk || !qualOk) {
    rows.push({ inputId: r.inputId, claim: manifest.get(r.inputId)?.claim ?? '', jevRelation: relation.choice,
      jevConfidence: relation.confidence, jevQualification: qualP, llmRelation: label.relation,
      llmQualification: label.qualification, llmRationale: label.rationale });
  }
}

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(0)}%` : 'n/a');
const usage = jev.results.reduce((s, r) => s + (r.provider?.usage?.input_tokens ?? 0), 0);
const walls = jev.results.map((r) => r.wallMs).filter((v) => typeof v === 'number').sort((a, b) => a - b);
const q = (p) => (walls.length ? walls[Math.min(walls.length - 1, Math.floor(p * walls.length))] : null);
const relationCounts = Object.fromEntries(RELATIONS.map((k) => [k, jev.results.filter((r) => r.provider?.answers.relation.choice === k).length]));

const md = [
  `# Citation-support pilot comparison (${resultFile})`,
  '',
  'Jev vs blind LLM comparator answering the same two questions on the same state. Neither is ground truth; disagreements need human adjudication.',
  '',
  '| Measure | Value |', '|---|---|',
  `| Inputs | ${jev.results.length} |`,
  `| Jev unavailable | ${unavailable} |`,
  `| Missing comparator label | ${unlabeled} |`,
  `| Compared | ${compared} |`,
  `| Relation agreement | ${relationAgree}/${compared} (${pct(relationAgree, compared)}) |`,
  `| Qualification agreement (p≥0.5 vs label) | ${qualAgree}/${compared} (${pct(qualAgree, compared)}) |`,
  `| Billed input tokens (reported) | ${usage} |`,
  `| Jev input cost at $0.042/M | $${((usage / 1e6) * 0.042).toFixed(5)} |`,
  `| Local wall time p50 / p95 (ms, includes CLI startup) | ${q(0.5)} / ${q(0.95)} |`,
  '',
  `Jev relation distribution: ${RELATIONS.map((k) => `${k} ${relationCounts[k]}`).join(', ')}`,
  '',
  '## Relation confusion (rows Jev, columns LLM)', '',
  `| Jev \\ LLM | ${RELATIONS.join(' | ')} |`, `|---|${RELATIONS.map(() => '---').join('|')}|`,
  ...RELATIONS.map((a) => `| ${a} | ${RELATIONS.map((b) => confusion[a][b]).join(' | ')} |`),
  '',
  `## Disagreements for human adjudication (${rows.length})`, '',
  '| Input | Claim | Jev relation (conf) | Jev qual p | LLM relation | LLM qual | LLM rationale |', '|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.inputId} | ${r.claim.replace(/\|/g, '/')} | ${r.jevRelation} (${r.jevConfidence.toFixed(2)}) | ${r.jevQualification.toFixed(2)} | ${r.llmRelation} | ${r.llmQualification} | ${String(r.llmRationale).replace(/\|/g, '/')} |`),
  '',
].join('\n');
writeFileSync(join(here, 'results', 'comparison.md'), md);
console.log(JSON.stringify({ compared, relationAgree, qualAgree, unavailable, unlabeled, disagreements: rows.length, inputTokens: usage, p50: q(0.5), p95: q(0.95) }));
