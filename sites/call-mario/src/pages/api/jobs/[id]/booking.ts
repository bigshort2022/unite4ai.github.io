import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { getBooking } from '../../../../lib/booking/http.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request, params }) => getBooking((await getApp()).ctx, request, params.id!);
