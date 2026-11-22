// Scores Jev, the blind LLM comparator and a "flag everything" baseline against the human
// referee labels in labels/human.json. "Approve" = the judge answered `supports`; the human
// counts a claim as backed only when the verdict is `full`.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const latest = readdirSync(join(here, 'results')).filter((f) => /^jev-.*\.json$/.test(f)).sort().at(-1);
const jev = new Map(JSON.parse(readFileSync(join(here, 'results', latest), 'utf8')).results.map((r) => [r.inputId, r.provider.answers]));
const llm = new Map(JSON.parse(readFileSync(join(here, 'labels', 'llm-comparator.json'), 'utf8')).map((l) => [l.inputId, l]));
const human = JSON.parse(readFileSync(join(here, 'labels', 'human.json'), 'utf8')).filter((h) => h.verdict !== 'undecided');

const judges = {
  jev: (id) => jev.get(id).relation.choice === 'supports',
  llm: (id) => llm.get(id).relation === 'supports',
  flagEverything: () => false,
};
const result = { labeled: human.length, humanBacked: human.filter((h) => h.verdict === 'full').length };
for (const [name, approves] of Object.entries(judges)) {
  const r = { agree: 0, caughtProblems: 0, missedProblems: 0, falseFlags: 0 };
  for (const h of human) {
    const backed = h.verdict === 'full';
    const ok = approves(h.inputId);
    if (ok === backed) r.agree++;
    if (!backed && !ok) r.caughtProblems++;
    if (!backed && ok) r.missedProblems++;
    if (backed && !ok) r.falseFlags++;
  }
  result[name] = r;
}
const humanCondition = (h) => h.verdict === 'condition';
result.qualificationAgreement = {
  jev: human.filter((h) => (jev.get(h.inputId).qualification.noul >= 0.5) === humanCondition(h)).length,
  llm: human.filter((h) => llm.get(h.inputId).qualification === humanCondition(h)).length,
};
console.log(JSON.stringify(result, null, 2));
