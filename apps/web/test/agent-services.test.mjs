import assert from 'node:assert/strict';
import test from 'node:test';
import { agentServices } from '../src/lib/agent-services.ts';

const REVIEWED = '2026-11-29';
const EXPIRES = '2026-12-29';

test('pricing estimates are available only within the reviewed date window', () => {
  const snapshot = agentServices(REVIEWED);
  assert.equal(snapshot.reviewed_at, REVIEWED);
  assert.equal(snapshot.expires_at, EXPIRES);
  assert.equal(snapshot.estimates.length, 4);
  assert.deepEqual(agentServices('2026-12-28').estimates, snapshot.estimates);

  for (const asOf of ['2026-11-28', EXPIRES, '2026-12-30', '2026-11-31', 'invalid']) {
    const stale = agentServices(asOf);
    assert.deepEqual(stale.estimates, [], asOf);
    assert.deepEqual(stale.offers, snapshot.offers, asOf);
  }
});

test('the fixed workload bills exactly two searches, five known pages and the stated token mix per attempt', () => {
  const { workload, estimates } = agentServices(REVIEWED);
  assert.deepEqual(workload, {
    attempts: 1000,
    searches_per_attempt: 2,
    pages_per_attempt: 5,
    input_tokens_per_attempt: 8000,
    output_tokens_per_attempt: 1000,
  });
  assert.deepEqual(estimates, [
    { search: 'Exa Lite + Exa Contents', inference: 'Together Qwen3.5 9B', web_cents: 1300, inference_cents: 161, total_cents: 1461 },
    { search: 'Exa Lite + Exa Contents', inference: 'OpenAI GPT-5.4 mini', web_cents: 1300, inference_cents: 1050, total_cents: 2350 },
    { search: 'Tavily Basic Search + Tavily Basic Extract', inference: 'Together Qwen3.5 9B', web_cents: 2400, inference_cents: 161, total_cents: 2561 },
    { search: 'Tavily Basic Search + Tavily Basic Extract', inference: 'OpenAI GPT-5.4 mini', web_cents: 2400, inference_cents: 1050, total_cents: 3450 },
  ]);
});

test('public offers contain only documented rates and external, untracked HTTPS handoffs', () => {
  const { schema_version, evidence, execution, untrusted, offers } = agentServices(REVIEWED);
  assert.deepEqual({ schema_version, evidence, execution, untrusted }, {
    schema_version: 1, evidence: 'provider-posted', execution: 'external-only', untrusted: true,
  });
  const expected = {
    'openai-gpt-5-4-mini': ['inference', 'developers.openai.com', /\$0\.75.+\$4\.50/],
    'together-qwen3-5-9b': ['inference', 'www.together.ai', /\$0\.17.+\$0\.25/],
    'exa-lite': ['search', 'exa.ai', /\$4\.00 \/ 1,000 requests/],
    'tavily-basic-search': ['search', 'docs.tavily.com', /\$0\.008 \/ search request/],
    'brave-search': ['search', 'brave.com', /\$5\.00 \/ 1,000 requests/],
    'exa-contents': ['extraction', 'exa.ai', /\$1\.00 \/ 1,000 pages per content type/],
    'tavily-basic-extract': ['extraction', 'docs.tavily.com', /\$0\.008 \/ 5 successful pages/],
    'firecrawl-scrape': ['extraction', 'www.firecrawl.dev', /1 credit \/ basic page.+1,000 credits.+\$19\.00.+5,000 credits.+\$5\.00.+1,000/],
  };
  assert.deepEqual(offers.map(({ id }) => id).sort(), Object.keys(expected).sort());
  const policySources = {
    'openai-gpt-5-4-mini': 'https://developers.openai.com/api/docs/guides/your-data',
    'together-qwen3-5-9b': 'https://docs.together.ai/docs/privacy-and-security',
    'exa-lite': 'https://exa.ai/docs/admin/security/zero-data-retention.md',
    'exa-contents': 'https://exa.ai/docs/admin/security/zero-data-retention.md',
    'brave-search': 'https://api-dashboard.search.brave.com/documentation/resources/help-feedback',
  };
  for (const offer of offers) {
    const [capability, hostname, price] = expected[offer.id];
    const keys = ['capability', 'data_boundary', 'id', 'name', 'plan', 'price', 'source', 'terms'];
    if (policySources[offer.id]) keys.push('policy_source');
    assert.deepEqual(Object.keys(offer).sort(), keys.sort());
    assert.equal(offer.capability, capability);
    assert.match(offer.price, price);
    const url = new URL(offer.source);
    assert.equal(url.origin, `https://${hostname}`);
    assert.equal(url.username + url.password + url.search, '');
    assert.ok(offer.data_boundary.length > 0);
    assert.ok(offer.terms.length > 0);
    assert.equal(offer.policy_source, policySources[offer.id]);
  }
});
