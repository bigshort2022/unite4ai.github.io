import type { APIRoute } from 'astro';
import { getApp } from '../../../../../lib/app.ts';
import { putCompletionPhoto } from '../../../../../lib/brief/http.ts';

export const prerender = false;
export const PUT: APIRoute = async ({ request, params }) => putCompletionPhoto((await getApp()).ctx, request, params.id!);
