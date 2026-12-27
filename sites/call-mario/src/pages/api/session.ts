import type { APIRoute } from 'astro';
import { getApp } from '../../lib/app.ts';
import { postSession } from '../../lib/capture/handlers.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request }) => postSession((await getApp()).ctx, request);
