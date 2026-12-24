import type { APIRoute } from 'astro';
import { isLive, loadEnv } from '../../lib/env.ts';

export const prerender = false;

export const GET: APIRoute = () => {
  const env = loadEnv(process.env);
  return Response.json({ status: 'ok', mode: isLive(env) ? 'live' : 'sandbox' }, { headers: { 'Cache-Control': 'no-store' } });
};
