import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { postOnboarding } from '../../../lib/booking/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request }) => postOnboarding((await getApp()).ctx, request);
