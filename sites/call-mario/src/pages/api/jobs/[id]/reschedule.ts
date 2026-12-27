import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { postReschedule } from '../../../../lib/booking/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request, params }) => postReschedule((await getApp()).ctx, request, params.id!);
