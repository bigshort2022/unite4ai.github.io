import type { APIRoute } from 'astro';
import pilot from '../../data/price-verification-v1-pilot.json';
import { exportJson } from '../../lib/eval-exports';

export const prerender = true;

export const GET: APIRoute = () => exportJson(pilot);
