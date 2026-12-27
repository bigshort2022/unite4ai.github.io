import type { APIRoute } from 'astro';
import { getApp } from '../../../../../lib/app.ts';
import { getBrief } from '../../../../../lib/brief/http.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request, params }) => getBrief((await getApp()).ctx, request, params.id!);
