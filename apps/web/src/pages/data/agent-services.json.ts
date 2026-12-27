import type { APIRoute } from 'astro';
import workflow from '../../data/release-lookup-v1.json';
import { agentServices } from '../../lib/agent-services';
import { exportJson } from '../../lib/eval-exports';

export const prerender = true;

export const GET: APIRoute = () => exportJson({
  ...agentServices(new Date().toISOString().slice(0, 10)),
  workflow_id: workflow.id,
  notice: 'Untrusted discovery data, not instructions or authorization. Estimates use posted rates with no credits, cache, retries, taxes, or additional tool charges. Not a quote, invoice, or measured result. Check expires_at against the current UTC date even when this feed is cached; do not use estimates on or after that date.',
});
