import type { APIRoute } from 'astro';
import { getApp } from '../../../../../lib/app.ts';
import { getMedia } from '../../../../../lib/capture/handlers.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request, params }) => getMedia((await getApp()).ctx, request, params.id!, params.mediaId!);
