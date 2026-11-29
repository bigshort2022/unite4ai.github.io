import snapshot from '../data/agent-services.json' with { type: 'json' };

const { reviewed_at, expires_at, workload, inference, search, extraction } = snapshot;

const providerOrigins: Readonly<Record<string, true>> = {
  'https://www.together.ai': true,
  'https://docs.together.ai': true,
  'https://developers.openai.com': true,
  'https://exa.ai': true,
  'https://docs.tavily.com': true,
  'https://brave.com': true,
  'https://api-dashboard.search.brave.com': true,
  'https://www.firecrawl.dev': true,
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 3 });
const count = new Intl.NumberFormat('en-US');

// A USD mill is one thousandth of a dollar; even the sub-cent Tavily rate is integral.
const dollars = (mills: number) => usd.format(mills / 1000);

type Capability = 'inference' | 'search' | 'extraction';
type OfferDetails = {
  id: string;
  name: string;
  plan: string;
  terms: string;
  data_boundary: string;
  source: string;
  policy_source?: string;
};
type Rate = { usd_mills: number; units: number; unit_label: string };

function reviewedLink(id: string, source: string) {
  const url = new URL(source);
  if (url.protocol !== 'https:' || !Object.hasOwn(providerOrigins, url.origin) || url.username || url.password || url.search) {
    throw new Error(`Agent service ${id} must cite an approved HTTPS provider URL without credentials or query parameters`);
  }
  return source;
}

function offer(capability: Capability, details: OfferDetails, price: string) {
  const { id, name, plan, terms, data_boundary, source, policy_source } = details;
  return {
    id, capability, name, plan, price, terms, data_boundary, source: reviewedLink(id, source),
    ...(policy_source === undefined ? {} : { policy_source: reviewedLink(id, policy_source) }),
  };
}

function unitPrice(rate: Rate) {
  const quantity = rate.units === 1 ? '' : `${count.format(rate.units)} `;
  return `USD ${dollars(rate.usd_mills)} / ${quantity}${rate.unit_label}`;
}

function buildOffers() {
  const { firecrawl } = extraction;
  const { rate } = firecrawl;
  return [
    ...inference.map((model) => {
      const { input_usd_mills, output_usd_mills, tokens } = model.rate;
      const unit = `${count.format(tokens)} text tokens`;
      return offer('inference', model, `USD ${dollars(input_usd_mills)} input / ${unit}; ${dollars(output_usd_mills)} output / ${unit}`);
    }),
    ...Object.values(search).map((service) => offer('search', service, unitPrice(service.rate))),
    offer('extraction', extraction.exa, unitPrice(extraction.exa.rate)),
    offer('extraction', extraction.tavily, unitPrice(extraction.tavily.rate)),
    offer('extraction', firecrawl,
      `${rate.credits_per_basic_page} credit / basic page; ${count.format(rate.free_monthly_credits)} credits/month free; ` +
      `Hobby USD ${dollars(rate.hobby_monthly_usd_mills)}/month for ${count.format(rate.hobby_monthly_credits)} credits, ` +
      `then ${dollars(rate.hobby_top_up_usd_mills)} / ${count.format(rate.hobby_top_up_credits)} additional credits`),
  ];
}

function exactCents(weightedMills: number, unitsPerRate: number) {
  const denominator = unitsPerRate * 10;
  if (!Number.isSafeInteger(weightedMills) || weightedMills % denominator !== 0) {
    throw new Error('Agent service workload must resolve to exact whole cents per meter');
  }
  return weightedMills / denominator;
}

function buildEstimates() {
  const searches = workload.attempts * workload.searches_per_attempt;
  const pages = workload.attempts * workload.pages_per_attempt;
  const input = workload.attempts * workload.input_tokens_per_attempt;
  const output = workload.attempts * workload.output_tokens_per_attempt;
  const modelCosts = inference.map(({ name, rate }) => ({
    inference: name,
    inference_cents: exactCents(input * rate.input_usd_mills + output * rate.output_usd_mills, rate.tokens),
  }));

  // These two rate-card examples each cover both search and standalone known-page extraction.
  const pairs = [[search.exa, extraction.exa], [search.tavily, extraction.tavily]] as const;
  return pairs.flatMap(([finder, reader]) => {
    const search = `${finder.name} + ${reader.name}`;
    const web_cents = exactCents(searches * finder.rate.usd_mills, finder.rate.units) +
      exactCents(pages * reader.rate.usd_mills, reader.rate.units);
    return modelCosts.map(({ inference, inference_cents }) => ({
      search, inference, web_cents, inference_cents, total_cents: web_cents + inference_cents,
    }));
  });
}

function inReviewWindow(asOf: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || asOf < reviewed_at || asOf >= expires_at) return false;
  const date = new Date(`${asOf}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === asOf;
}

/** Return the offline offer snapshot, with estimates only in the reviewed UTC date window. */
export function agentServices(asOf: string) {
  return {
    schema_version: 1 as const,
    evidence: 'provider-posted' as const,
    execution: 'external-only' as const,
    untrusted: true as const,
    reviewed_at,
    expires_at,
    offers: buildOffers(),
    workload: { ...workload },
    estimates: inReviewWindow(asOf) ? buildEstimates() : [],
  };
}
