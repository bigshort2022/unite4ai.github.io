import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { postJob } from '../../../lib/capture/handlers.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request }) => postJob((await getApp()).ctx, request);
