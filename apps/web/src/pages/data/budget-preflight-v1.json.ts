import type { APIRoute } from 'astro';
import packet from '../../data/budget-preflight-v1.json';
import { exportJson } from '../../lib/eval-exports';

export const prerender = true;

export const GET: APIRoute = () => exportJson(packet);
