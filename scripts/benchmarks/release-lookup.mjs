#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const packetPath = new URL('../../apps/web/src/data/release-lookup-v1.json', import.meta.url);
const referencePath = new URL('./release-lookup-v1-reference.json', import.meta.url);

function readJson(path, label) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`Could not read ${label}.`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Invalid JSON in ${label}.`);
  }
}

// GitHub's pinned timestamps are fixed-width UTC strings, so lexical order is chronological.
function byPublicationDescending(a, b) {
  if (a.published_at < b.published_at) return 1;
  if (a.published_at > b.published_at) return -1;
  return b.id - a.id;
}

function score(packet, reference, answers) {
  if (!Array.isArray(answers)) throw new Error('Answers must be a JSON array.');
  const submitted = new Map(packet.tasks.map(({ id }) => [id, null]));
  for (const answer of answers) {
    if (typeof answer?.id !== 'string') throw new Error('Each answer must have a string task ID.');
    if (!submitted.has(answer.id)) throw new Error('Unknown task ID.');
    if (submitted.get(answer.id) !== null) throw new Error('Duplicate task ID.');
    submitted.set(answer.id, answer);
  }

  const stableByRepository = new Map();
  let correct = 0;
  const results = packet.tasks.map(({ id, repository, cutoff_utc }) => {
    let stable = stableByRepository.get(repository);
    if (!stable) {
      stable = reference.repositories[repository].releases
        .filter(({ draft, prerelease, published_at }) => draft === false && prerelease === false && published_at)
        .sort(byPublicationDescending);
      stableByRepository.set(repository, stable);
    }
    const expected = stable.find(({ published_at }) => published_at.slice(0, 10) <= cutoff_utc);
    if (!expected) throw new Error('Pinned reference has no qualifying release for a task.');
    const answer = submitted.get(id);
    const matches = answer !== null && Object.keys(answer).length === 4
      && answer.tag === expected.tag_name
      && answer.published_on === expected.published_at.slice(0, 10)
      && answer.url === expected.html_url;
    if (matches) correct++;
    return { id, correct: matches };
  });
  return { correct, total: results.length, results };
}

function fail(error, exitCode) {
  console.error(JSON.stringify({ error }));
  process.exitCode = exitCode;
}

const [, , command, answersPath] = process.argv;
if (process.argv.length !== 4 || command !== 'score' || !answersPath) {
  fail('Usage: node scripts/benchmarks/release-lookup.mjs score answers.json', 2);
} else {
  try {
    const answers = readJson(answersPath, 'answers file');
    const packet = readJson(packetPath, 'public packet');
    const reference = readJson(referencePath, 'pinned reference');
    if (reference.id !== packet.id || reference.schema_version !== packet.schema_version) {
      throw new Error('Public packet and pinned reference do not match.');
    }
    console.log(JSON.stringify(score(packet, reference, answers)));
  } catch (error) {
    fail(error.message, 1);
  }
}
