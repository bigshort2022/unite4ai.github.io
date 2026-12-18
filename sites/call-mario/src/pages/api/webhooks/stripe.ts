import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { postStripeWebhook } from '../../../lib/booking/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request }) => postStripeWebhook((await getApp()).ctx, request);
