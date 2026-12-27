import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { getSandboxCode } from '../../../lib/auth/http.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request }) => getSandboxCode((await getApp()).ctx, request);
