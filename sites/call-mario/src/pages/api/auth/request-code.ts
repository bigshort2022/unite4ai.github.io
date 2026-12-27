import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { postRequestCode } from '../../../lib/auth/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request }) => postRequestCode((await getApp()).ctx, request);
