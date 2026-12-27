import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { postSignOut } from '../../../lib/auth/http.ts';

export const prerender = false;
export const POST: APIRoute = async () => postSignOut((await getApp()).ctx);
