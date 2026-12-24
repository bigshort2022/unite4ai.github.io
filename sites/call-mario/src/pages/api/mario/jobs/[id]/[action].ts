import type { APIRoute } from 'astro';
import { getApp } from '../../../../../lib/app.ts';
import { postMarioJobAction } from '../../../../../lib/brief/http.ts';

export const prerender = false;
export const POST: APIRoute = async ({ request, params }) => postMarioJobAction((await getApp()).ctx, request, params.id!, params.action!);
