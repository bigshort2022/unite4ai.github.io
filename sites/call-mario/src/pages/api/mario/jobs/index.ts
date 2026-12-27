import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { getInbox } from '../../../../lib/brief/http.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request }) => getInbox((await getApp()).ctx, request);
