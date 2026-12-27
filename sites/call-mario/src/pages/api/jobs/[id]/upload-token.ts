import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { postUploadToken } from '../../../../lib/capture/handlers.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request, params }) => postUploadToken((await getApp()).ctx, request, params.id!);
