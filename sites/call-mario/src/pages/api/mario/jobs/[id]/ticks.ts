import type { APIRoute } from 'astro';
import { getApp } from '../../../../../lib/app.ts';
import { postTick } from '../../../../../lib/brief/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request, params }) => postTick((await getApp()).ctx, request, params.id!);
