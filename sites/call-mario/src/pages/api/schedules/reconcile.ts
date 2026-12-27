import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { runScheduled } from '../../../lib/booking/http.ts';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => runScheduled((await getApp()).ctx, request, process.env.CRON_SECRET, 'reconcile');
