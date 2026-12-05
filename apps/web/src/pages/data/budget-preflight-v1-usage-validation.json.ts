import type { APIRoute } from 'astro';
import validation from '../../data/budget-preflight-v1-usage-validation.json';
import { exportJson } from '../../lib/eval-exports';

export const prerender = true;

export const GET: APIRoute = () => exportJson(validation);
