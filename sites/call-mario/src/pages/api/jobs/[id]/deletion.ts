import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { postDeletion } from '../../../../lib/brief/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request, params }) => postDeletion((await getApp()).ctx, request, params.id!);
