import type { APIRoute } from 'astro';
import { getApp } from '../../../../../lib/app.ts';
import { postSummaryRetry } from '../../../../../lib/brief/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request, params }) => postSummaryRetry((await getApp()).ctx, request, params.id!);
