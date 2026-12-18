import type { APIRoute } from 'astro';
import { getApp } from '../../../../../../lib/app.ts';
import { getMarioMedia } from '../../../../../../lib/brief/http.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request, params }) => getMarioMedia((await getApp()).ctx, request, params.id!, params.mediaId!);
