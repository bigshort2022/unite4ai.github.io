import type { APIRoute } from 'astro';
import { getApp } from '../../../../../lib/app.ts';
import { postMarioAction } from '../../../../../lib/booking/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request, params }) => postMarioAction((await getApp()).ctx, request, params.id!, params.action!);
