import type { APIRoute } from 'astro';
import { getApp } from '../../../lib/app.ts';
import { runScheduledBrief } from '../../../lib/brief/http.ts';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => runScheduledBrief((await getApp()).ctx, request, process.env.CRON_SECRET, 'retention');
