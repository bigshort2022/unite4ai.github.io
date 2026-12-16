import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { putUpload } from '../../../../lib/capture/handlers.ts';

export const prerender = false;
export const PUT: APIRoute = async ({ request, params }) => putUpload((await getApp()).ctx, request, params.id!);
