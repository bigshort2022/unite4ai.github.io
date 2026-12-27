import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { postVerifyCode } from '../../../lib/auth/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request }) => postVerifyCode((await getApp()).ctx, request);
