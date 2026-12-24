import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { getAccount } from '../../../lib/booking/http.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request }) => getAccount((await getApp()).ctx, request);
