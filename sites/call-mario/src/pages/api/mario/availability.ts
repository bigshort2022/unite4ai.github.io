import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { getAvailability, putAvailability } from '../../../lib/booking/http.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request }) => getAvailability((await getApp()).ctx, request);
export const PUT: APIRoute = async ({ request }) => putAvailability((await getApp()).ctx, request);
