import type { APIRoute } from 'astro';
import comparison from '../../data/price-verification-v1-source-validation.json';
import { exportJson } from '../../lib/eval-exports';

export const prerender = true;

export const GET: APIRoute = () => exportJson(comparison);
