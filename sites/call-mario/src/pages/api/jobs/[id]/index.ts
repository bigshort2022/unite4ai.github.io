import type { APIRoute } from 'astro';
import { getApp } from '../../../../lib/app.ts';
import { getJob, putChecklist } from '../../../../lib/capture/handlers.ts';

export const prerender = false;
export const GET: APIRoute = async ({ request, params }) => getJob((await getApp()).ctx, request, params.id!);
export const PUT: APIRoute = async ({ request, params }) => putChecklist((await getApp()).ctx, request, params.id!);
