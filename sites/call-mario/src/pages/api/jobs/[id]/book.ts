import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { postBook } from '../../../../lib/booking/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request, params }) => postBook((await getApp()).ctx, request, params.id!);
