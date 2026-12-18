import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { getSlots } from '../../../../lib/booking/http.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request, params }) => getSlots((await getApp()).ctx, request, params.id!);
