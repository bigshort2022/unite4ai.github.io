import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { putAvailability } from '../../../lib/booking/http.ts';

export const prerender = false;
export const PUT: APIRoute = async ({ request }) => putAvailability((await getApp()).ctx, request);
